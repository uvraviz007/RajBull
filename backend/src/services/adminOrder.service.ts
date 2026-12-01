import { BillingCycle, OrderStatus, Prisma, ProductType } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import {
  buildPaginationMeta,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';

const ADMIN_ORDER_LIST_INCLUDE = {
  user: {
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
    },
  },
  items: {
    include: {
      plan: {
        select: { id: true, name: true, slug: true, productType: true },
      },
      subscriptions: {
        select: {
          id: true,
          unitIndex: true,
          status: true,
          server: {
            select: { id: true, hostname: true, status: true },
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
      capturedAt: true,
      createdAt: true,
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
} satisfies Prisma.OrderInclude;

type AdminOrderRow = Prisma.OrderGetPayload<{
  include: typeof ADMIN_ORDER_LIST_INCLUDE;
}>;

function deriveProvisioningStatus(order: AdminOrderRow) {
  let totalUnits = 0;
  let provisionedServers = 0;
  let activeServers = 0;

  for (const item of order.items) {
    totalUnits += item.quantity;
    for (const sub of item.subscriptions) {
      if (sub.server) {
        provisionedServers += 1;
        if (sub.server.status === 'ACTIVE') {
          activeServers += 1;
        }
      }
    }
  }

  return {
    orderStatus: order.status,
    awaitingProvisioning: order.status === OrderStatus.AWAITING_PROVISIONING,
    totalUnits,
    provisionedServers,
    activeServers,
    pendingUnits: Math.max(0, totalUnits - provisionedServers),
  };
}

function mapAdminOrderDto(order: AdminOrderRow) {
  const invoice = order.invoices[0] ?? null;
  return {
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
    customer: order.user,
    provisioningStatus: deriveProvisioningStatus(order),
    items: order.items.map((item) => ({
      id: item.id,
      planId: item.planId,
      productType: item.plan.productType,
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
      subscriptions: item.subscriptions,
    })),
    payments: order.payments.map((p) => ({
      ...p,
      capturedAt: p.capturedAt ? p.capturedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    invoice: invoice
      ? {
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          status: invoice.status,
          totalPaise: invoice.totalPaise,
          issuedAt: invoice.issuedAt ? invoice.issuedAt.toISOString() : null,
        }
      : null,
  };
}

export async function listAdminOrders(params: {
  page: number;
  limit: number;
  search?: string;
  status?: OrderStatus;
  productType?: ProductType;
  billingCycle?: BillingCycle;
  startDate?: string;
  endDate?: string;
  sortBy: 'createdAt' | 'totalPaise' | 'status' | 'orderNumber';
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const createdAtFilter = toPrismaDateFilter(start, end);

  const itemFilter: Prisma.OrderItemWhereInput = {
    ...(params.productType ? { plan: { productType: params.productType } } : {}),
    ...(params.billingCycle ? { billingCycle: params.billingCycle } : {}),
  };

  const where: Prisma.OrderWhereInput = {
    ...(params.status ? { status: params.status } : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
    ...(params.productType || params.billingCycle
      ? { items: { some: itemFilter } }
      : {}),
    ...(params.search
      ? {
          OR: [
            { orderNumber: { contains: params.search, mode: 'insensitive' } },
            { user: { email: { contains: params.search, mode: 'insensitive' } } },
            { user: { fullName: { contains: params.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.OrderOrderByWithRelationInput = {
    [params.sortBy]: params.sortOrder,
  };

  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy,
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: ADMIN_ORDER_LIST_INCLUDE,
    }),
  ]);

  return {
    orders: rows.map(mapAdminOrderDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getAdminOrderById(orderId: string) {
  const prisma = getPrismaClient();
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: ADMIN_ORDER_LIST_INCLUDE,
  });

  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }

  return mapAdminOrderDto(order);
}

export async function listAwaitingProvisioningOrders(params: {
  page: number;
  limit: number;
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();
  const where: Prisma.OrderWhereInput = {
    status: OrderStatus.AWAITING_PROVISIONING,
  };

  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: params.sortOrder },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: ADMIN_ORDER_LIST_INCLUDE,
    }),
  ]);

  return {
    orders: rows.map(mapAdminOrderDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getAdminOrdersSummary(params: {
  startDate?: string;
  endDate?: string;
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const createdAtFilter = toPrismaDateFilter(start, end);
  const where: Prisma.OrderWhereInput = createdAtFilter
    ? { createdAt: createdAtFilter }
    : {};

  const [groupedByStatus, totalAgg, productTypeRows, billingCycleRows] =
    await Promise.all([
      prisma.order.groupBy({
        by: ['status'],
        where,
        _count: { _all: true },
        _sum: { totalPaise: true },
      }),
      prisma.order.aggregate({
        where,
        _count: { _all: true },
        _sum: { totalPaise: true },
      }),
      prisma.$queryRaw<
        Array<{ productType: ProductType; ordersCount: bigint; unitsCount: bigint }>
      >`
        SELECT
          p."productType",
          COUNT(DISTINCT o."id")::bigint AS "ordersCount",
          COALESCE(SUM(oi."quantity"), 0)::bigint AS "unitsCount"
        FROM "order_items" oi
        INNER JOIN "orders" o ON o."id" = oi."orderId"
        INNER JOIN "plans" p ON p."id" = oi."planId"
        WHERE (${start ?? null}::timestamptz IS NULL OR o."createdAt" >= ${start ?? null}::timestamptz)
          AND (${end ?? null}::timestamptz IS NULL OR o."createdAt" <= ${end ?? null}::timestamptz)
        GROUP BY p."productType"
      `,
      prisma.$queryRaw<
        Array<{ billingCycle: BillingCycle; ordersCount: bigint; unitsCount: bigint }>
      >`
        SELECT
          oi."billingCycle",
          COUNT(DISTINCT o."id")::bigint AS "ordersCount",
          COALESCE(SUM(oi."quantity"), 0)::bigint AS "unitsCount"
        FROM "order_items" oi
        INNER JOIN "orders" o ON o."id" = oi."orderId"
        WHERE (${start ?? null}::timestamptz IS NULL OR o."createdAt" >= ${start ?? null}::timestamptz)
          AND (${end ?? null}::timestamptz IS NULL OR o."createdAt" <= ${end ?? null}::timestamptz)
        GROUP BY oi."billingCycle"
      `,
    ]);

  const countsByStatus: Record<OrderStatus, number> = {
    PENDING_PAYMENT: 0,
    PAID: 0,
    AWAITING_PROVISIONING: 0,
    PROVISIONING: 0,
    ACTIVE: 0,
    FULFILLED: 0,
    CANCELLED: 0,
    FAILED: 0,
    REFUNDED: 0,
  };
  for (const row of groupedByStatus) {
    countsByStatus[row.status] = row._count._all;
  }

  const byProductType: Record<ProductType, { ordersCount: number; unitsCount: number }> = {
    LINUX: { ordersCount: 0, unitsCount: 0 },
    WINDOWS: { ordersCount: 0, unitsCount: 0 },
  };
  for (const row of productTypeRows) {
    byProductType[row.productType] = {
      ordersCount: Number(row.ordersCount),
      unitsCount: Number(row.unitsCount),
    };
  }

  const byBillingCycle: Record<BillingCycle, { ordersCount: number; unitsCount: number }> = {
    MONTHLY: { ordersCount: 0, unitsCount: 0 },
    QUARTERLY: { ordersCount: 0, unitsCount: 0 },
    HALF_YEARLY: { ordersCount: 0, unitsCount: 0 },
    YEARLY: { ordersCount: 0, unitsCount: 0 },
  };
  for (const row of billingCycleRows) {
    byBillingCycle[row.billingCycle] = {
      ordersCount: Number(row.ordersCount),
      unitsCount: Number(row.unitsCount),
    };
  }

  return {
    currency: 'INR',
    totalOrders: totalAgg._count._all,
    totalOrderValuePaise: totalAgg._sum.totalPaise ?? 0,
    pendingPaymentOrders: countsByStatus.PENDING_PAYMENT,
    awaitingProvisioningOrders: countsByStatus.AWAITING_PROVISIONING,
    cancelledOrders: countsByStatus.CANCELLED,
    countsByStatus,
    byProductType,
    byBillingCycle,
  };
}
