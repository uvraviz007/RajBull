import { randomBytes } from 'node:crypto';
import {
  BillingCycle,
  OrderStatus,
  PlanAvailabilityStatus,
  Prisma,
} from '@prisma/client';
import { env } from '../config/env.js';
import { getPrismaClient } from '../lib/prisma.js';
import { AppError } from '../utils/AppError.js';
import {
  BILLING_CYCLE_LABELS,
  BILLING_CYCLE_MONTHS,
  computeTaxPaise,
} from '../utils/billing.js';
import { recordAuditEvent } from './audit.service.js';

export interface OrderQuoteDto {
  planId: string;
  planSlug: string;
  planName: string;
  productType: string;
  operatingSystemId: string;
  operatingSystemName: string;
  operatingSystemVersion: string;
  requiresLicense: boolean;
  billingCycle: BillingCycle;
  billingCycleLabel: string;
  months: number;
  quantity: number;
  hostname: string | null;
  currency: string;
  unitBasePaise: number;
  unitOsModifierPaise: number;
  unitDiscountPaise: number;
  subtotalPaise: number;
  discountPaise: number;
  taxRateBps: number;
  taxPaise: number;
  totalPaise: number;
  effectiveMonthlyPaise: number;
  hardwareSpecs: {
    cpuCores: number;
    ramMB: number;
    storageGB: number;
    storageType: string;
    bandwidthLimitGB: number;
    networkSpeedMbps: number;
    ipv4Count: number;
  };
}

export interface OrderDto {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  subtotalPaise: number;
  taxPaise: number;
  taxRateBps: number;
  discountPaise: number;
  totalPaise: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  items: Array<{
    id: string;
    planId: string;
    operatingSystemId: string;
    billingCycle: BillingCycle;
    hostname: string | null;
    quantity: number;
    unitPricePaise: number;
    osPricePaise: number;
    discountPaise: number;
    totalPricePaise: number;
    planSnapshot: Prisma.JsonValue;
    operatingSystemSnapshot: Prisma.JsonValue;
  }>;
  paymentStatus?: string;
  payments?: Array<{
    id: string;
    status: string;
    amountPaise: number;
    verifiedAmountPaise: number | null;
    paymentMethod: string | null;
    capturedAt: string | null;
    createdAt: string;
  }>;
  provisioningProgress?: {
    orderStatus: OrderStatus;
    totalUnits: number;
    provisionedServers: number;
    activeServers: number;
    pendingUnits: number;
  };
}

function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `RB-${y}${m}${d}-${suffix}`;
}

function mapOrderToDto(order: {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  subtotalPaise: number;
  taxPaise: number;
  taxRateBps: number;
  discountPaise: number;
  totalPaise: number;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
  cancelledAt: Date | null;
  items: Array<{
    id: string;
    planId: string;
    operatingSystemId: string;
    billingCycle: BillingCycle;
    hostname: string | null;
    quantity: number;
    unitPricePaise: number;
    osPricePaise: number;
    discountPaise: number;
    totalPricePaise: number;
    planSnapshot: Prisma.JsonValue;
    operatingSystemSnapshot: Prisma.JsonValue;
    subscriptions?: Array<{
      server: { id: string; status: string } | null;
    }>;
  }>;
  payments?: Array<{
    id: string;
    status: string;
    amountPaise: number;
    verifiedAmountPaise: number | null;
    paymentMethod: string | null;
    capturedAt: Date | null;
    createdAt: Date;
  }>;
}): OrderDto {
  const cleanItems = order.items.map((item) => ({
    id: item.id,
    planId: item.planId,
    operatingSystemId: item.operatingSystemId,
    billingCycle: item.billingCycle,
    hostname: item.hostname,
    quantity: item.quantity,
    unitPricePaise: item.unitPricePaise,
    osPricePaise: item.osPricePaise,
    discountPaise: item.discountPaise,
    totalPricePaise: item.totalPricePaise,
    planSnapshot: item.planSnapshot,
    operatingSystemSnapshot: item.operatingSystemSnapshot,
  }));

  const dto: OrderDto = {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    subtotalPaise: order.subtotalPaise,
    taxPaise: order.taxPaise,
    taxRateBps: order.taxRateBps,
    discountPaise: order.discountPaise,
    totalPaise: order.totalPaise,
    currency: order.currency,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    items: cleanItems,
  };

  if (order.payments) {
    dto.payments = order.payments.map((p) => ({
      id: p.id,
      status: p.status,
      amountPaise: p.amountPaise,
      verifiedAmountPaise: p.verifiedAmountPaise,
      paymentMethod: p.paymentMethod,
      capturedAt: p.capturedAt ? p.capturedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    }));
    const captured = order.payments.find((p) => p.status === 'CAPTURED');
    dto.paymentStatus = captured
      ? 'CAPTURED'
      : (order.payments[0]?.status ??
          (order.status === OrderStatus.PENDING_PAYMENT ? 'UNPAID' : order.status));
  }

  if (order.items.some((item) => item.subscriptions !== undefined)) {
    let totalUnits = 0;
    let provisionedServers = 0;
    let activeServers = 0;
    for (const item of order.items) {
      totalUnits += item.quantity;
      for (const sub of item.subscriptions ?? []) {
        if (sub.server) {
          provisionedServers += 1;
          if (sub.server.status === 'ACTIVE') {
            activeServers += 1;
          }
        }
      }
    }
    dto.provisioningProgress = {
      orderStatus: order.status,
      totalUnits,
      provisionedServers,
      activeServers,
      pendingUnits: Math.max(0, totalUnits - provisionedServers),
    };
  }

  return dto;
}

