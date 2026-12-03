import {
  MonitoringAlertStatus,
  MonitoringHealthState,
  OrderStatus,
  ServerStatus,
  SubscriptionStatus,
} from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import { AppError } from '../utils/AppError.js';
import {
  CUSTOMER_VISIBLE_ACTIVITY_ACTIONS,
  mapCustomerActivityDto,
} from './customerActivity.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export async function getCustomerDashboardSummary(userId: string) {
  const prisma = getPrismaClient();
  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * DAY_MS);

  const [
    account,
    serverCountsByStatus,
    expiredServers,
    subscriptionCountsByStatus,
    upcomingExpirations,
    orderCountsByStatus,
    capturedPaymentsAgg,
    recentOrders,
    recentPayments,
    recentInvoices,
    recentActivity,
  ] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phoneNumber: true,
        companyName: true,
        status: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        createdAt: true,
      },
    }),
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
    prisma.subscription.groupBy({
      by: ['status'],
      where: { userId },
      _count: { _all: true },
    }),
    prisma.subscription.findMany({
      where: {
        userId,
        status: SubscriptionStatus.ACTIVE,
        currentPeriodEnd: {
          gte: now,
          lte: thirtyDaysFromNow,
        },
      },
      orderBy: { currentPeriodEnd: 'asc' },
      take: 5,
      select: {
        id: true,
        billingCycle: true,
        renewalPricePaise: true,
        currency: true,
        currentPeriodEnd: true,
        plan: {
          select: { id: true, name: true, slug: true, productType: true },
        },
        server: {
          select: { id: true, hostname: true, status: true },
        },
      },
    }),
    prisma.order.groupBy({
      by: ['status'],
      where: { userId },
      _count: { _all: true },
    }),
    prisma.$queryRaw<Array<{ total: bigint; count: bigint }>>`
      SELECT
        COALESCE(SUM(COALESCE("verifiedAmountPaise", "amountPaise")), 0)::bigint AS total,
        COUNT(*)::bigint AS count
      FROM "payments"
      WHERE "userId" = ${userId}::uuid
        AND "status" = 'CAPTURED'
    `,
    prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        totalPaise: true,
        currency: true,
        createdAt: true,
        items: {
          take: 1,
          select: {
            billingCycle: true,
            quantity: true,
            plan: {
              select: { name: true, slug: true, productType: true },
            },
          },
        },
      },
    }),
    prisma.payment.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        providerOrderId: true,
        providerPaymentId: true,
        amountPaise: true,
        verifiedAmountPaise: true,
        currency: true,
        status: true,
        paymentMethod: true,
        capturedAt: true,
        createdAt: true,
        order: {
          select: { id: true, orderNumber: true, status: true },
        },
      },
    }),
    prisma.invoice.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        totalPaise: true,
        currency: true,
        issuedAt: true,
        createdAt: true,
        order: {
          select: { id: true, orderNumber: true },
        },
      },
    }),
    prisma.auditLog.findMany({
      where: {
        actorUserId: userId,
        action: { in: [...CUSTOMER_VISIBLE_ACTIVITY_ACTIONS] },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        action: true,
        resourceType: true,
        resourceId: true,
        sanitizedMetadata: true,
        createdAt: true,
      },
    }),
  ]);

  if (!account) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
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

  const subStatusMap: Record<SubscriptionStatus, number> = {
    PENDING: 0,
    ACTIVE: 0,
    EXPIRED: 0,
    SUSPENDED: 0,
    CANCELLED: 0,
  };
  let totalSubscriptions = 0;
  for (const row of subscriptionCountsByStatus) {
    subStatusMap[row.status] = row._count._all;
    totalSubscriptions += row._count._all;
  }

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

  const [monitoredServers, openAlertsCount] = await Promise.all([
    prisma.server.findMany({
      where: { userId },
      select: {
        monitoringConfig: { select: { monitoringState: true, isEnabled: true } },
      },
    }),
    prisma.serverMonitoringAlert.count({
      where: {
        server: { userId },
        status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
      },
    }),
  ]);

  return {
    currency: 'INR',
    account: {
      id: account.id,
      fullName: account.fullName,
      email: account.email,
      phoneNumber: account.phoneNumber,
      companyName: account.companyName,
      status: account.status,
      emailVerified: account.emailVerifiedAt !== null,
      emailVerifiedAt: account.emailVerifiedAt
        ? account.emailVerifiedAt.toISOString()
        : null,
      lastLoginAt: account.lastLoginAt ? account.lastLoginAt.toISOString() : null,
      createdAt: account.createdAt.toISOString(),
    },
    servers: {
      total: totalServers,
      active: serverStatusMap.ACTIVE,
      suspended: serverStatusMap.SUSPENDED,
      expired: expiredServers,
    },
    subscriptions: {
      total: totalSubscriptions,
      active: subStatusMap.ACTIVE,
      upcomingExpirationsCount: upcomingExpirations.length,
      upcomingExpirations: upcomingExpirations.map((sub) => ({
        id: sub.id,
        billingCycle: sub.billingCycle,
        renewalPricePaise: sub.renewalPricePaise,
        currency: sub.currency,
        expiryDate: sub.currentPeriodEnd
          ? sub.currentPeriodEnd.toISOString()
          : null,
        plan: sub.plan,
        server: sub.server,
      })),
    },
    orders: {
      total: totalOrders,
      pendingPayment: orderStatusMap.PENDING_PAYMENT,
      awaitingProvisioning: orderStatusMap.AWAITING_PROVISIONING,
      completed: orderStatusMap.ACTIVE + orderStatusMap.FULFILLED,
      cancelled: orderStatusMap.CANCELLED,
    },
    payments: {
      currency: 'INR',
      totalCapturedAmountPaise: Number(capturedPaymentsAgg[0]?.total ?? 0n),
      capturedPaymentsCount: Number(capturedPaymentsAgg[0]?.count ?? 0n),
    },
    recentOrders: recentOrders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      totalPaise: order.totalPaise,
      currency: order.currency,
      billingCycle: order.items[0]?.billingCycle ?? null,
      planName: order.items[0]?.plan.name ?? null,
      productType: order.items[0]?.plan.productType ?? null,
      createdAt: order.createdAt.toISOString(),
    })),
    recentPayments: recentPayments.map((p) => ({
      id: p.id,
      orderId: p.order.id,
      orderNumber: p.order.orderNumber,
      transactionReference: p.providerPaymentId ?? p.providerOrderId,
      amountPaise: p.verifiedAmountPaise ?? p.amountPaise,
      currency: p.currency,
      status: p.status,
      paymentMethod: p.paymentMethod,
      capturedAt: p.capturedAt ? p.capturedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    recentInvoices: recentInvoices.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      orderId: inv.order.id,
      orderNumber: inv.order.orderNumber,
      status: inv.status,
      totalPaise: inv.totalPaise,
      currency: inv.currency,
      issuedAt: inv.issuedAt ? inv.issuedAt.toISOString() : null,
      createdAt: inv.createdAt.toISOString(),
    })),
    recentActivity: recentActivity.map(mapCustomerActivityDto),
    monitoring: {
      configuredServers: monitoredServers.filter((s) => Boolean(s.monitoringConfig?.isEnabled))
        .length,
      healthyServers: monitoredServers.filter(
        (s) => s.monitoringConfig?.monitoringState === MonitoringHealthState.HEALTHY,
      ).length,
      staleOrUnreachableServers: monitoredServers.filter(
        (s) =>
          s.monitoringConfig?.monitoringState === MonitoringHealthState.STALE ||
          s.monitoringConfig?.monitoringState === MonitoringHealthState.UNREACHABLE,
      ).length,
      unresolvedAlerts: openAlertsCount,
    },
  };
}
