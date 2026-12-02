import { isIP } from 'node:net';
import {
  Prisma,
  ProductType,
  ServerStatus,
  SubscriptionStatus,
} from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import { buildPaginationMeta } from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';

/**
 * Customer-visible server projection strictly omitting username, ServerCredential,
 * providerId, providerServerId, provider internal notes, and cost data.
 */
export const CUSTOMER_SERVER_SELECT = {
  id: true,
  userId: true,
  hostname: true,
  region: true,
  ipv4Address: true,
  ipv6Address: true,
  connectionPort: true,
  connectionProtocol: true,
  cpuCores: true,
  ramMB: true,
  storageGB: true,
  status: true,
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
      requiresLicense: true,
    },
  },
  subscription: {
    select: {
      id: true,
      status: true,
      billingCycle: true,
      renewalPricePaise: true,
      currency: true,
      startDate: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      nextRenewalDate: true,
      plan: {
        select: {
          id: true,
          name: true,
          slug: true,
          productType: true,
          storageType: true,
          bandwidthLimitGB: true,
          networkSpeedMbps: true,
        },
      },
      orderItem: {
        select: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              status: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.ServerSelect;

type CustomerServerRow = Prisma.ServerGetPayload<{
  select: typeof CUSTOMER_SERVER_SELECT;
}>;

export function mapCustomerServerDto(row: CustomerServerRow) {
  return {
    id: row.id,
    displayName: `${row.subscription.plan.name} (${row.hostname})`,
    hostname: row.hostname,
    productType: row.subscription.plan.productType,
    region: row.region,
    status: row.status,
    provisioningStatus: row.subscription.orderItem.order.status,
    plan: {
      id: row.subscription.plan.id,
      name: row.subscription.plan.name,
      slug: row.subscription.plan.slug,
      productType: row.subscription.plan.productType,
    },
    operatingSystem: row.operatingSystem,
    specs: {
      cpuCores: row.cpuCores,
      ramMB: row.ramMB,
      storageGB: row.storageGB,
      storageType: row.subscription.plan.storageType,
      bandwidthLimitGB: row.subscription.plan.bandwidthLimitGB,
      networkSpeedMbps: row.subscription.plan.networkSpeedMbps,
    },
    network: {
      ipv4Address: row.ipv4Address,
      ipv6Address: row.ipv6Address,
      connectionPort: row.connectionPort,
      connectionProtocol: row.connectionProtocol,
    },
    activationDate: row.provisionedAt ? row.provisionedAt.toISOString() : null,
    suspendedAt: row.suspendedAt ? row.suspendedAt.toISOString() : null,
    terminatedAt: row.terminatedAt ? row.terminatedAt.toISOString() : null,
    subscriptionExpiryDate: row.subscription.currentPeriodEnd
      ? row.subscription.currentPeriodEnd.toISOString()
      : null,
    subscription: {
      id: row.subscription.id,
      status: row.subscription.status,
      billingCycle: row.subscription.billingCycle,
      renewalPricePaise: row.subscription.renewalPricePaise,
      currency: row.subscription.currency,
      startDate: row.subscription.startDate
        ? row.subscription.startDate.toISOString()
        : null,
      currentPeriodStart: row.subscription.currentPeriodStart
        ? row.subscription.currentPeriodStart.toISOString()
        : null,
      currentPeriodEnd: row.subscription.currentPeriodEnd
        ? row.subscription.currentPeriodEnd.toISOString()
        : null,
      nextRenewalDate: row.subscription.nextRenewalDate
        ? row.subscription.nextRenewalDate.toISOString()
        : null,
    },
    order: row.subscription.orderItem.order,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listCustomerServers(params: {
  userId: string;
  page: number;
  limit: number;
  status?: ServerStatus;
  productType?: ProductType;
  search?: string;
  sortBy: 'createdAt' | 'hostname' | 'provisionedAt' | 'status';
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();

  let searchCondition: Prisma.ServerWhereInput | undefined;
  if (params.search) {
    const ipFamily = isIP(params.search);
    if (ipFamily === 4) {
      searchCondition = { ipv4Address: params.search };
    } else if (ipFamily === 6) {
      searchCondition = { ipv6Address: params.search };
    } else {
      searchCondition = {
        OR: [
          { hostname: { contains: params.search, mode: 'insensitive' } },
          { region: { contains: params.search, mode: 'insensitive' } },
        ],
      };
    }
  }

  const where: Prisma.ServerWhereInput = {
    userId: params.userId,
    ...(params.status ? { status: params.status } : {}),
    ...(params.productType
      ? { subscription: { plan: { productType: params.productType } } }
      : {}),
    ...(searchCondition ?? {}),
  };

  const orderBy: Prisma.ServerOrderByWithRelationInput = {
    [params.sortBy]: params.sortOrder,
  };

  const [total, rows] = await Promise.all([
    prisma.server.count({ where }),
    prisma.server.findMany({
      where,
      orderBy,
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: CUSTOMER_SERVER_SELECT,
    }),
  ]);

  return {
    servers: rows.map(mapCustomerServerDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getCustomerServerById(params: {
  userId: string;
  serverId: string;
}) {
  const prisma = getPrismaClient();
  const row = await prisma.server.findUnique({
    where: { id: params.serverId },
    select: CUSTOMER_SERVER_SELECT,
  });

  if (!row) {
    throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
  }

  if (row.userId !== params.userId) {
    throw new AppError('Access to requested server is denied', 403, 'FORBIDDEN');
  }

  return mapCustomerServerDto(row);
}

export async function getCustomerServersSummary(userId: string) {
  const prisma = getPrismaClient();

  const [groupedByStatus, expiredServers, byProductTypeRows] = await Promise.all([
    prisma.server.groupBy({
      by: ['status'],
      where: { userId },
      _count: { _all: true },
    }),
    prisma.server.count({
      where: {
        userId,
        subscription: { status: SubscriptionStatus.EXPIRED },
      },
    }),
    prisma.$queryRaw<Array<{ productType: ProductType; count: bigint }>>`
      SELECT p."productType", COUNT(s."id")::bigint AS count
      FROM "servers" s
      INNER JOIN "subscriptions" sub ON sub."id" = s."subscriptionId"
      INNER JOIN "plans" p ON p."id" = sub."planId"
      WHERE s."userId" = ${userId}::uuid
      GROUP BY p."productType"
    `,
  ]);

  const countsByStatus: Record<ServerStatus, number> = {
    PENDING: 0,
    PROVISIONING: 0,
    ACTIVE: 0,
    SUSPENDED: 0,
    TERMINATED: 0,
    FAILED: 0,
    UNKNOWN: 0,
  };
  let totalServers = 0;
  for (const row of groupedByStatus) {
    countsByStatus[row.status] = row._count._all;
    totalServers += row._count._all;
  }

  const byProductType: Record<ProductType, number> = {
    LINUX: 0,
    WINDOWS: 0,
  };
  for (const row of byProductTypeRows) {
    byProductType[row.productType] = Number(row.count);
  }

  return {
    totalServers,
    activeServers: countsByStatus.ACTIVE,
    suspendedServers: countsByStatus.SUSPENDED,
    pendingServers: countsByStatus.PENDING,
    provisioningServers: countsByStatus.PROVISIONING,
    terminatedServers: countsByStatus.TERMINATED,
    failedServers: countsByStatus.FAILED,
    expiredServers,
    countsByStatus,
    byProductType,
  };
}