async function computeAuthoritativeQuote(
  db: Prisma.TransactionClient | ReturnType<typeof getPrismaClient>,
  params: {
    planId?: string;
    planSlug?: string;
    operatingSystemId: string;
    billingCycle: BillingCycle;
    quantity: number;
    hostname?: string;
  },
): Promise<{
  quote: OrderQuoteDto;
  planSnapshot: Prisma.InputJsonValue;
  operatingSystemSnapshot: Prisma.InputJsonValue;
}> {
  const plan = await db.plan.findFirst({
    where: {
      ...(params.planId ? { id: params.planId } : {}),
      ...(params.planSlug ? { slug: params.planSlug } : {}),
    },
    include: {
      prices: {
        where: {
          billingCycle: params.billingCycle,
          currency: 'INR',
          isActive: true,
        },
      },
      operatingSystems: {
        where: { operatingSystemId: params.operatingSystemId },
        include: { operatingSystem: true },
      },
    },
  });

  if (!plan || !plan.isActive) {
    throw new AppError('Selected VPS plan is unavailable', 404, 'PLAN_NOT_FOUND');
  }

  if (
    plan.availabilityStatus === PlanAvailabilityStatus.OUT_OF_STOCK ||
    plan.availabilityStatus === PlanAvailabilityStatus.COMING_SOON
  ) {
    throw new AppError(
      'Selected VPS plan is not currently available for ordering',
      409,
      'PLAN_UNAVAILABLE',
    );
  }

  const activePrice = plan.prices[0];
  if (!activePrice) {
    throw new AppError(
      `Billing cycle ${params.billingCycle} is not supported for this plan`,
      400,
      'UNSUPPORTED_BILLING_CYCLE',
    );
  }

  const osMapping = plan.operatingSystems[0];
  if (!osMapping || !osMapping.operatingSystem.isActive) {
    throw new AppError(
      'Selected operating system is not compatible with this VPS plan',
      400,
      'INVALID_OPERATING_SYSTEM',
    );
  }

  const os = osMapping.operatingSystem;
  const months = BILLING_CYCLE_MONTHS[params.billingCycle];
  const unitBasePaise = activePrice.amountPaise;
  const unitOsModifierPaise = os.priceModifierPaise * months;
  const unitDiscountPaise = Math.min(activePrice.discountPaise, unitBasePaise);

  const subtotalPaise = (unitBasePaise + unitOsModifierPaise) * params.quantity;
  const discountPaise = unitDiscountPaise * params.quantity;
  const taxablePaise = subtotalPaise - discountPaise;
  const taxRateBps = env.DEFAULT_TAX_RATE_BPS;
  const taxPaise = computeTaxPaise(taxablePaise, taxRateBps);
  const totalPaise = taxablePaise + taxPaise;
  const effectiveMonthlyPaise = Math.round(
    (unitBasePaise + unitOsModifierPaise - unitDiscountPaise) / months,
  );

  const hardwareSpecs = {
    cpuCores: plan.cpuCores,
    ramMB: plan.ramMB,
    storageGB: plan.storageGB,
    storageType: plan.storageType,
    bandwidthLimitGB: plan.bandwidthLimitGB,
    networkSpeedMbps: plan.networkSpeedMbps,
    ipv4Count: plan.ipv4Count,
  };

  const planSnapshot: Prisma.InputJsonValue = {
    id: plan.id,
    name: plan.name,
    slug: plan.slug,
    productType: plan.productType,
    ...hardwareSpecs,
    features: plan.features,
  };

  const operatingSystemSnapshot: Prisma.InputJsonValue = {
    id: os.id,
    name: os.name,
    slug: os.slug,
    version: os.version,
    family: os.family,
    architecture: os.architecture,
    requiresLicense: os.requiresLicense,
    priceModifierPaise: os.priceModifierPaise,
  };

  return {
    quote: {
      planId: plan.id,
      planSlug: plan.slug,
      planName: plan.name,
      productType: plan.productType,
      operatingSystemId: os.id,
      operatingSystemName: os.name,
      operatingSystemVersion: os.version,
      requiresLicense: os.requiresLicense,
      billingCycle: params.billingCycle,
      billingCycleLabel: BILLING_CYCLE_LABELS[params.billingCycle],
      months,
      quantity: params.quantity,
      hostname: params.hostname ?? null,
      currency: 'INR',
      unitBasePaise,
      unitOsModifierPaise,
      unitDiscountPaise,
      subtotalPaise,
      discountPaise,
      taxRateBps,
      taxPaise,
      totalPaise,
      effectiveMonthlyPaise,
      hardwareSpecs,
    },
    planSnapshot,
    operatingSystemSnapshot,
  };
}

