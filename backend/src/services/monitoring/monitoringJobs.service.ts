import { randomUUID } from 'node:crypto';
import {
  AggregationInterval,
  MonitoringHealthState,
  ServerStatus,
} from '@prisma/client';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../lib/prisma.js';
import { evaluateServerConnectivityState } from './monitoringAlerts.service.js';
import {
  computeAllowanceBytesFromGB,
  truncateToBucketStart,
} from './monitoringCalculations.js';

const PROCESS_HOLDER_ID = `${process.pid}-${randomUUID().slice(0, 8)}`;
let schedulerTimer: NodeJS.Timeout | null = null;
let schedulerRunning = false;

export async function withJobLease<T>(
  jobName: string,
  leaseSeconds: number,
  work: () => Promise<T>,
): Promise<{ executed: boolean; result?: T }> {
  const prisma = getPrismaClient();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + leaseSeconds * 1000);

  const acquired = await prisma.$queryRaw<Array<{ jobName: string }>>`
    INSERT INTO "background_job_leases" ("jobName", "holderId", "acquiredAt", "expiresAt", "updatedAt")
    VALUES (${jobName}, ${PROCESS_HOLDER_ID}, ${now}, ${expiresAt}, ${now})
    ON CONFLICT ("jobName") DO UPDATE
    SET
      "holderId" = EXCLUDED."holderId",
      "acquiredAt" = EXCLUDED."acquiredAt",
      "expiresAt" = EXCLUDED."expiresAt",
      "updatedAt" = ${now}
    WHERE "background_job_leases"."expiresAt" <= ${now}
    RETURNING "jobName"
  `;

  if (acquired.length === 0) {
    return { executed: false };
  }

  try {
    const result = await work();
    const completedAt = new Date();
    await prisma.backgroundJobLease.update({
      where: { jobName },
      data: {
        lastSucceededAt: completedAt,
        lastError: null,
        expiresAt: completedAt, // Release lease cleanly on completion
      },
    });
    return { executed: true, result };
  } catch (error) {
    const failedAt = new Date();
    const message = error instanceof Error ? error.message.slice(0, 500) : 'Unknown job error';
    await prisma.backgroundJobLease.update({
      where: { jobName },
      data: {
        lastFailedAt: failedAt,
        lastError: message,
        expiresAt: failedAt,
      },
    });
    throw error;
  }
}

export async function runConnectivityAndAlertSweep(now = new Date()) {
  const prisma = getPrismaClient();
  const configs = await prisma.monitoringConfiguration.findMany({
    where: {
      isEnabled: true,
      monitoringState: {
        in: [
          MonitoringHealthState.WAITING_FOR_FIRST_REPORT,
          MonitoringHealthState.HEALTHY,
          MonitoringHealthState.STALE,
          MonitoringHealthState.UNREACHABLE,
        ],
      },
      server: {
        status: ServerStatus.ACTIVE,
      },
    },
    include: {
      server: {
        select: {
          id: true,
          hostname: true,
          status: true,
        },
      },
    },
    take: 500,
  });

  let evaluatedCount = 0;
  let staleCount = 0;
  let unreachableCount = 0;

  for (const cfg of configs) {
    const outcome = await prisma.$transaction((tx) =>
      evaluateServerConnectivityState(tx, {
        serverId: cfg.server.id,
        hostname: cfg.server.hostname,
        serverStatus: cfg.server.status,
        isEnabled: cfg.isEnabled,
        currentState: cfg.monitoringState,
        latestObservedAt: cfg.latestObservedAt,
        staleThresholdSeconds: cfg.staleThresholdSeconds,
        unreachableThresholdSeconds: cfg.unreachableThresholdSeconds,
        now,
      }),
    );

    evaluatedCount += 1;
    if (outcome.nextState === MonitoringHealthState.STALE) staleCount += 1;
    if (outcome.nextState === MonitoringHealthState.UNREACHABLE) unreachableCount += 1;
  }

  return {
    evaluatedCount,
    staleCount,
    unreachableCount,
  };
}

