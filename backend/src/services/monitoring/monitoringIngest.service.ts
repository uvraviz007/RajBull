import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import {
  MonitoringHealthState,
  MonitoringSource,
  MonitoringStatus,
  Prisma,
  ServerStatus,
} from '@prisma/client';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../lib/prisma.js';
import { AppError } from '../../utils/AppError.js';
import { sanitizeMetadata } from '../../utils/redact.js';
import { evaluateSampleAlerts } from './monitoringAlerts.service.js';
import {
  bytesToMebibytesInt,
  computeAllowanceBytesFromGB,
  computeCumulativeNetworkDeltas,
  computeUsagePercent,
  serializeBigInt,
} from './monitoringCalculations.js';

export interface IngestMetricsInput {
  reportId: string;
  observedAt: string;
  bootId?: string;
  cpuUsagePercent: number;
  memoryUsedBytes: bigint;
  memoryTotalBytes: bigint;
  diskUsedBytes: bigint;
  diskTotalBytes: bigint;
  networkRxBytes: bigint;
  networkTxBytes: bigint;
  uptimeSeconds?: bigint;
  loadAverage1m?: number;
  loadAverage5m?: number;
  loadAverage15m?: number;
  extraMetrics?: Record<string, string | number | boolean | null>;
}

function normalizeIp(rawIp?: string | null): string | null {
  if (!rawIp) return null;
  const cleaned = rawIp.startsWith('::ffff:') ? rawIp.slice(7) : rawIp;
  return isIP(cleaned) !== 0 ? cleaned : null;
}

function computeRequestHash(input: IngestMetricsInput, normalizedObservedAt: Date): string {
  const canonical = {
    reportId: input.reportId,
    observedAt: normalizedObservedAt.toISOString(),
    bootId: input.bootId ?? null,
    cpuUsagePercent: Number(input.cpuUsagePercent.toFixed(4)),
    memoryUsedBytes: input.memoryUsedBytes.toString(),
    memoryTotalBytes: input.memoryTotalBytes.toString(),
    diskUsedBytes: input.diskUsedBytes.toString(),
    diskTotalBytes: input.diskTotalBytes.toString(),
    networkRxBytes: input.networkRxBytes.toString(),
    networkTxBytes: input.networkTxBytes.toString(),
    uptimeSeconds: input.uptimeSeconds?.toString() ?? null,
    loadAverage1m: input.loadAverage1m ?? null,
    loadAverage5m: input.loadAverage5m ?? null,
    loadAverage15m: input.loadAverage15m ?? null,
    extraMetrics: input.extraMetrics ?? null,
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

function resolveCurrentUtcMonthPeriod(referenceDate: Date): {
  periodStart: Date;
  periodEnd: Date;
} {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();
  const periodStart = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const periodEnd = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0) - 1);
  return { periodStart, periodEnd };
}

