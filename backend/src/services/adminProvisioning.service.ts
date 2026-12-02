import { createHmac, randomUUID } from 'node:crypto';
import {
  OrderStatus,
  PaymentStatus,
  Prisma,
  ProductType,
  ProvisioningAttemptOutcome,
  ServerStatus,
  SubscriptionStatus,
  UserStatus,
  VpsAuthenticationMethod,
} from '@prisma/client';
import { env } from '../config/env.js';
import { getPrismaClient } from '../lib/prisma.js';
import {
  buildPaginationMeta,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';
import { computeSubscriptionPeriod } from '../utils/billing.js';
import { encryptVpsCredential } from '../utils/vpsCredentialCrypto.js';
import type { ProvisionServerUnitInput } from '../validators/adminProvisioning.validator.js';
import { recordAuditEvent } from './audit.service.js';
import { sendVpsProvisionedEmail } from './email.service.js';
import {
  assertServerNetworkAndRefUniqueness,
  mapPrismaServerUniqueError,
  resolveDefaultConnectionSettings,
  validateProviderForServer,
} from './serverValidation.helper.js';

const QUEUE_ORDER_INCLUDE = {
  user: {
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      deletedAt: true,
    },
  },
  items: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      plan: {
        select: {
          id: true,
          name: true,
          slug: true,
          productType: true,
          cpuCores: true,
          ramMB: true,
          storageGB: true,
          storageType: true,
          bandwidthLimitGB: true,
          networkSpeedMbps: true,
        },
      },
      operatingSystem: {
        select: {
          id: true,
          name: true,
          slug: true,
          version: true,
          family: true,
          architecture: true,
        },
      },
      subscriptions: {
        orderBy: { unitIndex: 'asc' as const },
        select: {
          id: true,
          unitIndex: true,
          status: true,
          startDate: true,
          currentPeriodEnd: true,
          server: {
            select: {
              id: true,
              hostname: true,
              displayName: true,
              region: true,
              ipv4Address: true,
              status: true,
              provisionedAt: true,
            },
          },
        },
      },
    },
  },
  payments: {
    orderBy: { createdAt: 'desc' as const },
    select: {
      id: true,
      providerOrderId: true,
      providerPaymentId: true,
      amountPaise: true,
      verifiedAmountPaise: true,
      currency: true,
      status: true,
      needsReconciliation: true,
      capturedAt: true,
    },
  },
  invoices: {
    take: 1,
    select: {
      id: true,
      invoiceNumber: true,
      status: true,
      totalPaise: true,
      issuedAt: true,
    },
  },
  provisioningAttempts: {
    orderBy: { attemptNumber: 'desc' as const },
    take: 10,
    select: {
      id: true,
      attemptNumber: true,
      outcome: true,
      failureCode: true,
      failureReason: true,
      notes: true,
      startedAt: true,
      completedAt: true,
      actorUser: {
        select: { id: true, fullName: true, email: true },
      },
    },
  },
} satisfies Prisma.OrderInclude;

type QueueOrderRow = Prisma.OrderGetPayload<{
  include: typeof QUEUE_ORDER_INCLUDE;
}>;

function evaluateOrderEligibility(order: QueueOrderRow) {
  let totalUnits = 0;
  let provisionedUnits = 0;

  for (const item of order.items) {
    totalUnits += item.quantity;
    for (const sub of item.subscriptions) {
      if (sub.server) {
        provisionedUnits += 1;
      }
    }
  }

  const remainingUnits = Math.max(0, totalUnits - provisionedUnits);
  const capturedPrimaryPayment =
    order.payments.find(
      (p) => p.status === PaymentStatus.CAPTURED && p.needsReconciliation === false,
    ) ?? null;

  const hasUnresolvedReconciliation = order.payments.some((p) => p.needsReconciliation);

  let isEligible = false;
  let ineligibilityReason: string | null = null;

  if (order.user.deletedAt !== null || order.user.status === UserStatus.DISABLED) {
    ineligibilityReason = 'Customer account is deleted or disabled.';
  } else if (
    order.status !== OrderStatus.AWAITING_PROVISIONING &&
    order.status !== OrderStatus.PROVISIONING
  ) {
    ineligibilityReason = `Order status "${order.status}" is not awaiting provisioning.`;
  } else if (hasUnresolvedReconciliation) {
    ineligibilityReason = 'Order has a payment flagged for manual reconciliation.';
  } else if (!capturedPrimaryPayment) {
    ineligibilityReason = 'No verified primary captured Razorpay payment exists for this order.';
  } else if (remainingUnits === 0) {
    ineligibilityReason = 'All units for this order already have provisioned servers.';
  } else {
    isEligible = true;
  }

  return {
    totalUnits,
    provisionedUnits,
    remainingUnits,
    capturedPrimaryPayment,
    hasUnresolvedReconciliation,
    isEligible,
    ineligibilityReason,
  };
}