export async function aggregateFiveMinuteMetrics(params?: {
  since?: Date;
  until?: Date;
}) {
  const prisma = getPrismaClient();
  const until = params?.until ?? new Date();
  const since =
    params?.since ?? new Date(until.getTime() - 24 * 60 * 60 * 1000);

  const affected = await prisma.$executeRaw`
    INSERT INTO "server_metric_aggregates" (
      "id",
      "serverId",
      "interval",
      "bucketStart",
      "sampleCount",
      "cpuAvgPercent",
      "cpuMaxPercent",
      "memoryAvgPercent",
      "memoryMaxPercent",
      "diskAvgPercent",
      "diskMaxPercent",
      "networkRxDeltaBytes",
      "networkTxDeltaBytes",
      "uptimeMaxSeconds",
      "createdAt",
      "updatedAt"
    )
    SELECT
      gen_random_uuid(),
      sm."serverId",
      'FIVE_MINUTES'::"AggregationInterval",
      to_timestamp(floor(extract(epoch FROM sm."observedAt") / 300) * 300),
      COUNT(*)::integer,
      ROUND(AVG(sm."cpuUsagePercent")::numeric, 2),
      ROUND(MAX(sm."cpuUsagePercent")::numeric, 2),
      ROUND(AVG(
        CASE WHEN sm."memoryTotalBytes" IS NOT NULL AND sm."memoryTotalBytes" > 0 AND sm."memoryUsedBytes" IS NOT NULL
          THEN LEAST(100, GREATEST(0, (sm."memoryUsedBytes"::numeric * 100.0) / sm."memoryTotalBytes"::numeric))
          ELSE NULL
        END
      ), 2),
      ROUND(MAX(
        CASE WHEN sm."memoryTotalBytes" IS NOT NULL AND sm."memoryTotalBytes" > 0 AND sm."memoryUsedBytes" IS NOT NULL
          THEN LEAST(100, GREATEST(0, (sm."memoryUsedBytes"::numeric * 100.0) / sm."memoryTotalBytes"::numeric))
          ELSE NULL
        END
      ), 2),
      ROUND(AVG(
        CASE WHEN sm."diskTotalBytes" IS NOT NULL AND sm."diskTotalBytes" > 0
          THEN LEAST(100, GREATEST(0, (sm."diskUsedBytes"::numeric * 100.0) / sm."diskTotalBytes"::numeric))
          ELSE NULL
        END
      ), 2),
      ROUND(MAX(
        CASE WHEN sm."diskTotalBytes" IS NOT NULL AND sm."diskTotalBytes" > 0
          THEN LEAST(100, GREATEST(0, (sm."diskUsedBytes"::numeric * 100.0) / sm."diskTotalBytes"::numeric))
          ELSE NULL
        END
      ), 2),
      COALESCE(SUM(sm."networkRxDeltaBytes"), 0)::bigint,
      COALESCE(SUM(sm."networkTxDeltaBytes"), 0)::bigint,
      MAX(sm."uptimeSeconds"),
      NOW(),
      NOW()
    FROM "server_metrics" sm
    WHERE sm."observedAt" >= ${since}
      AND sm."observedAt" <= ${until}
    GROUP BY sm."serverId", to_timestamp(floor(extract(epoch FROM sm."observedAt") / 300) * 300)
    ON CONFLICT ("serverId", "interval", "bucketStart") DO UPDATE SET
      "sampleCount" = EXCLUDED."sampleCount",
      "cpuAvgPercent" = EXCLUDED."cpuAvgPercent",
      "cpuMaxPercent" = EXCLUDED."cpuMaxPercent",
      "memoryAvgPercent" = EXCLUDED."memoryAvgPercent",
      "memoryMaxPercent" = EXCLUDED."memoryMaxPercent",
      "diskAvgPercent" = EXCLUDED."diskAvgPercent",
      "diskMaxPercent" = EXCLUDED."diskMaxPercent",
      "networkRxDeltaBytes" = EXCLUDED."networkRxDeltaBytes",
      "networkTxDeltaBytes" = EXCLUDED."networkTxDeltaBytes",
      "uptimeMaxSeconds" = EXCLUDED."uptimeMaxSeconds",
      "updatedAt" = NOW()
  `;

  return { upsertedBuckets: affected };
}

