import { OrderStatus, Prisma, ProductType, UserRole, UserStatus } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import {
  MAX_ANALYTICS_RANGE_DAYS,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';

export type AnalyticsGranularity = 'daily' | 'weekly' | 'monthly';

const GRANULARITY_TO_PG_UNIT: Record<AnalyticsGranularity, 'day' | 'week' | 'month'> = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
};

function pgTruncUnit(granularity: AnalyticsGranularity): Prisma.Sql {
  const unit = GRANULARITY_TO_PG_UNIT[granularity];
  return Prisma.raw(`'${unit}'`);
}

export async function getRevenueAnalytics(params: {
  granularity: AnalyticsGranularity;
  startDate?: string;
  endDate?: string;
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
    defaultDays: 30,
    maxDays: MAX_ANALYTICS_RANGE_DAYS,
  });
  const periodStart = start!;
  const periodEnd = end!;
  const unitSql = pgTruncUnit(params.granularity);

  const [seriesRows, totalsRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{ bucketStart: Date; revenuePaise: bigint; paymentsCount: bigint }>
    >`
      SELECT
        DATE_TRUNC(${unitSql}, COALESCE("capturedAt", "paidAt", "createdAt") AT TIME ZONE 'UTC') AS "bucketStart",
        COALESCE(SUM(COALESCE("verifiedAmountPaise", "amountPaise")), 0)::bigint AS "revenuePaise",
        COUNT(*)::bigint AS "paymentsCount"
      FROM "payments"
      WHERE "status" = 'CAPTURED'
        AND COALESCE("capturedAt", "paidAt", "createdAt") >= ${periodStart}
        AND COALESCE("capturedAt", "paidAt", "createdAt") <= ${periodEnd}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    prisma.$queryRaw<Array<{ revenuePaise: bigint; paymentsCount: bigint }>>`
      SELECT
        COALESCE(SUM(COALESCE("verifiedAmountPaise", "amountPaise")), 0)::bigint AS "revenuePaise",
        COUNT(*)::bigint AS "paymentsCount"
      FROM "payments"
      WHERE "status" = 'CAPTURED'
        AND COALESCE("capturedAt", "paidAt", "createdAt") >= ${periodStart}
        AND COALESCE("capturedAt", "paidAt", "createdAt") <= ${periodEnd}
    `,
  ]);

  return {
    granularity: params.granularity,
    currency: 'INR',
    range: {
      startDate: periodStart.toISOString(),
      endDate: periodEnd.toISOString(),
    },
    totals: {
      capturedRevenuePaise: Number(totalsRows[0]?.revenuePaise ?? 0n),
      capturedPaymentsCount: Number(totalsRows[0]?.paymentsCount ?? 0n),
    },
    series: seriesRows.map((row) => ({
      bucketStart: row.bucketStart.toISOString(),
      capturedRevenuePaise: Number(row.revenuePaise),
      capturedPaymentsCount: Number(row.paymentsCount),
    })),
  };
}

export async function getCustomerAnalytics(params: {
  granularity: AnalyticsGranularity;
  startDate?: string;
  endDate?: string;
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
    defaultDays: 30,
    maxDays: MAX_ANALYTICS_RANGE_DAYS,
  });
  const periodStart = start!;
  const periodEnd = end!;
  const createdAtFilter = toPrismaDateFilter(periodStart, periodEnd)!;
  const unitSql = pgTruncUnit(params.granularity);

  const [
    seriesRows,
    newCustomersInRange,
    verifiedInRange,
    totalCustomers,
    activeCustomers,
    verifiedCustomers,
  ] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        bucketStart: Date;
        registrationsCount: bigint;
        verifiedCount: bigint;
      }>
    >`
      SELECT
        DATE_TRUNC(${unitSql}, "createdAt" AT TIME ZONE 'UTC') AS "bucketStart",
        COUNT(*)::bigint AS "registrationsCount",
        COUNT(*) FILTER (WHERE "emailVerifiedAt" IS NOT NULL)::bigint AS "verifiedCount"
      FROM "users"
      WHERE "role" = 'CUSTOMER'
        AND "deletedAt" IS NULL
        AND "createdAt" >= ${periodStart}
        AND "createdAt" <= ${periodEnd}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    prisma.user.count({
      where: {
        role: UserRole.CUSTOMER,
        deletedAt: null,
        createdAt: createdAtFilter,
      },
    }),
    prisma.user.count({
      where: {
        role: UserRole.CUSTOMER,
        deletedAt: null,
        createdAt: createdAtFilter,
        emailVerifiedAt: { not: null },
      },
    }),
    prisma.user.count({
      where: { role: UserRole.CUSTOMER, deletedAt: null },
    }),
    prisma.user.count({
      where: {
        role: UserRole.CUSTOMER,
        deletedAt: null,
        status: UserStatus.ACTIVE,
      },
    }),
    prisma.user.count({
      where: {
        role: UserRole.CUSTOMER,
        deletedAt: null,
        emailVerifiedAt: { not: null },
      },
    }),
  ]);

  return {
    granularity: params.granularity,
    range: {
      startDate: periodStart.toISOString(),
      endDate: periodEnd.toISOString(),
    },
    totals: {
      totalCustomers,
      activeCustomers,
      verifiedCustomers,
    },
    periodTotals: {
      newCustomersCount: newCustomersInRange,
      verifiedRegistrationsCount: verifiedInRange,
    },
    series: seriesRows.map((row) => ({
      bucketStart: row.bucketStart.toISOString(),
      registrationsCount: Number(row.registrationsCount),
      verifiedRegistrationsCount: Number(row.verifiedCount),
    })),
  };
}

