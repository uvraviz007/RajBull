import {
  OrderStatus,
  PaymentStatus,
  Prisma,
  ServerStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import {
  buildPaginationMeta,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditEvent } from './audit.service.js';

const SAFE_CUSTOMER_SELECT = {
  id: true,
  fullName: true,
  email: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

type SafeCustomerRow = Prisma.UserGetPayload<{
  select: typeof SAFE_CUSTOMER_SELECT & {
    _count: {
      select: {
        orders: true;
        payments: true;
        servers: true;
        subscriptions: true;
      };
    };
  };
}>;

function mapCustomerSummary(row: SafeCustomerRow) {
  return {
    id: row.id,
    fullName: row.fullName,
    email: row.email,
    role: row.role,
    status: row.status,
    emailVerified: row.emailVerifiedAt !== null,
    emailVerifiedAt: row.emailVerifiedAt ? row.emailVerifiedAt.toISOString() : null,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    counts: {
      orders: row._count.orders,
      payments: row._count.payments,
      servers: row._count.servers,
      subscriptions: row._count.subscriptions,
    },
  };
}

async function assertCustomerRecord(
  db: Prisma.TransactionClient | ReturnType<typeof getPrismaClient>,
  customerId: string,
) {
  const user = await db.user.findUnique({
    where: { id: customerId },
    select: {
      ...SAFE_CUSTOMER_SELECT,
      deletedAt: true,
    },
  });

  if (!user || user.deletedAt !== null) {
    throw new AppError('Customer not found', 404, 'CUSTOMER_NOT_FOUND');
  }

  if (user.role !== UserRole.CUSTOMER) {
    throw new AppError(
      'Owner accounts cannot be accessed or modified through customer management endpoints',
      403,
      'OWNER_ACCOUNT_PROTECTED',
    );
  }

  return user;
}

export async function listAdminCustomers(params: {
  page: number;
  limit: number;
  search?: string;
  status?: UserStatus;
  emailVerified?: boolean;
  startDate?: string;
  endDate?: string;
  sortBy: 'createdAt' | 'fullName' | 'email' | 'lastLoginAt';
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const createdAtFilter = toPrismaDateFilter(start, end);

  const where: Prisma.UserWhereInput = {
    role: UserRole.CUSTOMER,
    deletedAt: null,
    ...(params.status ? { status: params.status } : {}),
    ...(params.emailVerified === true ? { emailVerifiedAt: { not: null } } : {}),
    ...(params.emailVerified === false ? { emailVerifiedAt: null } : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
    ...(params.search
      ? {
          OR: [
            { fullName: { contains: params.search, mode: 'insensitive' } },
            { email: { contains: params.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.UserOrderByWithRelationInput = {
    [params.sortBy]: params.sortOrder,
  };

  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy,
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: {
        ...SAFE_CUSTOMER_SELECT,
        _count: {
          select: {
            orders: true,
            payments: true,
            servers: true,
            subscriptions: true,
          },
        },
      },
    }),
  ]);

  return {
    customers: rows.map(mapCustomerSummary),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getAdminCustomerById(customerId: string) {
  const prisma = getPrismaClient();
  const customer = await assertCustomerRecord(prisma, customerId);

  const [
    counts,
    capturedSpendRows,
    awaitingProvisioningOrders,
    activeServers,
    activeSessionsCount,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: customer.id },
      select: {
        _count: {
          select: {
            orders: true,
            payments: true,
            servers: true,
            subscriptions: true,
            invoices: true,
          },
        },
      },
    }),
    prisma.$queryRaw<Array<{ total: bigint; count: bigint }>>`
      SELECT
        COALESCE(SUM(COALESCE("verifiedAmountPaise", "amountPaise")), 0)::bigint AS total,
        COUNT(*)::bigint AS count
      FROM "payments"
      WHERE "userId" = ${customer.id}::uuid AND "status" = 'CAPTURED'
    `,
    prisma.order.count({
      where: {
        userId: customer.id,
        status: OrderStatus.AWAITING_PROVISIONING,
      },
    }),
    prisma.server.count({
      where: {
        userId: customer.id,
        status: ServerStatus.ACTIVE,
      },
    }),
    prisma.session.count({
      where: {
        userId: customer.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    }),
  ]);

  return {
    id: customer.id,
    fullName: customer.fullName,
    email: customer.email,
    role: customer.role,
    status: customer.status,
    emailVerified: customer.emailVerifiedAt !== null,
    emailVerifiedAt: customer.emailVerifiedAt
      ? customer.emailVerifiedAt.toISOString()
      : null,
    lastLoginAt: customer.lastLoginAt ? customer.lastLoginAt.toISOString() : null,
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
    summary: {
      totalOrders: counts._count.orders,
      awaitingProvisioningOrders,
      totalPayments: counts._count.payments,
      capturedPaymentsCount: Number(capturedSpendRows[0]?.count ?? 0n),
      capturedSpentPaise: Number(capturedSpendRows[0]?.total ?? 0n),
      currency: 'INR',
      totalServers: counts._count.servers,
      activeServers,
      totalSubscriptions: counts._count.subscriptions,
      totalInvoices: counts._count.invoices,
      activeSessionsCount,
    },
  };
}

export async function listAdminCustomerOrders(params: {
  customerId: string;
  page: number;
  limit: number;
  status?: OrderStatus;
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();
  await assertCustomerRecord(prisma, params.customerId);

  const where: Prisma.OrderWhereInput = {
    userId: params.customerId,
    ...(params.status ? { status: params.status } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: params.sortOrder },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: { items: true },
    }),
  ]);

  return {
    orders: rows.map((order) => ({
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
      items: order.items,
    })),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function listAdminCustomerPayments(params: {
  customerId: string;
  page: number;
  limit: number;
  status?: PaymentStatus;
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();
  await assertCustomerRecord(prisma, params.customerId);

  const where: Prisma.PaymentWhereInput = {
    userId: params.customerId,
    ...(params.status ? { status: params.status } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: params.sortOrder },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: {
        id: true,
        orderId: true,
        provider: true,
        providerOrderId: true,
        providerPaymentId: true,
        receipt: true,
        amountPaise: true,
        verifiedAmountPaise: true,
        currency: true,
        status: true,
        paymentMethod: true,
        failureCode: true,
        failureReason: true,
        needsReconciliation: true,
        authorizedAt: true,
        verifiedAt: true,
        capturedAt: true,
        paidAt: true,
        createdAt: true,
        order: {
          select: { id: true, orderNumber: true, status: true },
        },
      },
    }),
  ]);

  return {
    payments: rows.map((p) => ({
      ...p,
      authorizedAt: p.authorizedAt ? p.authorizedAt.toISOString() : null,
      verifiedAt: p.verifiedAt ? p.verifiedAt.toISOString() : null,
      capturedAt: p.capturedAt ? p.capturedAt.toISOString() : null,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function listAdminCustomerServers(params: {
  customerId: string;
  page: number;
  limit: number;
  status?: ServerStatus;
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();
  await assertCustomerRecord(prisma, params.customerId);

  const where: Prisma.ServerWhereInput = {
    userId: params.customerId,
    ...(params.status ? { status: params.status } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.server.count({ where }),
    prisma.server.findMany({
      where,
      orderBy: { createdAt: params.sortOrder },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: {
        id: true,
        hostname: true,
        providerServerId: true,
        ipv4Address: true,
        ipv6Address: true,
        connectionPort: true,
        connectionProtocol: true,
        cpuCores: true,
        ramMB: true,
        storageGB: true,
        status: true,
        monitoringStatus: true,
        provisionedAt: true,
        suspendedAt: true,
        terminatedAt: true,
        createdAt: true,
        updatedAt: true,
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
        provider: {
          select: { id: true, name: true, providerType: true },
        },
        subscription: {
          select: {
            id: true,
            status: true,
            billingCycle: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
            nextRenewalDate: true,
            plan: {
              select: { id: true, name: true, slug: true, productType: true },
            },
          },
        },
      },
    }),
  ]);

  return {
    servers: rows.map((s) => ({
      id: s.id,
      hostname: s.hostname,
      providerServerId: s.providerServerId,
      ipv4Address: s.ipv4Address,
      ipv6Address: s.ipv6Address,
      connectionPort: s.connectionPort,
      connectionProtocol: s.connectionProtocol,
      cpuCores: s.cpuCores,
      ramMB: s.ramMB,
      storageGB: s.storageGB,
      status: s.status,
      monitoringStatus: s.monitoringStatus,
      productType: s.subscription.plan.productType,
      operatingSystem: s.operatingSystem,
      provider: s.provider,
      subscriptionId: s.subscription.id,
      subscriptionStatus: s.subscription.status,
      provisionedAt: s.provisionedAt ? s.provisionedAt.toISOString() : null,
      suspendedAt: s.suspendedAt ? s.suspendedAt.toISOString() : null,
      terminatedAt: s.terminatedAt ? s.terminatedAt.toISOString() : null,
      expiresAt: s.subscription.currentPeriodEnd
        ? s.subscription.currentPeriodEnd.toISOString()
        : null,
      createdAt: s.createdAt.toISOString(),
    })),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function updateAdminCustomerStatus(params: {
  customerId: string;
  status: UserStatus;
  reason?: string;
  actorUserId: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const existing = await assertCustomerRecord(tx, params.customerId);
    const previousStatus = existing.status;

    const updated = await tx.user.update({
      where: { id: existing.id },
      data: { status: params.status },
      select: SAFE_CUSTOMER_SELECT,
    });

    let revokedSessionsCount = 0;
    if (params.status !== UserStatus.ACTIVE) {
      const revoked = await tx.session.updateMany({
        where: {
          userId: existing.id,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      revokedSessionsCount = revoked.count;
    }

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'CUSTOMER_STATUS_UPDATED',
      resourceType: 'User',
      resourceId: existing.id,
      metadata: {
        previousStatus,
        newStatus: params.status,
        revokedSessionsCount,
        ...(params.reason ? { reason: params.reason } : {}),
      },
      ipAddress: params.ipAddress,
      tx,
    });

    return {
      customer: {
        id: updated.id,
        fullName: updated.fullName,
        email: updated.email,
        role: updated.role,
        status: updated.status,
        emailVerified: updated.emailVerifiedAt !== null,
        emailVerifiedAt: updated.emailVerifiedAt
          ? updated.emailVerifiedAt.toISOString()
          : null,
        lastLoginAt: updated.lastLoginAt
          ? updated.lastLoginAt.toISOString()
          : null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
      revokedSessionsCount,
    };
  });
}
