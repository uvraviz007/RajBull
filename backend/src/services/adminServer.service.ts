import { isIP } from 'node:net';
import {
  MonitoringStatus,
  Prisma,
  ProductType,
  ServerStatus,
  SubscriptionStatus,
} from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import {
  buildPaginationMeta,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';

/**
 * Explicit safe server select excluding username and ServerCredential/encrypted materials.
 */
const ADMIN_SERVER_SELECT = {
  id: true,
  userId: true,
  subscriptionId: true,
  providerId: true,
  operatingSystemId: true,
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
  user: {
    select: { id: true, fullName: true, email: true, status: true },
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
  provider: {
    select: {
      id: true,
      name: true,
      providerType: true,
      isActive: true,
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
        select: { id: true, name: true, slug: true, productType: true },
      },
      orderItem: {
        select: {
          order: {
            select: { id: true, orderNumber: true, status: true },
          },
        },
      },
    },
  },
} satisfies Prisma.ServerSelect;

type AdminServerRow = Prisma.ServerGetPayload<{
  select: typeof ADMIN_SERVER_SELECT;
}>;

function mapAdminServerDto(row: AdminServerRow) {
  return {
    id: row.id,
    hostname: row.hostname,
    productType: row.subscription.plan.productType,
    status: row.status,
    monitoringStatus: row.monitoringStatus,
    specs: {
      cpuCores: row.cpuCores,
      ramMB: row.ramMB,
      storageGB: row.storageGB,
    },
    network: {
      ipv4Address: row.ipv4Address,
      ipv6Address: row.ipv6Address,
      connectionPort: row.connectionPort,
      connectionProtocol: row.connectionProtocol,
    },
    providerServerId: row.providerServerId,
    customer: row.user,
    operatingSystem: row.operatingSystem,
    provider: row.provider,
    plan: row.subscription.plan,
    order: row.subscription.orderItem.order,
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
    provisionedAt: row.provisionedAt ? row.provisionedAt.toISOString() : null,
    suspendedAt: row.suspendedAt ? row.suspendedAt.toISOString() : null,
    terminatedAt: row.terminatedAt ? row.terminatedAt.toISOString() : null,
    expiresAt: row.subscription.currentPeriodEnd
      ? row.subscription.currentPeriodEnd.toISOString()
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listAdminServers(params: {
  page: number;
  limit: number;
  status?: ServerStatus;
  productType?: ProductType;
  providerId?: string;
  customerId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  sortBy: 'createdAt' | 'hostname' | 'provisionedAt' | 'status';
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const createdAtFilter = toPrismaDateFilter(start, end);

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
          { providerServerId: { contains: params.search, mode: 'insensitive' } },
          { user: { email: { contains: params.search, mode: 'insensitive' } } },
          { user: { fullName: { contains: params.search, mode: 'insensitive' } } },
          {
            subscription: {
              orderItem: {
                order: {
                  orderNumber: { contains: params.search, mode: 'insensitive' },
                },
              },
            },
          },
        ],
      };
    }
  }

  const where: Prisma.ServerWhereInput = {
    ...(params.status ? { status: params.status } : {}),
    ...(params.providerId ? { providerId: params.providerId } : {}),
    ...(params.customerId ? { userId: params.customerId } : {}),
    ...(params.productType
      ? { subscription: { plan: { productType: params.productType } } }
      : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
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
      select: ADMIN_SERVER_SELECT,
    }),
  ]);

  return {
    servers: rows.map(mapAdminServerDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getAdminServerById(serverId: string) {
  const prisma = getPrismaClient();
  const row = await prisma.server.findUnique({
    where: { id: serverId },
    select: ADMIN_SERVER_SELECT,
  });

  if (!row) {
    throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
  }

  return mapAdminServerDto(row);
}

export async function getAdminServersSummary() {
  const prisma = getPrismaClient();

  const [
    groupedByStatus,
    groupedByMonitoring,
    expiredServers,
    productTypeRows,
  ] = await Promise.all([
    prisma.server.groupBy({
      by: ['status'],
      _count: { _all: true },
    }),
    prisma.server.groupBy({
      by: ['monitoringStatus'],
      _count: { _all: true },
    }),
    prisma.server.count({
      where: { subscription: { status: SubscriptionStatus.EXPIRED } },
    }),
    prisma.$queryRaw<Array<{ productType: ProductType; count: bigint }>>`
      SELECT p."productType", COUNT(s."id")::bigint AS count
      FROM "servers" s
      INNER JOIN "subscriptions" sub ON sub."id" = s."subscriptionId"
      INNER JOIN "plans" p ON p."id" = sub."planId"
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

  const byMonitoringStatus: Record<MonitoringStatus, number> = {
    NOT_CONFIGURED: 0,
    ACTIVE: 0,
    UNAVAILABLE: 0,
  };
  for (const row of groupedByMonitoring) {
    byMonitoringStatus[row.monitoringStatus] = row._count._all;
  }

  const byProductType: Record<ProductType, number> = {
    LINUX: 0,
    WINDOWS: 0,
  };
  for (const row of productTypeRows) {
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
    byMonitoringStatus,
  };
}