function mapQueueOrderDto(order: QueueOrderRow) {
  const eligibility = evaluateOrderEligibility(order);
  const latestAttempt = order.provisioningAttempts[0] ?? null;

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    subtotalPaise: order.subtotalPaise,
    taxPaise: order.taxPaise,
    discountPaise: order.discountPaise,
    totalPaise: order.totalPaise,
    currency: order.currency,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    customer: {
      id: order.user.id,
      fullName: order.user.fullName,
      email: order.user.email,
      status: order.user.status,
    },
    payment: eligibility.capturedPrimaryPayment
      ? {
          id: eligibility.capturedPrimaryPayment.id,
          providerOrderId: eligibility.capturedPrimaryPayment.providerOrderId,
          providerPaymentId: eligibility.capturedPrimaryPayment.providerPaymentId,
          amountPaise:
            eligibility.capturedPrimaryPayment.verifiedAmountPaise ??
            eligibility.capturedPrimaryPayment.amountPaise,
          currency: eligibility.capturedPrimaryPayment.currency,
          status: eligibility.capturedPrimaryPayment.status,
          capturedAt: eligibility.capturedPrimaryPayment.capturedAt
            ? eligibility.capturedPrimaryPayment.capturedAt.toISOString()
            : null,
        }
      : null,
    invoice: order.invoices[0]
      ? {
          ...order.invoices[0],
          issuedAt: order.invoices[0].issuedAt
            ? order.invoices[0].issuedAt.toISOString()
            : null,
        }
      : null,
    provisioning: {
      isEligible: eligibility.isEligible,
      ineligibilityReason: eligibility.ineligibilityReason,
      totalUnits: eligibility.totalUnits,
      provisionedUnits: eligibility.provisionedUnits,
      remainingUnits: eligibility.remainingUnits,
      latestAttempt: latestAttempt
        ? {
            id: latestAttempt.id,
            attemptNumber: latestAttempt.attemptNumber,
            outcome: latestAttempt.outcome,
            failureCode: latestAttempt.failureCode,
            failureReason: latestAttempt.failureReason,
            notes: latestAttempt.notes,
            startedAt: latestAttempt.startedAt.toISOString(),
            completedAt: latestAttempt.completedAt
              ? latestAttempt.completedAt.toISOString()
              : null,
            actor: latestAttempt.actorUser,
          }
        : null,
    },
    items: order.items.map((item) => {
      const subByUnit = new Map(item.subscriptions.map((s) => [s.unitIndex, s]));
      const slots = Array.from({ length: item.quantity }, (_, idx) => {
        const unitIndex = idx + 1;
        const sub = subByUnit.get(unitIndex);
        return {
          unitIndex,
          isProvisioned: Boolean(sub?.server),
          subscriptionId: sub?.id ?? null,
          subscriptionStatus: sub?.status ?? null,
          server: sub?.server
            ? {
                ...sub.server,
                provisionedAt: sub.server.provisionedAt
                  ? sub.server.provisionedAt.toISOString()
                  : null,
              }
            : null,
        };
      });

      return {
        id: item.id,
        billingCycle: item.billingCycle,
        requestedHostname: item.hostname,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        osPricePaise: item.osPricePaise,
        discountPaise: item.discountPaise,
        totalPricePaise: item.totalPricePaise,
        plan: item.plan,
        operatingSystem: item.operatingSystem,
        units: slots,
      };
    }),
  };
}

function buildProvisionRequestDigest(params: {
  orderId: string;
  activatedAt?: string;
  notes?: string;
  units: ProvisionServerUnitInput[];
}): string {
  const canonical = {
    orderId: params.orderId,
    activatedAt: params.activatedAt ?? null,
    notes: params.notes ?? null,
    units: params.units.map((u) => ({
      orderItemId: u.orderItemId ?? null,
      unitIndex: u.unitIndex ?? null,
      providerId: u.providerId,
      providerServerId: u.providerServerId,
      region: u.region,
      displayName: u.displayName ?? null,
      hostname: u.hostname,
      ipv4Address: u.ipv4Address,
      ipv6Address: u.ipv6Address ?? null,
      additionalIpv4Addresses: u.additionalIpv4Addresses,
      additionalIpv6Addresses: u.additionalIpv6Addresses,
      connectionProtocol: u.connectionProtocol ?? null,
      connectionPort: u.connectionPort ?? null,
      authenticationMethod: u.authenticationMethod,
      username: u.username,
      passwordDigest: u.initialPassword
        ? createHmac('sha256', env.SESSION_SECRET ?? 'rajbull-idempotency-domain')
            .update(u.initialPassword)
            .digest('hex')
        : null,
      sshPublicKey: u.sshPublicKey ?? null,
      credentialExpiresAt: u.credentialExpiresAt ?? null,
      internalNotes: u.internalNotes ?? null,
      providerCostPaise: u.providerCostPaise ?? null,
    })),
  };

  return createHmac('sha256', env.SESSION_SECRET ?? 'rajbull-idempotency-domain')
    .update(JSON.stringify(canonical))
    .digest('hex');
}