export async function getOrderAnalytics(params: {
  granularity: AnalyticsGranularity;
  startDate?: string;
  endDate?: string;
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
    defaultDays: 30,
    maxDays: MAX_ANALYTICS_RANGE_DAYS,
  });
  const periodStart = start!;
  const periodEnd = end!;
  const createdAtFilter = toPrismaDateFilter(periodStart, periodEnd)!;
  const unitSql = pgTruncUnit(params.granularity);

  const [seriesRows, groupedByStatus, productDistributionRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        bucketStart: Date;
        ordersCount: bigint;
        totalOrderValuePaise: bigint;
        cancelledCount: bigint;
        paidOrFulfilledCount: bigint;
      }>
    >`
      SELECT
        DATE_TRUNC(${unitSql}, "createdAt" AT TIME ZONE 'UTC') AS "bucketStart",
        COUNT(*)::bigint AS "ordersCount",
        COALESCE(SUM("totalPaise"), 0)::bigint AS "totalOrderValuePaise",
        COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::bigint AS "cancelledCount",
        COUNT(*) FILTER (WHERE "status" IN ('PAID', 'AWAITING_PROVISIONING', 'PROVISIONING', 'ACTIVE', 'FULFILLED'))::bigint AS "paidOrFulfilledCount"
      FROM "orders"
      WHERE "createdAt" >= ${periodStart}
        AND "createdAt" <= ${periodEnd}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    prisma.order.groupBy({
      by: ['status'],
      where: { createdAt: createdAtFilter },
      _count: { _all: true },
      _sum: { totalPaise: true },
    }),
    prisma.$queryRaw<
      Array<{
        productType: ProductType;
        ordersCount: bigint;
        unitsCount: bigint;
        totalPricePaise: bigint;
      }>
    >`
      SELECT
        p."productType",
        COUNT(DISTINCT o."id")::bigint AS "ordersCount",
        COALESCE(SUM(oi."quantity"), 0)::bigint AS "unitsCount",
        COALESCE(SUM(oi."totalPricePaise"), 0)::bigint AS "totalPricePaise"
      FROM "order_items" oi
      INNER JOIN "orders" o ON o."id" = oi."orderId"
      INNER JOIN "plans" p ON p."id" = oi."planId"
      WHERE o."createdAt" >= ${periodStart}
        AND o."createdAt" <= ${periodEnd}
      GROUP BY p."productType"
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
  let totalOrdersCount = 0;
  let totalOrderValuePaise = 0;

  for (const row of groupedByStatus) {
    countsByStatus[row.status] = row._count._all;
    totalOrdersCount += row._count._all;
    totalOrderValuePaise += row._sum.totalPaise ?? 0;
  }

  const productTypeDistribution: Record<
    ProductType,
    { ordersCount: number; unitsCount: number; itemSubtotalPaise: number }
  > = {
    LINUX: { ordersCount: 0, unitsCount: 0, itemSubtotalPaise: 0 },
    WINDOWS: { ordersCount: 0, unitsCount: 0, itemSubtotalPaise: 0 },
  };
  for (const row of productDistributionRows) {
    productTypeDistribution[row.productType] = {
      ordersCount: Number(row.ordersCount),
      unitsCount: Number(row.unitsCount),
      itemSubtotalPaise: Number(row.totalPricePaise),
    };
  }

  return {
    granularity: params.granularity,
    currency: 'INR',
    range: {
      startDate: periodStart.toISOString(),
      endDate: periodEnd.toISOString(),
    },
    totals: {
      ordersCount: totalOrdersCount,
      totalOrderValuePaise,
      countsByStatus,
      productTypeDistribution,
    },
    series: seriesRows.map((row) => ({
      bucketStart: row.bucketStart.toISOString(),
      ordersCount: Number(row.ordersCount),
      totalOrderValuePaise: Number(row.totalOrderValuePaise),
      cancelledCount: Number(row.cancelledCount),
      paidOrFulfilledCount: Number(row.paidOrFulfilledCount),
    })),
  };
}

