import {
  BillingCycle,
  Prisma,
  SubscriptionStatus,
} from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import { buildPaginationMeta } from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const CUSTOMER_SUBSCRIPTION_SELECT = {
  id: true,
  userId: true,
  billingCycle: true,
  renewalPricePaise: true,
  currency: true,
  status: true,
  startDate: true,
  currentPeriodStart: true,
  currentPeriodEnd: true,
  nextRenewalDate: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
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
    },
  },
  server: {
    select: {
      id: true,
      hostname: true,
      status: true,
      region: true,
      ipv4Address: true,
      provisionedAt: true,
    },
  },
  orderItem: {
    select: {
      id: true,
      unitPricePaise: true,
      osPricePaise: true,
      discountPaise: true,
      totalPricePaise: true,
      order: {
        select: {
          id: true,
          orderNumber: true,
          status: true,
          createdAt: true,
        },
      },
    },
  },
} satisfies Prisma.SubscriptionSelect;

type CustomerSubscriptionRow = Prisma.SubscriptionGetPayload<{
  select: typeof CUSTOMER_SUBSCRIPTION_SELECT;
}>;

function computeRemainingDays(expiry: Date | null): number | null {
  if (!expiry) return null;
  const diff = expiry.getTime() - Date.now();
  if (diff <= 0) return 0;
  return Math.ceil(diff / DAY_MS);
}

function mapCustomerSubscriptionDto(row: CustomerSubscriptionRow) {
  const renewalEligible =
    row.status === SubscriptionStatus.ACTIVE ||
    row.status === SubscriptionStatus.EXPIRED;

  return {
    id: row.id,
    status: row.status,
    billingCycle: row.billingCycle,
    amountPaise: row.renewalPricePaise,
    currency: row.currency,
    startDate: row.startDate ? row.startDate.toISOString() : null,
    currentPeriodStart: row.currentPeriodStart
      ? row.currentPeriodStart.toISOString()
      : null,
    expiryDate: row.currentPeriodEnd ? row.currentPeriodEnd.toISOString() : null,
    nextBillingDate: row.nextRenewalDate ? row.nextRenewalDate.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    remainingDays: computeRemainingDays(row.currentPeriodEnd),
    renewalEligible,
    plan: row.plan,
    server: row.server
      ? {
          id: row.server.id,
          hostname: row.server.hostname,
          status: row.server.status,
          region: row.server.region,
          ipv4Address: row.server.ipv4Address,
          provisionedAt: row.server.provisionedAt
            ? row.server.provisionedAt.toISOString()
            : null,
        }
      : null,
    order: {
      id: row.orderItem.order.id,
      orderNumber: row.orderItem.order.orderNumber,
      status: row.orderItem.order.status,
      createdAt: row.orderItem.order.createdAt.toISOString(),
    },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listCustomerSubscriptions(params: {
  userId: string;
  page: number;
  limit: number;
  status?: SubscriptionStatus;
  billingCycle?: BillingCycle;
  sortBy: 'createdAt' | 'currentPeriodEnd' | 'nextRenewalDate' | 'renewalPricePaise';
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();

  const where: Prisma.SubscriptionWhereInput = {
    userId: params.userId,
    ...(params.status ? { status: params.status } : {}),
    ...(params.billingCycle ? { billingCycle: params.billingCycle } : {}),
  };

  const orderBy: Prisma.SubscriptionOrderByWithRelationInput = {
    [params.sortBy]: params.sortOrder,
  };

  const [total, rows] = await Promise.all([
    prisma.subscription.count({ where }),
    prisma.subscription.findMany({
      where,
      orderBy,
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: CUSTOMER_SUBSCRIPTION_SELECT,
    }),
  ]);

  return {
    subscriptions: rows.map(mapCustomerSubscriptionDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getCustomerSubscriptionById(params: {
  userId: string;
  subscriptionId: string;
}) {
  const prisma = getPrismaClient();
  const row = await prisma.subscription.findUnique({
    where: { id: params.subscriptionId },
    select: CUSTOMER_SUBSCRIPTION_SELECT,
  });

  if (!row) {
    throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
  }

  if (row.userId !== params.userId) {
    throw new AppError('Access to requested subscription is denied', 403, 'FORBIDDEN');
  }

  return mapCustomerSubscriptionDto(row);
}

export async function getCustomerSubscriptionsSummary(userId: string) {
  const prisma = getPrismaClient();
  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * DAY_MS);

  const [groupedByStatus, groupedByCycle, upcomingExpirationsCount] =
    await Promise.all([
      prisma.subscription.groupBy({
        by: ['status'],
        where: { userId },
        _count: { _all: true },
      }),
      prisma.subscription.groupBy({
        by: ['billingCycle'],
        where: { userId },
        _count: { _all: true },
      }),
      prisma.subscription.count({
        where: {
          userId,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: {
            gte: now,
            lte: thirtyDaysFromNow,
          },
        },
      }),
    ]);

  const countsByStatus: Record<SubscriptionStatus, number> = {
    PENDING: 0,
    ACTIVE: 0,
    EXPIRED: 0,
    SUSPENDED: 0,
    CANCELLED: 0,
  };
  let totalSubscriptions = 0;
  for (const row of groupedByStatus) {
    countsByStatus[row.status] = row._count._all;
    totalSubscriptions += row._count._all;
  }

  const countsByBillingCycle: Record<BillingCycle, number> = {
    MONTHLY: 0,
    QUARTERLY: 0,
    HALF_YEARLY: 0,
    YEARLY: 0,
  };
  for (const row of groupedByCycle) {
    countsByBillingCycle[row.billingCycle] = row._count._all;
  }

  return {
    totalSubscriptions,
    activeSubscriptions: countsByStatus.ACTIVE,
    pendingSubscriptions: countsByStatus.PENDING,
    expiredSubscriptions: countsByStatus.EXPIRED,
    suspendedSubscriptions: countsByStatus.SUSPENDED,
    cancelledSubscriptions: countsByStatus.CANCELLED,
    upcomingExpirationsCount,
    countsByStatus,
    countsByBillingCycle,
  };
}