async function aggregateParentRollupInterval(params: {
  sourceInterval: AggregationInterval;
  targetInterval: AggregationInterval;
  truncUnit: 'hour' | 'day';
  since: Date;
  until: Date;
}) {
  const prisma = getPrismaClient();
  const alignedSince = truncateToBucketStart(params.since, params.targetInterval);

  if (params.truncUnit === 'hour') {
    const affected = await prisma.$executeRaw`
      INSERT INTO "server_metric_aggregates" (
        "id", "serverId", "interval", "bucketStart", "sampleCount",
        "cpuAvgPercent", "cpuMaxPercent", "memoryAvgPercent", "memoryMaxPercent",
        "diskAvgPercent", "diskMaxPercent", "networkRxDeltaBytes", "networkTxDeltaBytes",
        "uptimeMaxSeconds", "createdAt", "updatedAt"
      )
      SELECT
        gen_random_uuid(),
        a."serverId",
        'ONE_HOUR'::"AggregationInterval",
        date_trunc('hour', a."bucketStart"),
        SUM(a."sampleCount")::integer,
        ROUND((SUM(a."cpuAvgPercent" * a."sampleCount") / NULLIF(SUM(CASE WHEN a."cpuAvgPercent" IS NOT NULL THEN a."sampleCount" ELSE 0 END), 0))::numeric, 2),
        ROUND(MAX(a."cpuMaxPercent")::numeric, 2),
        ROUND((SUM(a."memoryAvgPercent" * a."sampleCount") / NULLIF(SUM(CASE WHEN a."memoryAvgPercent" IS NOT NULL THEN a."sampleCount" ELSE 0 END), 0))::numeric, 2),
        ROUND(MAX(a."memoryMaxPercent")::numeric, 2),
        ROUND((SUM(a."diskAvgPercent" * a."sampleCount") / NULLIF(SUM(CASE WHEN a."diskAvgPercent" IS NOT NULL THEN a."sampleCount" ELSE 0 END), 0))::numeric, 2),
        ROUND(MAX(a."diskMaxPercent")::numeric, 2),
        COALESCE(SUM(a."networkRxDeltaBytes"), 0)::bigint,
        COALESCE(SUM(a."networkTxDeltaBytes"), 0)::bigint,
        MAX(a."uptimeMaxSeconds"),
        NOW(),
        NOW()
      FROM "server_metric_aggregates" a
      WHERE a."interval" = 'FIVE_MINUTES'::"AggregationInterval"
        AND a."bucketStart" >= ${alignedSince}
        AND a."bucketStart" <= ${params.until}
      GROUP BY a."serverId", date_trunc('hour', a."bucketStart")
      ON CONFLICT ("serverId", "interval", "bucketStart") DO UPDATE SET
        "sampleCount" = EXCLUDED."sampleCount",
        "cpuAvgPercent" = EXCLUDED."cpuAvgPercent",
        "cpuMaxPercent" = EXCLUDED."cpuMaxPercent",
        "memoryAvgPercent" = EXCLUDED."memoryAvgPercent",
        "memoryMaxPercent" = EXCLUDED."memoryMaxPercent",
        "diskAvgPercent" = EXCLUDED."diskAvgPercent",
        "diskMaxPercent" = EXCLUDED."diskMaxPercent",
        "networkRxDeltaBytes" = EXCLUDED."networkRxDeltaBytes",
        "networkTxDeltaBytes" = EXCLUDED."networkTxDeltaBytes",
        "uptimeMaxSeconds" = EXCLUDED."uptimeMaxSeconds",
        "updatedAt" = NOW()
    `;
    return { upsertedBuckets: affected };
  }

  const affected = await prisma.$executeRaw`
    INSERT INTO "server_metric_aggregates" (
      "id", "serverId", "interval", "bucketStart", "sampleCount",
      "cpuAvgPercent", "cpuMaxPercent", "memoryAvgPercent", "memoryMaxPercent",
      "diskAvgPercent", "diskMaxPercent", "networkRxDeltaBytes", "networkTxDeltaBytes",
      "uptimeMaxSeconds", "createdAt", "updatedAt"
    )
    SELECT
      gen_random_uuid(),
      a."serverId",
      'ONE_DAY'::"AggregationInterval",
      date_trunc('day', a."bucketStart" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',
      SUM(a."sampleCount")::integer,
      ROUND((SUM(a."cpuAvgPercent" * a."sampleCount") / NULLIF(SUM(CASE WHEN a."cpuAvgPercent" IS NOT NULL THEN a."sampleCount" ELSE 0 END), 0))::numeric, 2),
      ROUND(MAX(a."cpuMaxPercent")::numeric, 2),
      ROUND((SUM(a."memoryAvgPercent" * a."sampleCount") / NULLIF(SUM(CASE WHEN a."memoryAvgPercent" IS NOT NULL THEN a."sampleCount" ELSE 0 END), 0))::numeric, 2),
      ROUND(MAX(a."memoryMaxPercent")::numeric, 2),
      ROUND((SUM(a."diskAvgPercent" * a."sampleCount") / NULLIF(SUM(CASE WHEN a."diskAvgPercent" IS NOT NULL THEN a."sampleCount" ELSE 0 END), 0))::numeric, 2),
      ROUND(MAX(a."diskMaxPercent")::numeric, 2),
      COALESCE(SUM(a."networkRxDeltaBytes"), 0)::bigint,
      COALESCE(SUM(a."networkTxDeltaBytes"), 0)::bigint,
      MAX(a."uptimeMaxSeconds"),
      NOW(),
      NOW()
    FROM "server_metric_aggregates" a
    WHERE a."interval" = 'ONE_HOUR'::"AggregationInterval"
      AND a."bucketStart" >= ${alignedSince}
      AND a."bucketStart" <= ${params.until}
    GROUP BY a."serverId", date_trunc('day', a."bucketStart" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    ON CONFLICT ("serverId", "interval", "bucketStart") DO UPDATE SET
      "sampleCount" = EXCLUDED."sampleCount",
      "cpuAvgPercent" = EXCLUDED."cpuAvgPercent",
      "cpuMaxPercent" = EXCLUDED."cpuMaxPercent",
      "memoryAvgPercent" = EXCLUDED."memoryAvgPercent",
      "memoryMaxPercent" = EXCLUDED."memoryMaxPercent",
      "diskAvgPercent" = EXCLUDED."diskAvgPercent",
      "diskMaxPercent" = EXCLUDED."diskMaxPercent",
      "networkRxDeltaBytes" = EXCLUDED."networkRxDeltaBytes",
      "networkTxDeltaBytes" = EXCLUDED."networkTxDeltaBytes",
      "uptimeMaxSeconds" = EXCLUDED."uptimeMaxSeconds",
      "updatedAt" = NOW()
  `;
  return { upsertedBuckets: affected };
}