export async function getOrderQuote(params: {
  planId?: string;
  planSlug?: string;
  operatingSystemId: string;
  billingCycle: BillingCycle;
  quantity: number;
  hostname?: string;
}): Promise<OrderQuoteDto> {
  const prisma = getPrismaClient();
  const { quote } = await computeAuthoritativeQuote(prisma, params);
  return quote;
}

async function assertOrderIdempotencyMatch(
  prisma: Prisma.TransactionClient | ReturnType<typeof getPrismaClient>,
  existing: {
    items: Array<{
      planId: string;
      operatingSystemId: string;
      billingCycle: BillingCycle;
      quantity: number;
      hostname: string | null;
    }>;
  },
  params: {
    planId?: string;
    planSlug?: string;
    operatingSystemId: string;
    billingCycle: BillingCycle;
    quantity: number;
    hostname?: string;
  },
): Promise<void> {
  const item = existing.items[0];
  if (!item) {
    throw new AppError(
      'Idempotency key has already been used with a different order configuration',
      409,
      'IDEMPOTENCY_KEY_CONFLICT',
    );
  }

  let requestedPlanId = params.planId;
  if (!requestedPlanId && params.planSlug) {
    const matchedPlan = await prisma.plan.findUnique({
      where: { slug: params.planSlug },
      select: { id: true },
    });
    requestedPlanId = matchedPlan?.id;
  }

  const hostnameMismatch =
    params.hostname !== undefined &&
    (item.hostname?.trim().toLowerCase() || null) !==
      (params.hostname.trim().toLowerCase() || null);

  if (
    !requestedPlanId ||
    item.planId !== requestedPlanId ||
    item.operatingSystemId !== params.operatingSystemId ||
    item.billingCycle !== params.billingCycle ||
    item.quantity !== params.quantity ||
    hostnameMismatch
  ) {
    throw new AppError(
      'Idempotency key has already been used with a different order configuration',
      409,
      'IDEMPOTENCY_KEY_CONFLICT',
    );
  }
}

export async function createCustomerOrder(params: {
  userId: string;
  planId?: string;
  planSlug?: string;
  operatingSystemId: string;
  billingCycle: BillingCycle;
  quantity: number;
  hostname?: string;
  expectedTotalPaise?: number;
  idempotencyKey: string;
  ipAddress?: string | null;
}): Promise<{ order: OrderDto; created: boolean }> {
  const prisma = getPrismaClient();

  const existing = await prisma.order.findUnique({
    where: {
      userId_idempotencyKey: {
        userId: params.userId,
        idempotencyKey: params.idempotencyKey,
      },
    },
    include: { items: true },
  });

  if (existing) {
    await assertOrderIdempotencyMatch(prisma, existing, params);
    return { order: mapOrderToDto(existing), created: false };
  }

  try {
    const createdOrder = await prisma.$transaction(async (tx) => {
      const { quote, planSnapshot, operatingSystemSnapshot } =
        await computeAuthoritativeQuote(tx, params);

      if (
        params.expectedTotalPaise !== undefined &&
        params.expectedTotalPaise !== quote.totalPaise
      ) {
        throw new AppError(
          'Plan pricing has changed since your quote was generated. Review the refreshed total.',
          409,
          'PRICE_CHANGED',
          { refreshedQuote: quote },
        );
      }

      const unitNetPaise =
        quote.unitBasePaise + quote.unitOsModifierPaise - quote.unitDiscountPaise;

      return tx.order.create({
        data: {
          orderNumber: generateOrderNumber(),
          userId: params.userId,
          idempotencyKey: params.idempotencyKey,
          status: OrderStatus.PENDING_PAYMENT,
          subtotalPaise: quote.subtotalPaise,
          taxPaise: quote.taxPaise,
          taxRateBps: quote.taxRateBps,
          discountPaise: quote.discountPaise,
          totalPaise: quote.totalPaise,
          currency: quote.currency,
          items: {
            create: {
              planId: quote.planId,
              operatingSystemId: quote.operatingSystemId,
              billingCycle: quote.billingCycle,
              hostname: quote.hostname,
              quantity: quote.quantity,
              unitPricePaise: quote.unitBasePaise,
              osPricePaise: quote.unitOsModifierPaise,
              discountPaise: quote.discountPaise,
              totalPricePaise: unitNetPaise * quote.quantity,
              planSnapshot,
              operatingSystemSnapshot,
            },
          },
        },
        include: { items: true },
      });
    });

    await recordAuditEvent({
      actorUserId: params.userId,
      action: 'ORDER_CREATED',
      resourceType: 'Order',
      resourceId: createdOrder.id,
      metadata: {
        orderNumber: createdOrder.orderNumber,
        totalPaise: createdOrder.totalPaise,
        status: createdOrder.status,
      },
      ipAddress: params.ipAddress,
    });

    return { order: mapOrderToDto(createdOrder), created: true };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const concurrentExisting = await prisma.order.findUnique({
        where: {
          userId_idempotencyKey: {
            userId: params.userId,
            idempotencyKey: params.idempotencyKey,
          },
        },
        include: { items: true },
      });
      if (concurrentExisting) {
        await assertOrderIdempotencyMatch(prisma, concurrentExisting, params);
        return { order: mapOrderToDto(concurrentExisting), created: false };
      }
    }
    throw error;
  }
}