export async function getPlanAnalytics(params: {
  startDate?: string;
  endDate?: string;
  limit: number;
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
    defaultDays: 30,
    maxDays: MAX_ANALYTICS_RANGE_DAYS,
  });
  const periodStart = start!;
  const periodEnd = end!;

  const rows = await prisma.$queryRaw<
    Array<{
      planId: string;
      name: string;
      slug: string;
      productType: ProductType;
      isActive: boolean;
      totalOrdersCount: bigint;
      nonCancelledOrdersCount: bigint;
      totalUnits: bigint;
      totalOrderValuePaise: bigint;
    }>
  >`
    SELECT
      p."id" AS "planId",
      p."name",
      p."slug",
      p."productType",
      p."isActive",
      COUNT(DISTINCT o."id")::bigint AS "totalOrdersCount",
      COUNT(DISTINCT o."id") FILTER (WHERE o."status" NOT IN ('CANCELLED', 'FAILED'))::bigint AS "nonCancelledOrdersCount",
      COALESCE(SUM(oi."quantity"), 0)::bigint AS "totalUnits",
      COALESCE(SUM(o."totalPaise") FILTER (WHERE o."status" NOT IN ('CANCELLED', 'FAILED')), 0)::bigint AS "totalOrderValuePaise"
    FROM "plans" p
    LEFT JOIN "order_items" oi ON oi."planId" = p."id"
    LEFT JOIN "orders" o
      ON o."id" = oi."orderId"
      AND o."createdAt" >= ${periodStart}
      AND o."createdAt" <= ${periodEnd}
    GROUP BY p."id", p."name", p."slug", p."productType", p."isActive"
    ORDER BY "totalOrdersCount" DESC, "totalUnits" DESC, p."displayOrder" ASC
    LIMIT ${params.limit}
  `;

  return {
    currency: 'INR',
    range: {
      startDate: periodStart.toISOString(),
      endDate: periodEnd.toISOString(),
    },
    plans: rows.map((row) => ({
      planId: row.planId,
      name: row.name,
      slug: row.slug,
      productType: row.productType,
      isActive: row.isActive,
      totalOrdersCount: Number(row.totalOrdersCount),
      nonCancelledOrdersCount: Number(row.nonCancelledOrdersCount),
      totalUnits: Number(row.totalUnits),
      nonCancelledOrderValuePaise: Number(row.totalOrderValuePaise),
    })),
  };
}