export async function aggregateHourlyMetrics(params?: {
  since?: Date;
  until?: Date;
}) {
  const until = params?.until ?? new Date();
  const since = params?.since ?? new Date(until.getTime() - 48 * 60 * 60 * 1000);
  return aggregateParentRollupInterval({
    sourceInterval: AggregationInterval.FIVE_MINUTES,
    targetInterval: AggregationInterval.ONE_HOUR,
    truncUnit: 'hour',
    since,
    until,
  });
}

export async function aggregateDailyMetrics(params?: {
  since?: Date;
  until?: Date;
}) {
  const until = params?.until ?? new Date();
  const since = params?.since ?? new Date(until.getTime() - 7 * 24 * 60 * 60 * 1000);
  return aggregateParentRollupInterval({
    sourceInterval: AggregationInterval.ONE_HOUR,
    targetInterval: AggregationInterval.ONE_DAY,
    truncUnit: 'day',
    since,
    until,
  });
}

export async function syncSubscriptionBandwidthPeriods() {
  const prisma = getPrismaClient();
  const servers = await prisma.server.findMany({
    where: {
      status: ServerStatus.ACTIVE,
      monitoringConfig: { is: { isEnabled: true } },
    },
    select: {
      id: true,
      bandwidthLimitGB: true,
      monitoringConfig: { select: { bandwidthLimitBytes: true } },
      subscription: {
        select: {
          id: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
        },
      },
    },
    take: 500,
  });

  let synced = 0;
  for (const s of servers) {
    if (!s.subscription.currentPeriodStart || !s.subscription.currentPeriodEnd) {
      continue;
    }
    const allowanceBytes =
      s.monitoringConfig?.bandwidthLimitBytes ??
      computeAllowanceBytesFromGB(s.bandwidthLimitGB);

    await prisma.bandwidthUsage.upsert({
      where: {
        serverId_periodStart_periodEnd: {
          serverId: s.id,
          periodStart: s.subscription.currentPeriodStart,
          periodEnd: s.subscription.currentPeriodEnd,
        },
      },
      create: {
        serverId: s.id,
        subscriptionId: s.subscription.id,
        periodStart: s.subscription.currentPeriodStart,
        periodEnd: s.subscription.currentPeriodEnd,
        allowanceBytes,
      },
      update: {
        allowanceBytes,
      },
    });
    synced += 1;
  }

  return { synced };
}

/**
 * Deletes expired raw and aggregated monitoring samples in bounded batches.
 * Always executes rollups over expiring windows first so long-term trends and
 * alert/audit history are never lost.
 */
