import {
  MonitoringAlertStatus,
  MonitoringHealthState,
  OrderStatus,
  PaymentStatus,
  ProductType,
  ServerStatus,
  SubscriptionStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import {
  MAX_ANALYTICS_RANGE_DAYS,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';
import { sanitizeMetadata } from '../utils/redact.js';

export async function getAdminDashboardSummary(params: {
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
  const periodCreatedAtFilter = toPrismaDateFilter(periodStart, periodEnd)!;

  const [
    totalCustomers,
    activeCustomers,
    newCustomersInPeriod,
    orderCountsByStatus,
    periodOrderCountsByStatus,
    serverCountsByStatus,
    expiredServers,
    capturedRevenueTotalRows,
    capturedRevenuePeriodRows,
    pendingPaymentAmountRows,
    pendingPaymentAmountPeriodRows,
    failedPaymentCount,
    failedPaymentCountPeriod,
    activeLinuxPlans,
    activeWindowsPlans,
    recentOrders,
    recentPayments,
    recentAdminActivity,
  ] = await Promise.all([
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
        createdAt: periodCreatedAtFilter,
      },
    }),
    prisma.order.groupBy({
      by: ['status'],
      _count: { _all: true },
    }),
    prisma.order.groupBy({
      by: ['status'],
      where: { createdAt: periodCreatedAtFilter },
      _count: { _all: true },
    }),
    prisma.server.groupBy({
      by: ['status'],
      _count: { _all: true },
    }),
    prisma.server.count({
      where: {
        subscription: { status: SubscriptionStatus.EXPIRED },
      },
    }),
    prisma.$queryRaw<Array<{ total: bigint; count: bigint }>>`
      SELECT
        COALESCE(SUM(COALESCE("verifiedAmountPaise", "amountPaise")), 0)::bigint AS total,
        COUNT(*)::bigint AS count
      FROM "payments"
      WHERE "status" = 'CAPTURED'
    `,
    prisma.$queryRaw<Array<{ total: bigint; count: bigint }>>`
      SELECT
        COALESCE(SUM(COALESCE("verifiedAmountPaise", "amountPaise")), 0)::bigint AS total,
        COUNT(*)::bigint AS count
      FROM "payments"
      WHERE "status" = 'CAPTURED'
        AND COALESCE("capturedAt", "paidAt", "createdAt") >= ${periodStart}
        AND COALESCE("capturedAt", "paidAt", "createdAt") <= ${periodEnd}
    `,
    prisma.$queryRaw<Array<{ total: bigint; count: bigint }>>`
      SELECT
        COALESCE(SUM("amountPaise"), 0)::bigint AS total,
        COUNT(*)::bigint AS count
      FROM "payments"
      WHERE "status" IN ('CREATED', 'PENDING', 'AUTHORIZED')
    `,
    prisma.$queryRaw<Array<{ total: bigint; count: bigint }>>`
      SELECT
        COALESCE(SUM("amountPaise"), 0)::bigint AS total,
        COUNT(*)::bigint AS count
      FROM "payments"
      WHERE "status" IN ('CREATED', 'PENDING', 'AUTHORIZED')
        AND "createdAt" >= ${periodStart}
        AND "createdAt" <= ${periodEnd}
    `,
    prisma.payment.count({ where: { status: PaymentStatus.FAILED } }),
    prisma.payment.count({
      where: {
        status: PaymentStatus.FAILED,
        createdAt: periodCreatedAtFilter,
      },
    }),
    prisma.plan.count({
      where: { isActive: true, productType: ProductType.LINUX },
    }),
    prisma.plan.count({
      where: { isActive: true, productType: ProductType.WINDOWS },
    }),
    prisma.order.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        totalPaise: true,
        currency: true,
        createdAt: true,
        user: {
          select: { id: true, fullName: true, email: true },
        },
      },
    }),
    prisma.payment.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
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
        order: {
          select: { id: true, orderNumber: true, status: true },
        },
        user: {
          select: { id: true, fullName: true, email: true },
        },
      },
    }),
    prisma.auditLog.findMany({
      take: 10,
      where: {
        OR: [
          { actor: { role: UserRole.OWNER } },
          { action: { startsWith: 'ADMIN_' } },
          { action: { startsWith: 'OWNER_' } },
          { action: { startsWith: 'CUSTOMER_STATUS_' } },
          { action: { startsWith: 'PLAN_' } },
          { action: { startsWith: 'PROVIDER_' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        action: true,
        resourceType: true,
        resourceId: true,
        requestId: true,
        sanitizedMetadata: true,
        createdAt: true,
        actor: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
    }),
  ]);

  const orderStatusMap: Record<OrderStatus, number> = {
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
  let totalOrders = 0;
  for (const row of orderCountsByStatus) {
    orderStatusMap[row.status] = row._count._all;
    totalOrders += row._count._all;
  }

  const periodOrderStatusMap: Record<OrderStatus, number> = {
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
  let periodOrdersCount = 0;
  for (const row of periodOrderCountsByStatus) {
    periodOrderStatusMap[row.status] = row._count._all;
    periodOrdersCount += row._count._all;
  }

  const serverStatusMap: Record<ServerStatus, number> = {
    PENDING: 0,
    PROVISIONING: 0,
    ACTIVE: 0,
    SUSPENDED: 0,
    TERMINATED: 0,
    FAILED: 0,
    UNKNOWN: 0,
  };
  let totalServers = 0;
  for (const row of serverCountsByStatus) {
    serverStatusMap[row.status] = row._count._all;
    totalServers += row._count._all;
  }

  const [monitoringStateGroups, unresolvedAlertsCount] = await Promise.all([
    prisma.monitoringConfiguration.groupBy({
      by: ['monitoringState'],
      _count: { _all: true },
    }),
    prisma.serverMonitoringAlert.count({
      where: {
        status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
      },
    }),
  ]);

  const monitoringStateMap: Record<MonitoringHealthState, number> = {
    NOT_CONFIGURED: 0,
    WAITING_FOR_FIRST_REPORT: 0,
    HEALTHY: 0,
    STALE: 0,
    UNREACHABLE: 0,
    DISABLED: 0,
    ERROR: 0,
  };
  for (const grp of monitoringStateGroups) {
    monitoringStateMap[grp.monitoringState] = grp._count._all;
  }

  return {
    currency: 'INR',
    period: {
      startDate: periodStart.toISOString(),
      endDate: periodEnd.toISOString(),
    },
    totals: {
      totalCustomers,
      activeCustomers,
      totalOrders,
      pendingPaymentOrders: orderStatusMap.PENDING_PAYMENT,
      ordersAwaitingProvisioning: orderStatusMap.AWAITING_PROVISIONING,
      cancelledOrders: orderStatusMap.CANCELLED,
      totalServers,
      activeServers: serverStatusMap.ACTIVE,
      suspendedServers: serverStatusMap.SUSPENDED,
      expiredServers,
      capturedRevenuePaise: Number(capturedRevenueTotalRows[0]?.total ?? 0n),
      capturedPaymentCount: Number(capturedRevenueTotalRows[0]?.count ?? 0n),
      pendingPaymentAmountPaise: Number(pendingPaymentAmountRows[0]?.total ?? 0n),
      pendingPaymentAttemptCount: Number(pendingPaymentAmountRows[0]?.count ?? 0n),
      failedPaymentCount,
      activeLinuxPlans,
      activeWindowsPlans,
    },
    periodStats: {
      newCustomers: newCustomersInPeriod,
      ordersCount: periodOrdersCount,
      pendingPaymentOrders: periodOrderStatusMap.PENDING_PAYMENT,
      ordersAwaitingProvisioning: periodOrderStatusMap.AWAITING_PROVISIONING,
      cancelledOrders: periodOrderStatusMap.CANCELLED,
      capturedRevenuePaise: Number(capturedRevenuePeriodRows[0]?.total ?? 0n),
      capturedPaymentCount: Number(capturedRevenuePeriodRows[0]?.count ?? 0n),
      pendingPaymentAmountPaise: Number(pendingPaymentAmountPeriodRows[0]?.total ?? 0n),
      failedPaymentCount: failedPaymentCountPeriod,
    },
    recentOrders: recentOrders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      totalPaise: order.totalPaise,
      currency: order.currency,
      createdAt: order.createdAt.toISOString(),
      customer: order.user,
    })),
    recentPayments: recentPayments.map((payment) => ({
      id: payment.id,
      providerOrderId: payment.providerOrderId,
      providerPaymentId: payment.providerPaymentId,
      amountPaise: payment.amountPaise,
      verifiedAmountPaise: payment.verifiedAmountPaise,
      currency: payment.currency,
      status: payment.status,
      capturedAt: payment.capturedAt ? payment.capturedAt.toISOString() : null,
      createdAt: payment.createdAt.toISOString(),
      order: payment.order,
      customer: payment.user,
    })),
    recentAdminActivity: recentAdminActivity.map((log) => ({
      id: log.id,
      action: log.action,
      resourceType: log.resourceType,
      resourceId: log.resourceId,
      requestId: log.requestId,
      sanitizedMetadata: sanitizeMetadata(log.sanitizedMetadata),
      createdAt: log.createdAt.toISOString(),
      actor: log.actor,
    })),
    monitoring: {
      healthyServers: monitoringStateMap.HEALTHY,
      staleServers: monitoringStateMap.STALE,
      unreachableServers: monitoringStateMap.UNREACHABLE,
      waitingForFirstReport: monitoringStateMap.WAITING_FOR_FIRST_REPORT,
      unresolvedAlerts: unresolvedAlertsCount,
    },
  };
}