export async function ingestAgentMetrics(params: {
  serverId: string;
  credentialId: string;
  source: MonitoringSource;
  ipAddress?: string | null;
  payload: IngestMetricsInput;
}) {
  const now = new Date();
  const observedAt = new Date(params.payload.observedAt);

  if (Number.isNaN(observedAt.getTime())) {
    throw new AppError('Invalid observedAt timestamp', 400, 'INVALID_OBSERVED_AT');
  }

  const maxFutureMs = env.MONITORING_AGENT_MAX_FUTURE_DRIFT_SECONDS * 1000;
  if (observedAt.getTime() > now.getTime() + maxFutureMs) {
    throw new AppError(
      `Metric timestamp observedAt exceeds maximum allowed future clock skew (${env.MONITORING_AGENT_MAX_FUTURE_DRIFT_SECONDS}s)`,
      400,
      'METRIC_TIMESTAMP_IN_FUTURE',
    );
  }

  const maxPastMs = env.MONITORING_AGENT_MAX_PAST_AGE_DAYS * 24 * 60 * 60 * 1000;
  if (observedAt.getTime() < now.getTime() - maxPastMs) {
    throw new AppError(
      `Metric timestamp observedAt is older than the maximum allowed ${env.MONITORING_AGENT_MAX_PAST_AGE_DAYS}-day ingestion window`,
      400,
      'METRIC_TIMESTAMP_TOO_OLD',
    );
  }

  const requestHash = computeRequestHash(params.payload, observedAt);
  const clientIp = normalizeIp(params.ipAddress);
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "servers" WHERE "id" = ${params.serverId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
    }

    const server = await tx.server.findUniqueOrThrow({
      where: { id: params.serverId },
      include: {
        monitoringConfig: true,
        subscription: {
          select: {
            id: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
          },
        },
      },
    });

    if (server.status === ServerStatus.TERMINATED) {
      throw new AppError('Monitoring ingestion rejected: server is terminated', 403, 'SERVER_TERMINATED');
    }
    if (server.status === ServerStatus.SUSPENDED) {
      throw new AppError('Monitoring ingestion paused while server is suspended', 403, 'SERVER_SUSPENDED');
    }
    if (server.status !== ServerStatus.ACTIVE) {
      throw new AppError(
        `Monitoring ingestion requires ACTIVE server (current status: ${server.status})`,
        403,
        'SERVER_NOT_ACTIVE_FOR_MONITORING',
      );
    }

    const config = server.monitoringConfig;
    if (!config || !config.isEnabled || config.monitoringState === MonitoringHealthState.DISABLED) {
      throw new AppError('Monitoring is disabled for this server', 403, 'MONITORING_DISABLED');
    }

    // 1. Idempotency check on (serverId, reportId)
    const existing = await tx.serverMetric.findUnique({
      where: {
        serverId_reportId: {
          serverId: server.id,
          reportId: params.payload.reportId,
        },
      },
    });

    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new AppError(
          'reportId has already been used with a different telemetry payload',
          409,
          'IDEMPOTENCY_KEY_CONFLICT',
        );
      }

      return {
        accepted: true,
        deduplicated: true,
        metricId: existing.id,
        serverId: server.id,
        reportId: params.payload.reportId,
        observedAt: existing.observedAt.toISOString(),
        monitoringState: config.monitoringState,
        deltas: {
          networkRxDeltaBytes: existing.networkRxDeltaBytes.toString(),
          networkTxDeltaBytes: existing.networkTxDeltaBytes.toString(),
        },
        alertChanges: [],
      };
    }

    // 2. Determine predecessor telemetry sample at or before observedAt for cumulative network deltas
    const previousMetric = await tx.serverMetric.findFirst({
      where: {
        serverId: server.id,
        observedAt: { lte: observedAt },
      },
      orderBy: [{ observedAt: 'desc' }, { receivedAt: 'desc' }],
      select: {
        networkReceivedBytes: true,
        networkTransmittedBytes: true,
        bootId: true,
      },
    });

    const deltas = computeCumulativeNetworkDeltas({
      currentRx: params.payload.networkRxBytes,
      currentTx: params.payload.networkTxBytes,
      currentBootId: params.payload.bootId ?? null,
      previousSample: previousMetric
        ? {
            rx: previousMetric.networkReceivedBytes,
            tx: previousMetric.networkTransmittedBytes,
            bootId: previousMetric.bootId,
          }
        : null,
    });

    const sanitizedExtraInput: Record<string, unknown> = {
      ...(params.payload.extraMetrics ?? {}),
    };
    if (params.payload.loadAverage1m !== undefined) {
      sanitizedExtraInput.loadAverage1m = params.payload.loadAverage1m;
    }
    if (params.payload.loadAverage5m !== undefined) {
      sanitizedExtraInput.loadAverage5m = params.payload.loadAverage5m;
    }
    if (params.payload.loadAverage15m !== undefined) {
      sanitizedExtraInput.loadAverage15m = params.payload.loadAverage15m;
    }

    const extraJson =
      Object.keys(sanitizedExtraInput).length > 0
        ? (sanitizeMetadata(sanitizedExtraInput) as Prisma.InputJsonValue)
        : undefined;

    // 3. Persist immutable telemetry observation
    const createdMetric = await tx.serverMetric.create({
      data: {
        serverId: server.id,
        source: params.source,
        reportId: params.payload.reportId,
        requestHash,
        observedAt,
        receivedAt: now,
        recordedAt: observedAt,
        bootId: params.payload.bootId ?? null,
        cpuUsagePercent: new Prisma.Decimal(params.payload.cpuUsagePercent.toFixed(2)),
        ramUsedMB: bytesToMebibytesInt(params.payload.memoryUsedBytes),
        memoryTotalBytes: params.payload.memoryTotalBytes,
        memoryUsedBytes: params.payload.memoryUsedBytes,
        diskUsedBytes: params.payload.diskUsedBytes,
        diskTotalBytes: params.payload.diskTotalBytes,
        networkReceivedBytes: params.payload.networkRxBytes,
        networkTransmittedBytes: params.payload.networkTxBytes,
        networkRxDeltaBytes: deltas.rxDelta,
        networkTxDeltaBytes: deltas.txDelta,
        uptimeSeconds: params.payload.uptimeSeconds ?? null,
        extraMetrics: extraJson,
      },
    });

    await tx.monitoringCredential.update({
      where: { id: params.credentialId },
      data: {
        lastUsedAt: now,
        lastUsedIp: clientIp,
      },
    });

    // 4. Update billing-period bandwidth rollup ONLY if observedAt falls inside active period
    const activePeriod =
      server.subscription.currentPeriodStart && server.subscription.currentPeriodEnd
        ? {
            periodStart: server.subscription.currentPeriodStart,
            periodEnd: server.subscription.currentPeriodEnd,
          }
        : resolveCurrentUtcMonthPeriod(observedAt);

    const allowanceBytes =
      config.bandwidthLimitBytes ?? computeAllowanceBytesFromGB(server.bandwidthLimitGB);

    let periodBandwidthTotalBytes: bigint | null = null;
    if (observedAt >= activePeriod.periodStart && observedAt <= activePeriod.periodEnd) {
      const addedTotal = deltas.rxDelta + deltas.txDelta;
      const bwRow = await tx.bandwidthUsage.upsert({
        where: {
          serverId_periodStart_periodEnd: {
            serverId: server.id,
            periodStart: activePeriod.periodStart,
            periodEnd: activePeriod.periodEnd,
          },
        },
        create: {
          serverId: server.id,
          subscriptionId: server.subscription.id,
          periodStart: activePeriod.periodStart,
          periodEnd: activePeriod.periodEnd,
          rxBytes: deltas.rxDelta,
          txBytes: deltas.txDelta,
          totalBytes: addedTotal,
          allowanceBytes,
          lastSampleObservedAt: observedAt,
        },
        update: {
          rxBytes: { increment: deltas.rxDelta },
          txBytes: { increment: deltas.txDelta },
          totalBytes: { increment: addedTotal },
          allowanceBytes,
          lastSampleObservedAt:
            !config.latestObservedAt || observedAt >= config.latestObservedAt
              ? observedAt
              : undefined,
        },
      });
      periodBandwidthTotalBytes = bwRow.totalBytes;
    }

    // 5. Out-of-order check: older backfill samples are persisted cleanly without regressing latest pointers or alert state.
    const isLatestSample =
      !config.latestObservedAt || observedAt.getTime() >= config.latestObservedAt.getTime();

    let nextState = config.monitoringState;
    let alertChanges: Awaited<ReturnType<typeof evaluateSampleAlerts>>['changes'] = [];

    if (isLatestSample) {
      const memPercent = computeUsagePercent(
        params.payload.memoryUsedBytes,
        params.payload.memoryTotalBytes,
      );
      const diskPercent = computeUsagePercent(
        params.payload.diskUsedBytes,
        params.payload.diskTotalBytes,
      );

      const alertResult = await evaluateSampleAlerts(tx, {
        serverId: server.id,
        hostname: server.hostname,
        observedAt,
        cpuUsagePercent: params.payload.cpuUsagePercent,
        memoryUsagePercent: memPercent,
        diskUsagePercent: diskPercent,
        bandwidthTotalBytes: periodBandwidthTotalBytes,
        bandwidthAllowanceBytes: allowanceBytes,
        consecutiveCpuBreaches: config.consecutiveCpuBreaches,
        consecutiveMemoryBreaches: config.consecutiveMemoryBreaches,
        consecutiveDiskBreaches: config.consecutiveDiskBreaches,
      });

      alertChanges = alertResult.changes;
      nextState = MonitoringHealthState.HEALTHY;

      await tx.monitoringConfiguration.update({
        where: { id: config.id },
        data: {
          monitoringState: nextState,
          latestObservedAt: observedAt,
          latestBootId: params.payload.bootId ?? config.latestBootId,
          lastReportedIp: clientIp,
          lastErrorMessage: null,
          lastEvaluatedAt: now,
          consecutiveCpuBreaches: alertResult.consecutiveCpuBreaches,
          consecutiveMemoryBreaches: alertResult.consecutiveMemoryBreaches,
          consecutiveDiskBreaches: alertResult.consecutiveDiskBreaches,
        },
      });

      if (server.monitoringStatus !== MonitoringStatus.ACTIVE) {
        await tx.server.update({
          where: { id: server.id },
          data: { monitoringStatus: MonitoringStatus.ACTIVE },
        });
      }
    }

    return {
      accepted: true,
      deduplicated: false,
      outOfOrderBackfill: !isLatestSample,
      metricId: createdMetric.id,
      serverId: server.id,
      reportId: params.payload.reportId,
      observedAt: observedAt.toISOString(),
      monitoringState: nextState,
      deltas: {
        networkRxDeltaBytes: serializeBigInt(deltas.rxDelta),
        networkTxDeltaBytes: serializeBigInt(deltas.txDelta),
        rebootDetected: deltas.rebootDetected,
        counterResetDetected: deltas.counterResetDetected,
      },
      alertChanges,
    };
  });
}