export async function cleanupExpiredMonitoringData(now = new Date()) {
  const prisma = getPrismaClient();
  const DAY_MS = 24 * 60 * 60 * 1000;

  const rawCutoff = new Date(now.getTime() - env.MONITORING_RAW_RETENTION_DAYS * DAY_MS);
  const fiveMinCutoff = new Date(
    now.getTime() - env.MONITORING_FIVE_MINUTE_RETENTION_DAYS * DAY_MS,
  );
  const hourlyCutoff = new Date(now.getTime() - env.MONITORING_HOURLY_RETENTION_DAYS * DAY_MS);
  const dailyCutoff = new Date(now.getTime() - env.MONITORING_DAILY_RETENTION_DAYS * DAY_MS);

  // Guarantee rollups exist for windows about to be pruned before raw deletion
  await aggregateFiveMinuteMetrics({
    since: new Date(rawCutoff.getTime() - 2 * DAY_MS),
    until: now,
  });
  await aggregateHourlyMetrics({
    since: new Date(fiveMinCutoff.getTime() - 7 * DAY_MS),
    until: now,
  });
  await aggregateDailyMetrics({
    since: new Date(hourlyCutoff.getTime() - 30 * DAY_MS),
    until: now,
  });

  const deletedRaw = await prisma.$executeRaw`
    DELETE FROM "server_metrics"
    WHERE "id" IN (
      SELECT "id" FROM "server_metrics"
      WHERE "observedAt" < ${rawCutoff}
      ORDER BY "observedAt" ASC
      LIMIT 2000
    )
  `;

  const deletedFiveMin = await prisma.$executeRaw`
    DELETE FROM "server_metric_aggregates"
    WHERE "id" IN (
      SELECT "id" FROM "server_metric_aggregates"
      WHERE "interval" = 'FIVE_MINUTES'::"AggregationInterval"
        AND "bucketStart" < ${fiveMinCutoff}
      ORDER BY "bucketStart" ASC
      LIMIT 2000
    )
  `;

  const deletedHourly = await prisma.$executeRaw`
    DELETE FROM "server_metric_aggregates"
    WHERE "id" IN (
      SELECT "id" FROM "server_metric_aggregates"
      WHERE "interval" = 'ONE_HOUR'::"AggregationInterval"
        AND "bucketStart" < ${hourlyCutoff}
      ORDER BY "bucketStart" ASC
      LIMIT 2000
    )
  `;

  const deletedDaily = await prisma.$executeRaw`
    DELETE FROM "server_metric_aggregates"
    WHERE "id" IN (
      SELECT "id" FROM "server_metric_aggregates"
      WHERE "interval" = 'ONE_DAY'::"AggregationInterval"
        AND "bucketStart" < ${dailyCutoff}
      ORDER BY "bucketStart" ASC
      LIMIT 2000
    )
  `;

  return {
    deletedRaw,
    deletedFiveMin,
    deletedHourly,
    deletedDaily,
  };
}

export async function runAllMonitoringBackgroundCycle(now = new Date()) {
  const leaseSeconds = env.MONITORING_JOB_LEASE_SECONDS;

  const sweep = await withJobLease('monitoring_connectivity_sweep', leaseSeconds, () =>
    runConnectivityAndAlertSweep(now),
  );
  const fiveMin = await withJobLease('monitoring_aggregate_5m', leaseSeconds, () =>
    aggregateFiveMinuteMetrics({ until: now }),
  );
  const hourly = await withJobLease('monitoring_aggregate_1h', leaseSeconds, () =>
    aggregateHourlyMetrics({ until: now }),
  );
  const daily = await withJobLease('monitoring_aggregate_1d', leaseSeconds, () =>
    aggregateDailyMetrics({ until: now }),
  );
  const bwSync = await withJobLease('monitoring_bandwidth_sync', leaseSeconds, () =>
    syncSubscriptionBandwidthPeriods(),
  );
  const cleanup = await withJobLease('monitoring_retention_cleanup', leaseSeconds, () =>
    cleanupExpiredMonitoringData(now),
  );

  return {
    sweep,
    fiveMin,
    hourly,
    daily,
    bwSync,
    cleanup,
  };
}

export function startMonitoringBackgroundScheduler(): void {
  if (
    !env.MONITORING_ENABLED ||
    !env.MONITORING_BACKGROUND_JOBS_ENABLED ||
    env.NODE_ENV === 'test' ||
    schedulerTimer
  ) {
    return;
  }

  const intervalMs = env.MONITORING_JOB_TICK_SECONDS * 1000;
  schedulerTimer = setInterval(() => {
    if (schedulerRunning) {
      return;
    }
    schedulerRunning = true;
    void runAllMonitoringBackgroundCycle()
      .catch((error: unknown) => {
        console.error(
          'Monitoring background scheduler error:',
          error instanceof Error ? error.message : 'Unknown error',
        );
      })
      .finally(() => {
        schedulerRunning = false;
      });
  }, intervalMs);

  // Do not hold Node event loop hostage if shutdown is requested.
  schedulerTimer.unref();
}

export function stopMonitoringBackgroundScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
