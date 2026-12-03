import {
  MonitoringAlertSeverity,
  MonitoringAlertStatus,
  MonitoringAlertType,
  MonitoringHealthState,
  MonitoringSource,
  Prisma,
  ServerStatus,
} from '@prisma/client';
import { getPrismaClient } from '../../lib/prisma.js';
import { AppError } from '../../utils/AppError.js';
import {
  computeAllowanceBytesFromGB,
  computeBandwidthUsagePercent,
  computeUsagePercent,
  MetricResolution,
  resolutionToAggregationInterval,
  resolveMetricQueryWindow,
  roundPercent,
  serializeBigInt,
} from './monitoringCalculations.js';
import { getProviderMonitoringAdapter } from './monitoringProvider.interface.js';

export interface HistoryQueryParams {
  range?: '1h' | '6h' | '24h' | '7d' | '30d' | '90d';
  resolution?: MetricResolution;
  startDate?: string;
  endDate?: string;
  limit?: number;
}

function serializeLatestMetric(row: {
  id: string;
  source: MonitoringSource;
  observedAt: Date;
  receivedAt: Date;
  bootId: string | null;
  cpuUsagePercent: Prisma.Decimal;
  ramUsedMB: number;
  memoryUsedBytes: bigint | null;
  memoryTotalBytes: bigint | null;
  diskUsedBytes: bigint;
  diskTotalBytes: bigint | null;
  networkReceivedBytes: bigint;
  networkTransmittedBytes: bigint;
  networkRxDeltaBytes: bigint;
  networkTxDeltaBytes: bigint;
  uptimeSeconds: bigint | null;
  extraMetrics: Prisma.JsonValue | null;
}) {
  const cpuUsagePercent = Number(row.cpuUsagePercent);
  const memoryUsedBytes = row.memoryUsedBytes ?? BigInt(row.ramUsedMB) * 1_048_576n;
  const memoryUsagePercent = computeUsagePercent(memoryUsedBytes, row.memoryTotalBytes);
  const diskUsagePercent = computeUsagePercent(row.diskUsedBytes, row.diskTotalBytes);

  return {
    id: row.id,
    source: row.source,
    observedAt: row.observedAt.toISOString(),
    receivedAt: row.receivedAt.toISOString(),
    bootId: row.bootId,
    cpuUsagePercent,
    memoryUsedBytes: memoryUsedBytes.toString(),
    memoryTotalBytes: serializeBigInt(row.memoryTotalBytes),
    memoryUsagePercent,
    ramUsedMB: row.ramUsedMB,
    diskUsedBytes: row.diskUsedBytes.toString(),
    diskTotalBytes: serializeBigInt(row.diskTotalBytes),
    diskUsagePercent,
    networkReceivedBytes: row.networkReceivedBytes.toString(),
    networkTransmittedBytes: row.networkTransmittedBytes.toString(),
    networkRxDeltaBytes: row.networkRxDeltaBytes.toString(),
    networkTxDeltaBytes: row.networkTxDeltaBytes.toString(),
    uptimeSeconds: serializeBigInt(row.uptimeSeconds),
    extraMetrics: row.extraMetrics ?? null,
  };
}

function computeFreshnessSnapshot(params: {
  monitoringState: MonitoringHealthState;
  latestObservedAt: Date | null;
  staleThresholdSeconds: number;
  unreachableThresholdSeconds: number;
}) {
  const now = Date.now();
  const ageSeconds = params.latestObservedAt
    ? Math.max(0, Math.floor((now - params.latestObservedAt.getTime()) / 1000))
    : null;

  const isStale =
    ageSeconds !== null && ageSeconds >= params.staleThresholdSeconds;
  const isUnreachable =
    ageSeconds !== null && ageSeconds >= params.unreachableThresholdSeconds;

  return {
    monitoringState: params.monitoringState,
    latestObservedAt: params.latestObservedAt?.toISOString() ?? null,
    telemetryAgeSeconds: ageSeconds,
    isStale,
    isUnreachable,
  };
}

async function assertCustomerServerOwnership(userId: string, serverId: string) {
  const prisma = getPrismaClient();
  const server = await prisma.server.findFirst({
    where: {
      id: serverId,
      userId,
    },
    select: {
      id: true,
      hostname: true,
      displayName: true,
      status: true,
      monitoringStatus: true,
      bandwidthLimitGB: true,
      networkSpeedMbps: true,
      subscription: {
        select: {
          id: true,
          status: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
        },
      },
      monitoringConfig: true,
    },
  });

  if (!server) {
    throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
  }

  return server;
}