export async function getAdminProvisioningSummary() {
  const prisma = getPrismaClient();
  const now = new Date();
  const utcDayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  const [
    awaitingProvisioningOrders,
    inProgressOrders,
    failedProvisioningOrders,
    provisionedTodayCount,
    totalProvisionedServers,
    pendingUnitsRows,
  ] = await Promise.all([
    prisma.order.count({ where: { status: OrderStatus.AWAITING_PROVISIONING } }),
    prisma.order.count({ where: { status: OrderStatus.PROVISIONING } }),
    prisma.order.count({
      where: {
        status: OrderStatus.FAILED,
        payments: { some: { status: PaymentStatus.CAPTURED, needsReconciliation: false } },
      },
    }),
    prisma.server.count({
      where: {
        provisionedAt: { gte: utcDayStart },
      },
    }),
    prisma.server.count({
      where: {
        provisionedAt: { not: null },
      },
    }),
    prisma.$queryRaw<Array<{ pendingUnits: bigint }>>`
      SELECT COALESCE(
        SUM(oi."quantity") - COUNT(sv."id"),
        0
      )::bigint AS "pendingUnits"
      FROM "orders" o
      JOIN "order_items" oi ON oi."orderId" = o."id"
      LEFT JOIN "subscriptions" sub ON sub."orderItemId" = oi."id"
      LEFT JOIN "servers" sv ON sv."subscriptionId" = sub."id"
      WHERE o."status" IN ('AWAITING_PROVISIONING', 'PROVISIONING')
    `,
  ]);

  return {
    awaitingProvisioningOrders,
    inProgressOrders,
    failedProvisioningOrders,
    pendingUnitsCount: Number(pendingUnitsRows[0]?.pendingUnits ?? 0n),
    provisionedTodayCount,
    totalProvisionedServers,
  };
}