export async function getPaymentAnalytics(params: {
  granularity: AnalyticsGranularity;
  startDate?: string;
  endDate?: string;
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
    defaultDays: 30,
    maxDays: MAX_ANALYTICS_RANGE_DAYS,
  });
  const periodStart = start!;
  const periodEnd = end!;
  const unitSql = pgTruncUnit(params.granularity);

  const [seriesRows, totalsRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        bucketStart: Date;
        totalAttemptsCount: bigint;
        capturedCount: bigint;
        failedCount: bigint;
        pendingOrAuthorizedCount: bigint;
        refundedCount: bigint;
        capturedAmountPaise: bigint;
      }>
    >`
      SELECT
        DATE_TRUNC(${unitSql}, "createdAt" AT TIME ZONE 'UTC') AS "bucketStart",
        COUNT(*)::bigint AS "totalAttemptsCount",
        COUNT(*) FILTER (WHERE "status" = 'CAPTURED')::bigint AS "capturedCount",
        COUNT(*) FILTER (WHERE "status" = 'FAILED')::bigint AS "failedCount",
        COUNT(*) FILTER (WHERE "status" IN ('CREATED', 'PENDING', 'AUTHORIZED'))::bigint AS "pendingOrAuthorizedCount",
        COUNT(*) FILTER (WHERE "status" IN ('REFUNDED', 'PARTIALLY_REFUNDED'))::bigint AS "refundedCount",
        COALESCE(SUM(COALESCE("verifiedAmountPaise", "amountPaise")) FILTER (WHERE "status" = 'CAPTURED'), 0)::bigint AS "capturedAmountPaise"
      FROM "payments"
      WHERE "createdAt" >= ${periodStart}
        AND "createdAt" <= ${periodEnd}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    prisma.$queryRaw<
      Array<{
        totalAttemptsCount: bigint;
        capturedCount: bigint;
        failedCount: bigint;
        pendingOrAuthorizedCount: bigint;
        refundedCount: bigint;
        capturedAmountPaise: bigint;
      }>
    >`
      SELECT
        COUNT(*)::bigint AS "totalAttemptsCount",
        COUNT(*) FILTER (WHERE "status" = 'CAPTURED')::bigint AS "capturedCount",
        COUNT(*) FILTER (WHERE "status" = 'FAILED')::bigint AS "failedCount",
        COUNT(*) FILTER (WHERE "status" IN ('CREATED', 'PENDING', 'AUTHORIZED'))::bigint AS "pendingOrAuthorizedCount",
        COUNT(*) FILTER (WHERE "status" IN ('REFUNDED', 'PARTIALLY_REFUNDED'))::bigint AS "refundedCount",
        COALESCE(SUM(COALESCE("verifiedAmountPaise", "amountPaise")) FILTER (WHERE "status" = 'CAPTURED'), 0)::bigint AS "capturedAmountPaise"
      FROM "payments"
      WHERE "createdAt" >= ${periodStart}
        AND "createdAt" <= ${periodEnd}
    `,
  ]);

  const totalAttemptsCount = Number(totalsRows[0]?.totalAttemptsCount ?? 0n);
  const capturedCount = Number(totalsRows[0]?.capturedCount ?? 0n);
  const failedCount = Number(totalsRows[0]?.failedCount ?? 0n);
  const pendingOrAuthorizedCount = Number(
    totalsRows[0]?.pendingOrAuthorizedCount ?? 0n,
  );
  const refundedCount = Number(totalsRows[0]?.refundedCount ?? 0n);
  const capturedAmountPaise = Number(totalsRows[0]?.capturedAmountPaise ?? 0n);

  const finalizedDenominator = capturedCount + failedCount;
  const successRatePercent =
    finalizedDenominator === 0
      ? 0
      : Number(((capturedCount / finalizedDenominator) * 100).toFixed(2));

  return {
    granularity: params.granularity,
    currency: 'INR',
    range: {
      startDate: periodStart.toISOString(),
      endDate: periodEnd.toISOString(),
    },
    totals: {
      totalAttemptsCount,
      capturedCount,
      failedCount,
      pendingOrAuthorizedCount,
      refundedCount,
      capturedAmountPaise,
      successRatePercent,
      successRateDefinition: {
        formula: 'capturedCount / (capturedCount + failedCount) * 100',
        numerator: 'CAPTURED',
        denominator: 'CAPTURED + FAILED',
        numeratorCount: capturedCount,
        denominatorCount: finalizedDenominator,
      },
    },
    series: seriesRows.map((row) => ({
      bucketStart: row.bucketStart.toISOString(),
      totalAttemptsCount: Number(row.totalAttemptsCount),
      capturedCount: Number(row.capturedCount),
      failedCount: Number(row.failedCount),
      pendingOrAuthorizedCount: Number(row.pendingOrAuthorizedCount),
      refundedCount: Number(row.refundedCount),
      capturedAmountPaise: Number(row.capturedAmountPaise),
    })),
  };
}