async function assertAdminServerExists(serverId: string) {
  const prisma = getPrismaClient();
  const server = await prisma.server.findUnique({
    where: { id: serverId },
    select: {
      id: true,
      userId: true,
      hostname: true,
      displayName: true,
      status: true,
      monitoringStatus: true,
      bandwidthLimitGB: true,
      networkSpeedMbps: true,
      region: true,
      providerId: true,
      providerServerId: true,
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
      provider: {
        select: {
          id: true,
          name: true,
          providerType: true,
        },
      },
      subscription: {
        select: {
          id: true,
          status: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
        },
      },
      monitoringConfig: true,
      monitoringCredentials: {
        where: { isActive: true, revokedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: {
          id: true,
          credentialIdentifier: true,
          lastUsedAt: true,
          expiresAt: true,
          createdAt: true,
        },
      },
    },
  });

  if (!server) {
    throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
  }

  return server;
}

async function fetchMetricsHistoryForServer(
  serverId: string,
  query: HistoryQueryParams,
) {
  const prisma = getPrismaClient();
  const resolved = resolveMetricQueryWindow(query);
  const limit = query.limit ?? 200;

  if (resolved.resolution === 'raw') {
    const rows = await prisma.serverMetric.findMany({
      where: {
        serverId,
        observedAt: {
          gte: resolved.start,
          lte: resolved.end,
        },
      },
      orderBy: { observedAt: 'desc' },
      take: limit,
    });

    const ordered = [...rows].reverse();
    const points = ordered.map((row) => {
      const memUsed = row.memoryUsedBytes ?? BigInt(row.ramUsedMB) * 1_048_576n;
      const cpuPct = Number(row.cpuUsagePercent);
      const memPct = computeUsagePercent(memUsed, row.memoryTotalBytes);
      const diskPct = computeUsagePercent(row.diskUsedBytes, row.diskTotalBytes);
      return {
        timestamp: row.observedAt.toISOString(),
        sampleCount: 1,
        cpuAvgPercent: cpuPct,
        cpuMaxPercent: cpuPct,
        memoryAvgPercent: memPct,
        memoryMaxPercent: memPct,
        diskAvgPercent: diskPct,
        diskMaxPercent: diskPct,
        networkRxDeltaBytes: row.networkRxDeltaBytes.toString(),
        networkTxDeltaBytes: row.networkTxDeltaBytes.toString(),
        uptimeSeconds: serializeBigInt(row.uptimeSeconds),
      };
    });

    const cpuValues = points.map((p) => p.cpuAvgPercent);
    const memValues = points
      .map((p) => p.memoryAvgPercent)
      .filter((v): v is number => v !== null);

    return {
      resolution: resolved.resolution,
      startDate: resolved.start.toISOString(),
      endDate: resolved.end.toISOString(),
      pointCount: points.length,
      summary: {
        sampleCount: points.length,
        avgCpuPercent:
          cpuValues.length > 0
            ? roundPercent(cpuValues.reduce((a, b) => a + b, 0) / cpuValues.length)
            : null,
        maxCpuPercent: cpuValues.length > 0 ? roundPercent(Math.max(...cpuValues)) : null,
        avgMemoryPercent:
          memValues.length > 0
            ? roundPercent(memValues.reduce((a, b) => a + b, 0) / memValues.length)
            : null,
        maxMemoryPercent: memValues.length > 0 ? roundPercent(Math.max(...memValues)) : null,
      },
      points,
    };
  }

  const interval = resolutionToAggregationInterval(resolved.resolution);
  const rows = await prisma.serverMetricAggregate.findMany({
    where: {
      serverId,
      interval,
      bucketStart: {
        gte: resolved.start,
        lte: resolved.end,
      },
    },
    orderBy: { bucketStart: 'desc' },
    take: limit,
  });

  const ordered = [...rows].reverse();
  const points = ordered.map((row) => ({
    timestamp: row.bucketStart.toISOString(),
    sampleCount: row.sampleCount,
    cpuAvgPercent: row.cpuAvgPercent !== null ? Number(row.cpuAvgPercent) : null,
    cpuMaxPercent: row.cpuMaxPercent !== null ? Number(row.cpuMaxPercent) : null,
    memoryAvgPercent: row.memoryAvgPercent !== null ? Number(row.memoryAvgPercent) : null,
    memoryMaxPercent: row.memoryMaxPercent !== null ? Number(row.memoryMaxPercent) : null,
    diskAvgPercent: row.diskAvgPercent !== null ? Number(row.diskAvgPercent) : null,
    diskMaxPercent: row.diskMaxPercent !== null ? Number(row.diskMaxPercent) : null,
    networkRxDeltaBytes: row.networkRxDeltaBytes.toString(),
    networkTxDeltaBytes: row.networkTxDeltaBytes.toString(),
    uptimeSeconds: serializeBigInt(row.uptimeMaxSeconds),
  }));

  let totalSamples = 0;
  let cpuWeighted = 0;
  let cpuSampleWeight = 0;
  let cpuMax: number | null = null;
  let memWeighted = 0;
  let memSampleWeight = 0;
  let memMax: number | null = null;

  for (const pt of points) {
    totalSamples += pt.sampleCount;
    if (pt.cpuAvgPercent !== null) {
      cpuWeighted += pt.cpuAvgPercent * pt.sampleCount;
      cpuSampleWeight += pt.sampleCount;
    }
    if (pt.cpuMaxPercent !== null) {
      cpuMax = cpuMax === null ? pt.cpuMaxPercent : Math.max(cpuMax, pt.cpuMaxPercent);
    }
    if (pt.memoryAvgPercent !== null) {
      memWeighted += pt.memoryAvgPercent * pt.sampleCount;
      memSampleWeight += pt.sampleCount;
    }
    if (pt.memoryMaxPercent !== null) {
      memMax = memMax === null ? pt.memoryMaxPercent : Math.max(memMax, pt.memoryMaxPercent);
    }
  }

  return {
    resolution: resolved.resolution,
    startDate: resolved.start.toISOString(),
    endDate: resolved.end.toISOString(),
    pointCount: points.length,
    summary: {
      sampleCount: totalSamples,
      avgCpuPercent: cpuSampleWeight > 0 ? roundPercent(cpuWeighted / cpuSampleWeight) : null,
      maxCpuPercent: cpuMax !== null ? roundPercent(cpuMax) : null,
      avgMemoryPercent: memSampleWeight > 0 ? roundPercent(memWeighted / memSampleWeight) : null,
      maxMemoryPercent: memMax !== null ? roundPercent(memMax) : null,
    },
    points,
  };
}

async function fetchBandwidthForServer(server: {
  id: string;
  hostname: string;
  bandwidthLimitGB: number | null;
  subscription: {
    id: string;
    currentPeriodStart: Date | null;
    currentPeriodEnd: Date | null;
  };
  monitoringConfig: {
    bandwidthLimitBytes: bigint | null;
    monitoringState: MonitoringHealthState;
  } | null;
}) {
  const prisma = getPrismaClient();

  const usages = await prisma.bandwidthUsage.findMany({
    where: { serverId: server.id },
    orderBy: { periodStart: 'desc' },
    take: 12,
  });

  const currentPeriodStart = server.subscription.currentPeriodStart;
  const currentPeriodEnd = server.subscription.currentPeriodEnd;

  const currentUsageRow =
    currentPeriodStart && currentPeriodEnd
      ? usages.find(
          (u) =>
            u.periodStart.getTime() === currentPeriodStart.getTime() &&
            u.periodEnd.getTime() === currentPeriodEnd.getTime(),
        ) ?? null
      : usages[0] ?? null;

  const fallbackAllowanceBytes =
    server.monitoringConfig?.bandwidthLimitBytes ??
    computeAllowanceBytesFromGB(server.bandwidthLimitGB);

  const currentAllowanceBytes = currentUsageRow?.allowanceBytes ?? fallbackAllowanceBytes;
  const rxBytes = currentUsageRow?.rxBytes ?? 0n;
  const txBytes = currentUsageRow?.txBytes ?? 0n;
  const totalBytes = currentUsageRow?.totalBytes ?? 0n;
  const remainingBytes =
    currentAllowanceBytes !== null
      ? currentAllowanceBytes > totalBytes
        ? currentAllowanceBytes - totalBytes
        : 0n
      : null;
  const overageBytes =
    currentAllowanceBytes !== null && totalBytes > currentAllowanceBytes
      ? totalBytes - currentAllowanceBytes
      : 0n;

  return {
    serverId: server.id,
    hostname: server.hostname,
    measurementUnitStandard: 'SI_DECIMAL_GB_10E9_BYTES',
    monitoringState:
      server.monitoringConfig?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED,
    currentPeriod: {
      periodStart:
        currentUsageRow?.periodStart.toISOString() ??
        currentPeriodStart?.toISOString() ??
        null,
      periodEnd:
        currentUsageRow?.periodEnd.toISOString() ??
        currentPeriodEnd?.toISOString() ??
        null,
      rxBytes: rxBytes.toString(),
      txBytes: txBytes.toString(),
      totalBytes: totalBytes.toString(),
      allowanceBytes: serializeBigInt(currentAllowanceBytes),
      remainingBytes: serializeBigInt(remainingBytes),
      overageBytes: overageBytes.toString(),
      usagePercent: computeBandwidthUsagePercent(totalBytes, currentAllowanceBytes),
      lastSampleObservedAt: currentUsageRow?.lastSampleObservedAt?.toISOString() ?? null,
    },
    history: usages.map((u) => {
      const allowance = u.allowanceBytes ?? fallbackAllowanceBytes;
      return {
        id: u.id,
        periodStart: u.periodStart.toISOString(),
        periodEnd: u.periodEnd.toISOString(),
        rxBytes: u.rxBytes.toString(),
        txBytes: u.txBytes.toString(),
        totalBytes: u.totalBytes.toString(),
        allowanceBytes: serializeBigInt(allowance),
        usagePercent: computeBandwidthUsagePercent(u.totalBytes, allowance),
      };
    }),
  };
}

// ================================
// CUSTOMER MONITORING QUERIES
// ================================

export async function getCustomerServerMonitoringStatus(userId: string, serverId: string) {
  const prisma = getPrismaClient();
  const server = await assertCustomerServerOwnership(userId, serverId);
  const config = server.monitoringConfig;

  const openAlertsCount = await prisma.serverMonitoringAlert.count({
    where: {
      serverId: server.id,
      status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
    },
  });

  if (!config) {
    return {
      serverId: server.id,
      hostname: server.hostname,
      displayName: server.displayName,
      serverStatus: server.status,
      isConfigured: false,
      isEnabled: false,
      monitoringState: MonitoringHealthState.NOT_CONFIGURED,
      legacyMonitoringStatus: server.monitoringStatus,
      reportingIntervalSeconds: null,
      latestObservedAt: null,
      telemetryAgeSeconds: null,
      isStale: false,
      isUnreachable: false,
      openAlertsCount,
    };
  }

  const freshness = computeFreshnessSnapshot({
    monitoringState: config.monitoringState,
    latestObservedAt: config.latestObservedAt,
    staleThresholdSeconds: config.staleThresholdSeconds,
    unreachableThresholdSeconds: config.unreachableThresholdSeconds,
  });

  return {
    serverId: server.id,
    hostname: server.hostname,
    displayName: server.displayName,
    serverStatus: server.status,
    isConfigured: config.monitoringState !== MonitoringHealthState.NOT_CONFIGURED,
    isEnabled: config.isEnabled,
    ...freshness,
    legacyMonitoringStatus: server.monitoringStatus,
    reportingIntervalSeconds: config.reportingIntervalSeconds,
    staleThresholdSeconds: config.staleThresholdSeconds,
    unreachableThresholdSeconds: config.unreachableThresholdSeconds,
    openAlertsCount,
  };
}

export async function getCustomerServerLatestMetrics(userId: string, serverId: string) {
  const prisma = getPrismaClient();
  const server = await assertCustomerServerOwnership(userId, serverId);
  const config = server.monitoringConfig;

  const latest = await prisma.serverMetric.findFirst({
    where: { serverId: server.id },
    orderBy: [{ observedAt: 'desc' }, { receivedAt: 'desc' }],
  });

  const openAlerts = await prisma.serverMonitoringAlert.findMany({
    where: {
      serverId: server.id,
      status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
    },
    orderBy: { triggeredAt: 'desc' },
    select: {
      id: true,
      alertType: true,
      severity: true,
      status: true,
      title: true,
      message: true,
      metricValue: true,
      thresholdValue: true,
      unit: true,
      triggeredAt: true,
      lastObservedAt: true,
    },
  });

  const freshness = config
    ? computeFreshnessSnapshot({
        monitoringState: config.monitoringState,
        latestObservedAt: config.latestObservedAt,
        staleThresholdSeconds: config.staleThresholdSeconds,
        unreachableThresholdSeconds: config.unreachableThresholdSeconds,
      })
    : {
        monitoringState: MonitoringHealthState.NOT_CONFIGURED,
        latestObservedAt: null,
        telemetryAgeSeconds: null,
        isStale: false,
        isUnreachable: false,
      };

  return {
    serverId: server.id,
    hostname: server.hostname,
    serverStatus: server.status,
    isConfigured: Boolean(config && config.monitoringState !== MonitoringHealthState.NOT_CONFIGURED),
    ...freshness,
    metrics: latest ? serializeLatestMetric(latest) : null,
    activeAlerts: openAlerts.map((a) => ({
      id: a.id,
      alertType: a.alertType,
      severity: a.severity,
      status: a.status,
      title: a.title,
      message: a.message,
      metricValue: a.metricValue ? Number(a.metricValue) : null,
      thresholdValue: a.thresholdValue ? Number(a.thresholdValue) : null,
      unit: a.unit,
      triggeredAt: a.triggeredAt.toISOString(),
      lastObservedAt: a.lastObservedAt.toISOString(),
    })),
  };
}

export async function getCustomerServerMetricsHistory(
  userId: string,
  serverId: string,
  query: HistoryQueryParams,
) {
  const server = await assertCustomerServerOwnership(userId, serverId);
  const history = await fetchMetricsHistoryForServer(server.id, query);

  return {
    serverId: server.id,
    hostname: server.hostname,
    monitoringState:
      server.monitoringConfig?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED,
    ...history,
  };
}

export async function getCustomerServerBandwidth(userId: string, serverId: string) {
  const server = await assertCustomerServerOwnership(userId, serverId);
  return fetchBandwidthForServer(server);
}

export async function getCustomerServerAlerts(
  userId: string,
  serverId: string,
  query: {
    status?: MonitoringAlertStatus;
    severity?: MonitoringAlertSeverity;
    alertType?: MonitoringAlertType;
    page?: number;
    limit?: number;
  },
) {
  const prisma = getPrismaClient();
  const server = await assertCustomerServerOwnership(userId, serverId);

  const page = query.page ?? 1;
  const limit = query.limit ?? 25;
  const where: Prisma.ServerMonitoringAlertWhereInput = {
    serverId: server.id,
    ...(query.status ? { status: query.status } : {}),
    ...(query.severity ? { severity: query.severity } : {}),
    ...(query.alertType ? { alertType: query.alertType } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.serverMonitoringAlert.findMany({
      where,
      orderBy: [{ triggeredAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.serverMonitoringAlert.count({ where }),
  ]);

  return {
    serverId: server.id,
    hostname: server.hostname,
    items: items.map((a) => ({
      id: a.id,
      alertType: a.alertType,
      severity: a.severity,
      status: a.status,
      title: a.title,
      message: a.message,
      metricValue: a.metricValue ? Number(a.metricValue) : null,
      thresholdValue: a.thresholdValue ? Number(a.thresholdValue) : null,
      unit: a.unit,
      triggeredAt: a.triggeredAt.toISOString(),
      lastObservedAt: a.lastObservedAt.toISOString(),
      acknowledgedAt: a.acknowledgedAt?.toISOString() ?? null,
      resolvedAt: a.resolvedAt?.toISOString() ?? null,
      resolutionReason: a.resolutionReason,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getCustomerMonitoringSummary(userId: string) {
  const prisma = getPrismaClient();

  const servers = await prisma.server.findMany({
    where: { userId },
    select: {
      id: true,
      hostname: true,
      displayName: true,
      status: true,
      monitoringStatus: true,
      bandwidthLimitGB: true,
      subscription: {
        select: {
          currentPeriodStart: true,
          currentPeriodEnd: true,
        },
      },
      monitoringConfig: {
        select: {
          isEnabled: true,
          monitoringState: true,
          latestObservedAt: true,
          staleThresholdSeconds: true,
          unreachableThresholdSeconds: true,
        },
      },
    },
  });

  const serverIds = servers.map((s) => s.id);
  const openAlerts =
    serverIds.length > 0
      ? await prisma.serverMonitoringAlert.groupBy({
          by: ['severity'],
          where: {
            serverId: { in: serverIds },
            status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
          },
          _count: { _all: true },
        })
      : [];

  const countsByState: Record<MonitoringHealthState, number> = {
    NOT_CONFIGURED: 0,
    WAITING_FOR_FIRST_REPORT: 0,
    HEALTHY: 0,
    STALE: 0,
    UNREACHABLE: 0,
    DISABLED: 0,
    ERROR: 0,
  };

  for (const s of servers) {
    const state = s.monitoringConfig?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED;
    countsByState[state] += 1;
  }

  let openCriticalAlerts = 0;
  let openWarningAlerts = 0;
  let openInfoAlerts = 0;
  for (const grp of openAlerts) {
    if (grp.severity === MonitoringAlertSeverity.CRITICAL) openCriticalAlerts = grp._count._all;
    if (grp.severity === MonitoringAlertSeverity.WARNING) openWarningAlerts = grp._count._all;
    if (grp.severity === MonitoringAlertSeverity.INFO) openInfoAlerts = grp._count._all;
  }

  return {
    totalServers: servers.length,
    monitoredServersCount: servers.filter(
      (s) => s.monitoringConfig && s.monitoringConfig.isEnabled,
    ).length,
    countsByState,
    openAlerts: {
      total: openCriticalAlerts + openWarningAlerts + openInfoAlerts,
      critical: openCriticalAlerts,
      warning: openWarningAlerts,
      info: openInfoAlerts,
    },
    servers: servers.map((s) => ({
      serverId: s.id,
      hostname: s.hostname,
      displayName: s.displayName,
      serverStatus: s.status,
      monitoringState:
        s.monitoringConfig?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED,
      latestObservedAt: s.monitoringConfig?.latestObservedAt?.toISOString() ?? null,
    })),
  };
}

// ================================
// ADMIN / OWNER MONITORING QUERIES
// ================================

export async function getAdminMonitoringOverview() {
  const prisma = getPrismaClient();

  const [
    servers,
    openAlertsBySeverity,
    openAlertsByType,
    latestPerServer,
    jobLeases,
  ] = await Promise.all([
    prisma.server.findMany({
      where: { status: { not: ServerStatus.TERMINATED } },
      select: {
        id: true,
        status: true,
        monitoringStatus: true,
        monitoringConfig: {
          select: {
            isEnabled: true,
            monitoringState: true,
            latestObservedAt: true,
          },
        },
      },
    }),
    prisma.serverMonitoringAlert.groupBy({
      by: ['severity'],
      where: {
        status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
      },
      _count: { _all: true },
    }),
    prisma.serverMonitoringAlert.groupBy({
      by: ['alertType'],
      where: {
        status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
      },
      _count: { _all: true },
    }),
    prisma.$queryRaw<
      Array<{
        serverId: string;
        cpuUsagePercent: Prisma.Decimal;
        memoryUsedBytes: bigint | null;
        memoryTotalBytes: bigint | null;
        ramUsedMB: number;
        diskUsedBytes: bigint;
        diskTotalBytes: bigint | null;
      }>
    >`
      SELECT DISTINCT ON (sm."serverId")
        sm."serverId",
        sm."cpuUsagePercent",
        sm."memoryUsedBytes",
        sm."memoryTotalBytes",
        sm."ramUsedMB",
        sm."diskUsedBytes",
        sm."diskTotalBytes"
      FROM "server_metrics" sm
      INNER JOIN "monitoring_configurations" mc ON mc."serverId" = sm."serverId"
      INNER JOIN "servers" s ON s."id" = sm."serverId"
      WHERE mc."isEnabled" = true
        AND s."status" = 'ACTIVE'
      ORDER BY sm."serverId", sm."observedAt" DESC, sm."receivedAt" DESC
    `,
    prisma.backgroundJobLease.findMany({
      orderBy: { jobName: 'asc' },
    }),
  ]);

  const countsByState: Record<MonitoringHealthState, number> = {
    NOT_CONFIGURED: 0,
    WAITING_FOR_FIRST_REPORT: 0,
    HEALTHY: 0,
    STALE: 0,
    UNREACHABLE: 0,
    DISABLED: 0,
    ERROR: 0,
  };

  for (const s of servers) {
    const state = s.monitoringConfig?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED;
    countsByState[state] += 1;
  }

  // Strictly average across monitored servers WITH reported samples (never drag down with synthetic 0s)
  let cpuSum = 0;
  let cpuCount = 0;
  let memSum = 0;
  let memCount = 0;
  let diskSum = 0;
  let diskCount = 0;

  for (const m of latestPerServer) {
    cpuSum += Number(m.cpuUsagePercent);
    cpuCount += 1;

    const memUsed = m.memoryUsedBytes ?? BigInt(m.ramUsedMB) * 1_048_576n;
    const memPct = computeUsagePercent(memUsed, m.memoryTotalBytes);
    if (memPct !== null) {
      memSum += memPct;
      memCount += 1;
    }

    const diskPct = computeUsagePercent(m.diskUsedBytes, m.diskTotalBytes);
    if (diskPct !== null) {
      diskSum += diskPct;
      diskCount += 1;
    }
  }

  const alertsBySeverity: Record<MonitoringAlertSeverity, number> = {
    INFO: 0,
    WARNING: 0,
    CRITICAL: 0,
  };
  let totalOpenAlerts = 0;
  for (const row of openAlertsBySeverity) {
    alertsBySeverity[row.severity] = row._count._all;
    totalOpenAlerts += row._count._all;
  }

  const alertsByType: Partial<Record<MonitoringAlertType, number>> = {};
  for (const row of openAlertsByType) {
    alertsByType[row.alertType] = row._count._all;
  }

  return {
    fleetCounts: {
      totalNonTerminatedServers: servers.length,
      activeServers: servers.filter((s) => s.status === ServerStatus.ACTIVE).length,
      monitoredConfiguredServers: servers.filter(
        (s) => s.monitoringConfig && s.monitoringConfig.monitoringState !== MonitoringHealthState.NOT_CONFIGURED,
      ).length,
      countsByState,
    },
    utilizationAverages: {
      sampledMonitoredServers: cpuCount,
      avgCpuPercent: cpuCount > 0 ? roundPercent(cpuSum / cpuCount) : null,
      avgMemoryPercent: memCount > 0 ? roundPercent(memSum / memCount) : null,
      avgDiskPercent: diskCount > 0 ? roundPercent(diskSum / diskCount) : null,
    },
    alertsSummary: {
      totalUnresolved: totalOpenAlerts,
      bySeverity: alertsBySeverity,
      byType: alertsByType,
    },
    backgroundJobs: jobLeases.map((job) => ({
      jobName: job.jobName,
      holderId: job.holderId,
      expiresAt: job.expiresAt.toISOString(),
      lastSucceededAt: job.lastSucceededAt?.toISOString() ?? null,
      lastFailedAt: job.lastFailedAt?.toISOString() ?? null,
      lastError: job.lastError,
    })),
  };
}

export async function getAdminFleetMonitoringList(query: {
  state?: MonitoringHealthState;
  serverStatus?: ServerStatus;
  providerId?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const prisma = getPrismaClient();
  const page = query.page ?? 1;
  const limit = query.limit ?? 25;

  const where: Prisma.ServerWhereInput = {
    ...(query.serverStatus ? { status: query.serverStatus } : {}),
    ...(query.providerId ? { providerId: query.providerId } : {}),
    ...(query.state
      ? query.state === MonitoringHealthState.NOT_CONFIGURED
        ? {
            OR: [
              { monitoringConfig: { is: null } },
              { monitoringConfig: { is: { monitoringState: MonitoringHealthState.NOT_CONFIGURED } } },
            ],
          }
        : {
            monitoringConfig: { is: { monitoringState: query.state } },
          }
      : {}),
    ...(query.search
      ? {
          OR: [
            { hostname: { contains: query.search, mode: 'insensitive' } },
            { displayName: { contains: query.search, mode: 'insensitive' } },
            { providerServerId: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [servers, total] = await Promise.all([
    prisma.server.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        hostname: true,
        displayName: true,
        status: true,
        monitoringStatus: true,
        region: true,
        user: {
          select: { id: true, fullName: true, email: true },
        },
        provider: {
          select: { id: true, name: true, providerType: true },
        },
        monitoringConfig: true,
        metrics: {
          orderBy: [{ observedAt: 'desc' }, { receivedAt: 'desc' }],
          take: 1,
        },
        _count: {
          select: {
            monitoringAlerts: {
              where: {
                status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
              },
            },
          },
        },
      },
    }),
    prisma.server.count({ where }),
  ]);

  return {
    items: servers.map((s) => {
      const latest = s.metrics[0] ?? null;
      const state =
        s.monitoringConfig?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED;
      return {
        serverId: s.id,
        hostname: s.hostname,
        displayName: s.displayName,
        serverStatus: s.status,
        region: s.region,
        customer: s.user,
        provider: s.provider,
        monitoringState: state,
        legacyMonitoringStatus: s.monitoringStatus,
        isEnabled: s.monitoringConfig?.isEnabled ?? false,
        latestObservedAt: s.monitoringConfig?.latestObservedAt?.toISOString() ?? null,
        openAlertsCount: s._count.monitoringAlerts,
        latestMetrics: latest ? serializeLatestMetric(latest) : null,
      };
    }),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getAdminServerMonitoringDetail(serverId: string) {
  const prisma = getPrismaClient();
  const server = await assertAdminServerExists(serverId);

  const [latestMetric, activeAlerts] = await Promise.all([
    prisma.serverMetric.findFirst({
      where: { serverId: server.id },
      orderBy: [{ observedAt: 'desc' }, { receivedAt: 'desc' }],
    }),
    prisma.serverMonitoringAlert.findMany({
      where: {
        serverId: server.id,
        status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
      },
      orderBy: { triggeredAt: 'desc' },
    }),
  ]);

  const config = server.monitoringConfig;
  const activeCred = server.monitoringCredentials[0] ?? null;

  return {
    server: {
      id: server.id,
      hostname: server.hostname,
      displayName: server.displayName,
      status: server.status,
      region: server.region,
      providerServerId: server.providerServerId,
      customer: server.user,
      provider: server.provider,
    },
    monitoring: {
      isConfigured: Boolean(config && config.monitoringState !== MonitoringHealthState.NOT_CONFIGURED),
      isEnabled: config?.isEnabled ?? false,
      source: config?.source ?? MonitoringSource.LIGHTWEIGHT_AGENT,
      monitoringState: config?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED,
      legacyMonitoringStatus: server.monitoringStatus,
      reportingIntervalSeconds: config?.reportingIntervalSeconds ?? null,
      staleThresholdSeconds: config?.staleThresholdSeconds ?? null,
      unreachableThresholdSeconds: config?.unreachableThresholdSeconds ?? null,
      latestObservedAt: config?.latestObservedAt?.toISOString() ?? null,
      latestBootId: config?.latestBootId ?? null,
      lastErrorMessage: config?.lastErrorMessage ?? null,
      activeCredential: activeCred
        ? {
            id: activeCred.id,
            credentialIdentifier: activeCred.credentialIdentifier,
            lastUsedAt: activeCred.lastUsedAt?.toISOString() ?? null,
            expiresAt: activeCred.expiresAt?.toISOString() ?? null,
            createdAt: activeCred.createdAt.toISOString(),
          }
        : null,
    },
    latestMetrics: latestMetric ? serializeLatestMetric(latestMetric) : null,
    activeAlerts: activeAlerts.map((a) => ({
      id: a.id,
      alertType: a.alertType,
      severity: a.severity,
      status: a.status,
      title: a.title,
      message: a.message,
      metricValue: a.metricValue ? Number(a.metricValue) : null,
      thresholdValue: a.thresholdValue ? Number(a.thresholdValue) : null,
      unit: a.unit,
      triggeredAt: a.triggeredAt.toISOString(),
      lastObservedAt: a.lastObservedAt.toISOString(),
      acknowledgedAt: a.acknowledgedAt?.toISOString() ?? null,
      acknowledgementNote: a.acknowledgementNote,
    })),
  };
}

export async function getAdminServerMetricsHistory(
  serverId: string,
  query: HistoryQueryParams,
) {
  const server = await assertAdminServerExists(serverId);
  const history = await fetchMetricsHistoryForServer(server.id, query);

  return {
    serverId: server.id,
    hostname: server.hostname,
    monitoringState:
      server.monitoringConfig?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED,
    ...history,
  };
}

export async function getAdminServerBandwidth(serverId: string) {
  const server = await assertAdminServerExists(serverId);
  return fetchBandwidthForServer(server);
}

export async function getAdminMonitoringAlerts(query: {
  status?: MonitoringAlertStatus;
  severity?: MonitoringAlertSeverity;
  alertType?: MonitoringAlertType;
  serverId?: string;
  page?: number;
  limit?: number;
}) {
  const prisma = getPrismaClient();
  const page = query.page ?? 1;
  const limit = query.limit ?? 25;

  const where: Prisma.ServerMonitoringAlertWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.severity ? { severity: query.severity } : {}),
    ...(query.alertType ? { alertType: query.alertType } : {}),
    ...(query.serverId ? { serverId: query.serverId } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.serverMonitoringAlert.findMany({
      where,
      orderBy: [{ status: 'asc' }, { triggeredAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        server: {
          select: {
            id: true,
            hostname: true,
            displayName: true,
            status: true,
            user: {
              select: { id: true, fullName: true, email: true },
            },
          },
        },
        acknowledgedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
    }),
    prisma.serverMonitoringAlert.count({ where }),
  ]);

  return {
    items: items.map((a) => ({
      id: a.id,
      serverId: a.serverId,
      server: a.server,
      alertType: a.alertType,
      severity: a.severity,
      status: a.status,
      title: a.title,
      message: a.message,
      metricValue: a.metricValue ? Number(a.metricValue) : null,
      thresholdValue: a.thresholdValue ? Number(a.thresholdValue) : null,
      unit: a.unit,
      triggeredAt: a.triggeredAt.toISOString(),
      lastObservedAt: a.lastObservedAt.toISOString(),
      acknowledgedAt: a.acknowledgedAt?.toISOString() ?? null,
      acknowledgedBy: a.acknowledgedBy,
      acknowledgementNote: a.acknowledgementNote,
      resolvedAt: a.resolvedAt?.toISOString() ?? null,
      resolutionReason: a.resolutionReason,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getAdminProviderMonitoringSummary() {
  const prisma = getPrismaClient();

  const providers = await prisma.provider.findMany({
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      providerType: true,
      isActive: true,
      servers: {
        where: { status: { not: ServerStatus.TERMINATED } },
        select: {
          id: true,
          status: true,
          monitoringConfig: {
            select: {
              isEnabled: true,
              monitoringState: true,
            },
          },
          _count: {
            select: {
              monitoringAlerts: {
                where: {
                  status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
                },
              },
            },
          },
        },
      },
    },
  });

  return {
    scope: 'RAJBULL_MANAGED_SERVERS_ONLY',
    providers: providers.map((p) => {
      const adapter = getProviderMonitoringAdapter(p.providerType);
      const stateCounts: Record<MonitoringHealthState, number> = {
        NOT_CONFIGURED: 0,
        WAITING_FOR_FIRST_REPORT: 0,
        HEALTHY: 0,
        STALE: 0,
        UNREACHABLE: 0,
        DISABLED: 0,
        ERROR: 0,
      };
      let openAlertsCount = 0;

      for (const s of p.servers) {
        const st =
          s.monitoringConfig?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED;
        stateCounts[st] += 1;
        openAlertsCount += s._count.monitoringAlerts;
      }

      return {
        providerId: p.id,
        providerName: p.name,
        providerType: p.providerType,
        isActive: p.isActive,
        upstreamAdapterStatus: adapter.capabilityStatus,
        managedNonTerminatedServers: p.servers.length,
        activeServers: p.servers.filter((s) => s.status === ServerStatus.ACTIVE).length,
        stateCounts,
        openAlertsCount,
      };
    }),
  };
}