export async function listAdminProvisioningQueue(params: {
  page: number;
  limit: number;
  status?: 'AWAITING_PROVISIONING' | 'PROVISIONING' | 'FAILED';
  productType?: ProductType;
  search?: string;
  startDate?: string;
  endDate?: string;
  sortBy: 'createdAt' | 'totalPaise' | 'status';
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const createdAtFilter = toPrismaDateFilter(start, end);

  const statusFilter: Prisma.OrderWhereInput = params.status
    ? {
        status: params.status,
        ...(params.status === OrderStatus.FAILED
          ? {
              payments: {
                some: { status: PaymentStatus.CAPTURED, needsReconciliation: false },
              },
            }
          : {}),
      }
    : {
        status: {
          in: [OrderStatus.AWAITING_PROVISIONING, OrderStatus.PROVISIONING],
        },
      };

  const where: Prisma.OrderWhereInput = {
    ...statusFilter,
    ...(params.productType
      ? { items: { some: { plan: { productType: params.productType } } } }
      : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
    ...(params.search
      ? {
          OR: [
            { orderNumber: { contains: params.search, mode: 'insensitive' } },
            { user: { email: { contains: params.search, mode: 'insensitive' } } },
            { user: { fullName: { contains: params.search, mode: 'insensitive' } } },
            {
              items: {
                some: { hostname: { contains: params.search, mode: 'insensitive' } },
              },
            },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { [params.sortBy]: params.sortOrder },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: QUEUE_ORDER_INCLUDE,
    }),
  ]);

  return {
    orders: rows.map(mapQueueOrderDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getAdminProvisioningOrderDetail(orderId: string) {
  const prisma = getPrismaClient();
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: QUEUE_ORDER_INCLUDE,
  });

  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }

  return {
    ...mapQueueOrderDto(order),
    provisioningAttempts: order.provisioningAttempts.map((a) => ({
      id: a.id,
      attemptNumber: a.attemptNumber,
      outcome: a.outcome,
      failureCode: a.failureCode,
      failureReason: a.failureReason,
      notes: a.notes,
      startedAt: a.startedAt.toISOString(),
      completedAt: a.completedAt ? a.completedAt.toISOString() : null,
      actor: a.actorUser,
    })),
  };
}

export async function provisionOrderManually(params: {
  orderId: string;
  actorUserId: string;
  idempotencyKey: string;
  activatedAt?: string;
  notes?: string;
  units: ProvisionServerUnitInput[];
  requestId?: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();
  const cleanKey = params.idempotencyKey.trim();
  if (!cleanKey || cleanKey.length > 128 || !/^[A-Za-z0-9_.:-]+$/.test(cleanKey)) {
    throw new AppError(
      'Valid Idempotency-Key header is required for provisioning operations',
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
    );
  }

  const requestHash = buildProvisionRequestDigest({
    orderId: params.orderId,
    activatedAt: params.activatedAt,
    notes: params.notes,
    units: params.units,
  });

  const existingIdempotencyPreCheck =
    await prisma.provisioningIdempotencyRecord.findUnique({
      where: {
        actorUserId_idempotencyKey: {
          actorUserId: params.actorUserId,
          idempotencyKey: cleanKey,
        },
      },
    });

  if (existingIdempotencyPreCheck) {
    if (
      existingIdempotencyPreCheck.orderId !== params.orderId ||
      existingIdempotencyPreCheck.requestHash !== requestHash
    ) {
      throw new AppError(
        'Idempotency-Key was already used with a different order or provisioning payload',
        409,
        'IDEMPOTENCY_KEY_CONFLICT',
      );
    }

    return {
      replayed: true,
      result: existingIdempotencyPreCheck.responseBody as Record<string, unknown>,
      emailDispatches: [] as Array<{
        email: string;
        fullName: string;
        orderNumber: string;
        serverId: string;
        hostname: string;
        displayName: string;
        ipv4Address: string | null;
        region: string | null;
        connectionProtocol: string;
        connectionPort: number;
      }>,
    };
  }

  // Validate intra-payload duplicates before entering heavy write paths
  const seenBatchIpv4 = new Set<string>();
  const seenBatchIpv6 = new Set<string>();
  const seenBatchProviderRefs = new Set<string>();

  for (const unit of params.units) {
    for (const ip4 of [unit.ipv4Address, ...unit.additionalIpv4Addresses]) {
      if (seenBatchIpv4.has(ip4)) {
        throw new AppError(
          `Duplicate IPv4 address "${ip4}" in provisioning request`,
          400,
          'DUPLICATE_IPV4_IN_REQUEST',
        );
      }
      seenBatchIpv4.add(ip4);
    }

    for (const ip6 of [
      ...(unit.ipv6Address ? [unit.ipv6Address] : []),
      ...unit.additionalIpv6Addresses,
    ]) {
      if (seenBatchIpv6.has(ip6)) {
        throw new AppError(
          `Duplicate IPv6 address "${ip6}" in provisioning request`,
          400,
          'DUPLICATE_IPV6_IN_REQUEST',
        );
      }
      seenBatchIpv6.add(ip6);
    }

    const refKey = `${unit.providerId}:${unit.providerServerId}`;
    if (seenBatchProviderRefs.has(refKey)) {
      throw new AppError(
        'Duplicate providerServerId for the same provider in provisioning request',
        400,
        'DUPLICATE_PROVIDER_REF_IN_REQUEST',
      );
    }
    seenBatchProviderRefs.add(refKey);
  }

  let txOutcome;
  try {
    txOutcome = await prisma.$transaction(async (tx) => {
      // Acquire row-level exclusive lock on the target order first to serialize concurrent attempts
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "orders" WHERE "id" = ${params.orderId}::uuid FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
      }

      const idempotencyInTx = await tx.provisioningIdempotencyRecord.findUnique({
        where: {
          actorUserId_idempotencyKey: {
            actorUserId: params.actorUserId,
            idempotencyKey: cleanKey,
          },
        },
      });

      if (idempotencyInTx) {
        if (
          idempotencyInTx.orderId !== params.orderId ||
          idempotencyInTx.requestHash !== requestHash
        ) {
          throw new AppError(
            'Idempotency-Key was already used with a different order or provisioning payload',
            409,
            'IDEMPOTENCY_KEY_CONFLICT',
          );
        }

        return {
          replayed: true as const,
          result: idempotencyInTx.responseBody as Record<string, unknown>,
          emailDispatches: [],
        };
      }

      const order = await tx.order.findUniqueOrThrow({
        where: { id: params.orderId },
        include: QUEUE_ORDER_INCLUDE,
      });

      const eligibility = evaluateOrderEligibility(order);

      if (order.status === OrderStatus.PENDING_PAYMENT) {
        throw new AppError(
          'Unpaid orders in PENDING_PAYMENT state cannot be provisioned',
          409,
          'ORDER_NOT_PAID',
        );
      }
      if (order.status === OrderStatus.CANCELLED) {
        throw new AppError(
          'Cancelled orders cannot be provisioned',
          409,
          'ORDER_CANCELLED',
        );
      }
      if (order.status === OrderStatus.REFUNDED) {
        throw new AppError(
          'Refunded orders cannot be provisioned',
          409,
          'ORDER_REFUNDED',
        );
      }
      if (order.status === OrderStatus.FAILED) {
        throw new AppError(
          'Failed orders must be retried via provisioning retry before provisioning',
          409,
          'ORDER_PROVISIONING_FAILED',
        );
      }
      if (
        order.status === OrderStatus.ACTIVE ||
        order.status === OrderStatus.FULFILLED
      ) {
        throw new AppError(
          'Order has already been fully provisioned',
          409,
          'ORDER_ALREADY_PROVISIONED',
        );
      }

      if (!eligibility.isEligible) {
        throw new AppError(
          eligibility.ineligibilityReason ?? 'Order is not eligible for provisioning',
          409,
          eligibility.hasUnresolvedReconciliation
            ? 'PAYMENT_NEEDS_RECONCILIATION'
            : 'ORDER_NOT_ELIGIBLE_FOR_PROVISIONING',
        );
      }

      const now = new Date();
      const activatedAt = params.activatedAt ? new Date(params.activatedAt) : now;
      if (Number.isNaN(activatedAt.getTime())) {
        throw new AppError('Invalid activatedAt timestamp', 400, 'VALIDATION_ERROR');
      }
      if (activatedAt.getTime() > now.getTime() + 5 * 60 * 1000) {
        throw new AppError(
          'Activation timestamp cannot be more than 5 minutes in the future',
          400,
          'INVALID_ACTIVATION_TIMESTAMP',
        );
      }
      if (activatedAt.getTime() < order.createdAt.getTime() - 60 * 1000) {
        throw new AppError(
          'Activation timestamp cannot precede order creation timestamp',
          400,
          'INVALID_ACTIVATION_TIMESTAMP',
        );
      }

      // Build ordered slot list across all order items & units
      type Slot = {
        orderItem: QueueOrderRow['items'][number];
        unitIndex: number;
        existingSubscriptionId: string | null;
        isProvisioned: boolean;
      };

      const slots: Slot[] = [];
      for (const item of order.items) {
        const subMap = new Map(item.subscriptions.map((s) => [s.unitIndex, s]));
        for (let unitIndex = 1; unitIndex <= item.quantity; unitIndex += 1) {
          const existingSub = subMap.get(unitIndex);
          slots.push({
            orderItem: item,
            unitIndex,
            existingSubscriptionId: existingSub?.id ?? null,
            isProvisioned: Boolean(existingSub?.server),
          });
        }
      }

      const assignedSlotKeys = new Set<string>();
      const allocations: Array<{ slot: Slot; input: ProvisionServerUnitInput }> = [];

      for (const unitInput of params.units) {
        let matchedSlot: Slot | undefined;

        if (unitInput.orderItemId && unitInput.unitIndex !== undefined) {
          matchedSlot = slots.find(
            (s) =>
              s.orderItem.id === unitInput.orderItemId &&
              s.unitIndex === unitInput.unitIndex,
          );
          if (!matchedSlot) {
            throw new AppError(
              `Order item ${unitInput.orderItemId} unit ${unitInput.unitIndex} does not belong to this order`,
              400,
              'INVALID_ORDER_ITEM_SLOT',
            );
          }
          if (matchedSlot.isProvisioned) {
            throw new AppError(
              `Order item ${unitInput.orderItemId} unit ${unitInput.unitIndex} is already provisioned`,
              409,
              'UNIT_ALREADY_PROVISIONED',
            );
          }
        } else if (unitInput.orderItemId) {
          matchedSlot = slots.find(
            (s) =>
              s.orderItem.id === unitInput.orderItemId &&
              !s.isProvisioned &&
              !assignedSlotKeys.has(`${s.orderItem.id}:${s.unitIndex}`),
          );
          if (!matchedSlot) {
            const belongs = order.items.some((i) => i.id === unitInput.orderItemId);
            throw new AppError(
              belongs
                ? `No remaining unprovisioned units exist for order item ${unitInput.orderItemId}`
                : `Order item ${unitInput.orderItemId} does not belong to this order`,
              belongs ? 409 : 400,
              belongs ? 'UNIT_ALREADY_PROVISIONED' : 'INVALID_ORDER_ITEM_SLOT',
            );
          }
        } else {
          matchedSlot = slots.find(
            (s) =>
              !s.isProvisioned &&
              !assignedSlotKeys.has(`${s.orderItem.id}:${s.unitIndex}`),
          );
          if (!matchedSlot) {
            throw new AppError(
              'Provisioning payload exceeds remaining unprovisioned units for this order',
              409,
              'EXCEEDS_REMAINING_ORDER_UNITS',
            );
          }
        }

        const slotKey = `${matchedSlot.orderItem.id}:${matchedSlot.unitIndex}`;
        if (assignedSlotKeys.has(slotKey)) {
          throw new AppError(
            `Duplicate provisioning target for order item ${matchedSlot.orderItem.id} unit ${matchedSlot.unitIndex}`,
            400,
            'DUPLICATE_UNIT_SPECIFIED',
          );
        }
        assignedSlotKeys.add(slotKey);
        allocations.push({ slot: matchedSlot, input: unitInput });
      }

      const createdServers: Array<{
        id: string;
        orderItemId: string;
        unitIndex: number;
        subscriptionId: string;
        displayName: string;
        hostname: string;
        region: string;
        ipv4Address: string;
        ipv6Address: string | null;
        connectionProtocol: string;
        connectionPort: number;
        authenticationMethod: VpsAuthenticationMethod;
        status: ServerStatus;
        provisionedAt: string;
        subscriptionStatus: SubscriptionStatus;
        currentPeriodStart: string;
        currentPeriodEnd: string;
        credentialConfigured: boolean;
        isOneTimeCredential: boolean;
      }> = [];

      const emailDispatches: Array<{
        email: string;
        fullName: string;
        orderNumber: string;
        serverId: string;
        hostname: string;
        displayName: string;
        ipv4Address: string | null;
        region: string | null;
        connectionProtocol: string;
        connectionPort: number;
      }> = [];

      for (const { slot, input } of allocations) {
        const { orderItem, unitIndex } = slot;

        await validateProviderForServer({
          tx,
          providerId: input.providerId,
          productType: orderItem.plan.productType,
          region: input.region,
        });

        await assertServerNetworkAndRefUniqueness({
          tx,
          providerId: input.providerId,
          providerServerId: input.providerServerId,
          ipv4Address: input.ipv4Address,
          ipv6Address: input.ipv6Address ?? null,
          additionalIpv4Addresses: input.additionalIpv4Addresses,
          additionalIpv6Addresses: input.additionalIpv6Addresses,
        });

        const { connectionProtocol, connectionPort } = resolveDefaultConnectionSettings(
          orderItem.operatingSystem.family,
          input.connectionProtocol,
          input.connectionPort,
        );

        const period = computeSubscriptionPeriod({
          startDate: activatedAt,
          billingCycle: orderItem.billingCycle,
        });

        const perUnitDiscountPaise = Math.round(
          orderItem.discountPaise / orderItem.quantity,
        );
        const renewalPricePaise = Math.max(
          0,
          orderItem.unitPricePaise + orderItem.osPricePaise - perUnitDiscountPaise,
        );

        const subscription = slot.existingSubscriptionId
          ? await tx.subscription.update({
              where: { id: slot.existingSubscriptionId },
              data: {
                status: SubscriptionStatus.ACTIVE,
                startDate: period.startDate,
                currentPeriodStart: period.currentPeriodStart,
                currentPeriodEnd: period.currentPeriodEnd,
                nextRenewalDate: period.nextRenewalDate,
                cancelledAt: null,
              },
            })
          : await tx.subscription.create({
              data: {
                userId: order.userId,
                orderItemId: orderItem.id,
                unitIndex,
                planId: orderItem.planId,
                billingCycle: orderItem.billingCycle,
                renewalPricePaise,
                currency: order.currency,
                status: SubscriptionStatus.ACTIVE,
                startDate: period.startDate,
                currentPeriodStart: period.currentPeriodStart,
                currentPeriodEnd: period.currentPeriodEnd,
                nextRenewalDate: period.nextRenewalDate,
              },
            });

        const serverId = randomUUID();
        const computedDisplayName =
          input.displayName ?? `${orderItem.plan.name} (${input.hostname})`;

        const server = await tx.server.create({
          data: {
            id: serverId,
            userId: order.userId,
            subscriptionId: subscription.id,
            providerId: input.providerId,
            operatingSystemId: orderItem.operatingSystemId,
            displayName: computedDisplayName,
            hostname: input.hostname,
            region: input.region,
            providerServerId: input.providerServerId,
            ipv4Address: input.ipv4Address,
            ipv6Address: input.ipv6Address ?? null,
            additionalIpv4Addresses: input.additionalIpv4Addresses,
            additionalIpv6Addresses: input.additionalIpv6Addresses,
            connectionPort,
            connectionProtocol,
            authenticationMethod: input.authenticationMethod,
            username: input.username,
            cpuCores: orderItem.plan.cpuCores,
            ramMB: orderItem.plan.ramMB,
            storageGB: orderItem.plan.storageGB,
            storageType: orderItem.plan.storageType,
            bandwidthLimitGB: orderItem.plan.bandwidthLimitGB,
            networkSpeedMbps: orderItem.plan.networkSpeedMbps,
            internalNotes: input.internalNotes ?? null,
            providerCostPaise: input.providerCostPaise ?? null,
            status: ServerStatus.ACTIVE,
            provisionedAt: activatedAt,
          },
        });

        await tx.serverStatusHistory.create({
          data: {
            serverId: server.id,
            actorUserId: params.actorUserId,
            previousStatus: ServerStatus.PENDING,
            newStatus: ServerStatus.ACTIVE,
            reason: 'Manual VPS provisioning completed by owner',
            infrastructureConfirmed: true,
          },
        });

        let encryptedPayload: {
          encryptedCredential: string;
          encryptionNonce: string;
          authenticationTag: string;
          encryptionKeyVersion: number;
        } | null = null;

        if (
          input.authenticationMethod === VpsAuthenticationMethod.PASSWORD ||
          input.authenticationMethod === VpsAuthenticationMethod.PASSWORD_AND_SSH_KEY
        ) {
          encryptedPayload = encryptVpsCredential({
            serverId: server.id,
            plaintext: input.initialPassword!,
          });
        }

        await tx.serverCredential.create({
          data: {
            serverId: server.id,
            authenticationMethod: input.authenticationMethod,
            encryptedCredential: encryptedPayload?.encryptedCredential ?? null,
            encryptionNonce: encryptedPayload?.encryptionNonce ?? null,
            authenticationTag: encryptedPayload?.authenticationTag ?? null,
            encryptionKeyVersion: encryptedPayload?.encryptionKeyVersion ?? 1,
            sshPublicKey: input.sshPublicKey ?? null,
            isOneTime: true,
            revealedAt: null,
            revealCount: 0,
            expiresAt: input.credentialExpiresAt
              ? new Date(input.credentialExpiresAt)
              : null,
            createdByUserId: params.actorUserId,
          },
        });

        await recordAuditEvent({
          actorUserId: params.actorUserId,
          action: 'SERVER_PROVISIONED',
          resourceType: 'Server',
          resourceId: server.id,
          requestId: params.requestId,
          ipAddress: params.ipAddress,
          metadata: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            orderItemId: orderItem.id,
            unitIndex,
            hostname: server.hostname,
            region: server.region,
            productType: orderItem.plan.productType,
            authenticationMethod: server.authenticationMethod,
          },
          tx,
        });

        createdServers.push({
          id: server.id,
          orderItemId: orderItem.id,
          unitIndex,
          subscriptionId: subscription.id,
          displayName: computedDisplayName,
          hostname: server.hostname,
          region: input.region,
          ipv4Address: input.ipv4Address,
          ipv6Address: input.ipv6Address ?? null,
          connectionProtocol,
          connectionPort,
          authenticationMethod: input.authenticationMethod,
          status: server.status,
          provisionedAt: activatedAt.toISOString(),
          subscriptionStatus: subscription.status,
          currentPeriodStart: period.currentPeriodStart.toISOString(),
          currentPeriodEnd: period.currentPeriodEnd.toISOString(),
          credentialConfigured: true,
          isOneTimeCredential: true,
        });

        emailDispatches.push({
          email: order.user.email,
          fullName: order.user.fullName,
          orderNumber: order.orderNumber,
          serverId: server.id,
          hostname: server.hostname,
          displayName: computedDisplayName,
          ipv4Address: server.ipv4Address,
          region: server.region,
          connectionProtocol,
          connectionPort,
        });
      }

      const provisionedTotalAfter = eligibility.provisionedUnits + createdServers.length;
      const newOrderStatus =
        provisionedTotalAfter >= eligibility.totalUnits
          ? OrderStatus.ACTIVE
          : OrderStatus.PROVISIONING;

      await tx.order.update({
        where: { id: order.id },
        data: { status: newOrderStatus },
      });

      const lastAttempt = order.provisioningAttempts[0];
      const nextAttemptNumber = (lastAttempt?.attemptNumber ?? 0) + 1;

      await tx.provisioningAttempt.create({
        data: {
          orderId: order.id,
          actorUserId: params.actorUserId,
          attemptNumber: nextAttemptNumber,
          outcome:
            newOrderStatus === OrderStatus.ACTIVE
              ? ProvisioningAttemptOutcome.SUCCEEDED
              : ProvisioningAttemptOutcome.IN_PROGRESS,
          notes:
            params.notes ??
            `Provisioned ${createdServers.length} unit(s); total ${provisionedTotalAfter}/${eligibility.totalUnits}`,
          startedAt: now,
          completedAt: newOrderStatus === OrderStatus.ACTIVE ? now : null,
        },
      });

      const sanitizedResult = {
        orderId: order.id,
        orderNumber: order.orderNumber,
        previousOrderStatus: order.status,
        orderStatus: newOrderStatus,
        provisioningProgress: {
          totalUnits: eligibility.totalUnits,
          provisionedUnits: provisionedTotalAfter,
          remainingUnits: Math.max(0, eligibility.totalUnits - provisionedTotalAfter),
        },
        provisionedServers: createdServers,
      };

      await tx.provisioningIdempotencyRecord.create({
        data: {
          actorUserId: params.actorUserId,
          orderId: order.id,
          idempotencyKey: cleanKey,
          requestHash,
          responseStatus: 201,
          responseBody: sanitizedResult as Prisma.InputJsonValue,
        },
      });

      return {
        replayed: false as const,
        result: sanitizedResult,
        emailDispatches,
      };
    });
  } catch (error) {
    mapPrismaServerUniqueError(error);
  }

  // Post-commit email notifications: failure must NEVER roll back committed provisioning
  let emailsSent = 0;
  let emailFailed = false;
  if (!txOutcome.replayed && txOutcome.emailDispatches.length > 0) {
    for (const notice of txOutcome.emailDispatches) {
      try {
        const sent = await sendVpsProvisionedEmail(notice);
        if (sent) {
          emailsSent += 1;
        }
      } catch (emailErr) {
        emailFailed = true;
        console.warn(
          'Post-provisioning notification email failed:',
          emailErr instanceof Error ? emailErr.message : 'Unknown error',
        );
      }
    }
  }

  return {
    replayed: txOutcome.replayed,
    result: {
      ...txOutcome.result,
      notifications: {
        emailsAttempted: txOutcome.emailDispatches.length,
        emailsSent,
        emailFailed,
      },
    },
  };
}

export async function markOrderProvisioningFailed(params: {
  orderId: string;
  actorUserId: string;
  failureCode: string;
  failureReason: string;
  notes?: string;
  requestId?: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "orders" WHERE "id" = ${params.orderId}::uuid FOR UPDATE
    `;

    if (lockedRows.length === 0) {
      throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    }

    const order = await tx.order.findUniqueOrThrow({
      where: { id: params.orderId },
      include: {
        provisioningAttempts: {
          orderBy: { attemptNumber: 'desc' },
          take: 1,
          select: { attemptNumber: true },
        },
      },
    });

    if (
      order.status !== OrderStatus.AWAITING_PROVISIONING &&
      order.status !== OrderStatus.PROVISIONING
    ) {
      throw new AppError(
        `Only orders in AWAITING_PROVISIONING or PROVISIONING can be marked FAILED (current: ${order.status})`,
        409,
        'INVALID_ORDER_TRANSITION',
      );
    }

    const now = new Date();
    const attemptNumber = (order.provisioningAttempts[0]?.attemptNumber ?? 0) + 1;

    await tx.order.update({
      where: { id: order.id },
      data: { status: OrderStatus.FAILED },
    });

    const attempt = await tx.provisioningAttempt.create({
      data: {
        orderId: order.id,
        actorUserId: params.actorUserId,
        attemptNumber,
        outcome: ProvisioningAttemptOutcome.FAILED,
        failureCode: params.failureCode,
        failureReason: params.failureReason,
        notes: params.notes ?? null,
        startedAt: now,
        completedAt: now,
      },
    });

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'PROVISIONING_MARKED_FAILED',
      resourceType: 'Order',
      resourceId: order.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      metadata: {
        orderNumber: order.orderNumber,
        previousStatus: order.status,
        newStatus: OrderStatus.FAILED,
        failureCode: params.failureCode,
        failureReason: params.failureReason,
      },
      tx,
    });

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      previousStatus: order.status,
      orderStatus: OrderStatus.FAILED,
      attempt: {
        id: attempt.id,
        attemptNumber: attempt.attemptNumber,
        outcome: attempt.outcome,
        failureCode: attempt.failureCode,
        failureReason: attempt.failureReason,
        notes: attempt.notes,
        completedAt: attempt.completedAt?.toISOString() ?? null,
      },
    };
  });
}

export async function retryOrderProvisioning(params: {
  orderId: string;
  actorUserId: string;
  notes?: string;
  requestId?: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "orders" WHERE "id" = ${params.orderId}::uuid FOR UPDATE
    `;

    if (lockedRows.length === 0) {
      throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    }

    const order = await tx.order.findUniqueOrThrow({
      where: { id: params.orderId },
      include: QUEUE_ORDER_INCLUDE,
    });

    if (order.status !== OrderStatus.FAILED) {
      throw new AppError(
        `Only orders in FAILED status can be retried for provisioning (current: ${order.status})`,
        409,
        'ORDER_NOT_IN_FAILED_STATUS',
      );
    }

    const hasVerifiedCapture = order.payments.some(
      (p) => p.status === PaymentStatus.CAPTURED && p.needsReconciliation === false,
    );

    if (!hasVerifiedCapture) {
      throw new AppError(
        'Cannot retry provisioning for an order without a verified captured payment',
        409,
        'PAYMENT_NOT_VERIFIED',
      );
    }

    let provisionedUnits = 0;
    for (const item of order.items) {
      for (const sub of item.subscriptions) {
        if (sub.server) {
          provisionedUnits += 1;
        }
      }
    }

    const targetStatus =
      provisionedUnits > 0
        ? OrderStatus.PROVISIONING
        : OrderStatus.AWAITING_PROVISIONING;

    await tx.order.update({
      where: { id: order.id },
      data: { status: targetStatus },
    });

    const attemptNumber = (order.provisioningAttempts[0]?.attemptNumber ?? 0) + 1;
    const now = new Date();

    const attempt = await tx.provisioningAttempt.create({
      data: {
        orderId: order.id,
        actorUserId: params.actorUserId,
        attemptNumber,
        outcome: ProvisioningAttemptOutcome.IN_PROGRESS,
        notes: params.notes ?? 'Order re-queued for manual provisioning retry',
        startedAt: now,
      },
    });

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'PROVISIONING_RETRIED',
      resourceType: 'Order',
      resourceId: order.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      metadata: {
        orderNumber: order.orderNumber,
        previousStatus: OrderStatus.FAILED,
        newStatus: targetStatus,
        attemptNumber,
      },
      tx,
    });

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      previousStatus: OrderStatus.FAILED,
      orderStatus: targetStatus,
      attempt: {
        id: attempt.id,
        attemptNumber: attempt.attemptNumber,
        outcome: attempt.outcome,
        notes: attempt.notes,
        startedAt: attempt.startedAt.toISOString(),
      },
    };
  });
}