const CUSTOMER_ORDER_DETAIL_INCLUDE = {
  items: {
    include: {
      subscriptions: {
        select: {
          server: {
            select: { id: true, status: true },
          },
        },
      },
    },
  },
  payments: {
    orderBy: { createdAt: 'desc' as const },
    select: {
      id: true,
      status: true,
      amountPaise: true,
      verifiedAmountPaise: true,
      paymentMethod: true,
      capturedAt: true,
      createdAt: true,
    },
  },
} satisfies Prisma.OrderInclude;

export async function listCustomerOrders(params: {
  userId: string;
  page: number;
  limit: number;
  status?: OrderStatus;
}): Promise<{
  orders: OrderDto[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const prisma = getPrismaClient();
  const where: Prisma.OrderWhereInput = {
    userId: params.userId,
    ...(params.status ? { status: params.status } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: CUSTOMER_ORDER_DETAIL_INCLUDE,
    }),
  ]);

  return {
    orders: rows.map(mapOrderToDto),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / filtersLimit(params.limit))),
    },
  };
}

function filtersLimit(limit: number): number {
  return Math.max(1, limit);
}

export async function getCustomerOrderById(params: {
  userId: string;
  orderId: string;
}): Promise<OrderDto> {
  const prisma = getPrismaClient();
  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    include: CUSTOMER_ORDER_DETAIL_INCLUDE,
  });

  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }

  if (order.userId !== params.userId) {
    throw new AppError('Access to requested order is denied', 403, 'FORBIDDEN');
  }

  return mapOrderToDto(order);
}

export async function cancelCustomerOrder(params: {
  userId: string;
  orderId: string;
  ipAddress?: string | null;
}): Promise<OrderDto> {
  const prisma = getPrismaClient();
  const existing = await prisma.order.findUnique({
    where: { id: params.orderId },
    include: { items: true },
  });

  if (!existing) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }

  if (existing.userId !== params.userId) {
    throw new AppError('Access to requested order is denied', 403, 'FORBIDDEN');
  }

  if (existing.status !== OrderStatus.PENDING_PAYMENT) {
    throw new AppError(
      'Only orders awaiting payment can be cancelled',
      409,
      'ORDER_NOT_CANCELLABLE',
    );
  }

  const now = new Date();
  const updatedCount = await prisma.order.updateMany({
    where: {
      id: params.orderId,
      userId: params.userId,
      status: OrderStatus.PENDING_PAYMENT,
    },
    data: {
      status: OrderStatus.CANCELLED,
      cancelledAt: now,
    },
  });

  if (updatedCount.count === 0) {
    throw new AppError('Order status could not be updated', 409, 'ORDER_NOT_CANCELLABLE');
  }

  const updated = await prisma.order.findUniqueOrThrow({
    where: { id: params.orderId },
    include: { items: true },
  });

  await recordAuditEvent({
    actorUserId: params.userId,
    action: 'ORDER_CANCELLED',
    resourceType: 'Order',
    resourceId: updated.id,
    metadata: { orderNumber: updated.orderNumber },
    ipAddress: params.ipAddress,
  });

  return mapOrderToDto(updated);
}
