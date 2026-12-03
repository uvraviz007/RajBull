import {
  MonitoringAlertSeverity,
  MonitoringAlertStatus,
  MonitoringAlertType,
  MonitoringHealthState,
  Prisma,
  ServerStatus,
} from '@prisma/client';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../lib/prisma.js';
import { AppError } from '../../utils/AppError.js';
import { recordAuditEvent } from '../audit.service.js';
import {
  computeBandwidthUsagePercent,
  mapHealthStateToLegacyStatus,
} from './monitoringCalculations.js';

type PrismaTx = Prisma.TransactionClient;

const HYSTERESIS_DROP_PERCENT = 5;

export interface SampleAlertEvaluationInput {
  serverId: string;
  hostname: string;
  observedAt: Date;
  cpuUsagePercent: number | null;
  memoryUsagePercent: number | null;
  diskUsagePercent: number | null;
  bandwidthTotalBytes: bigint | null;
  bandwidthAllowanceBytes: bigint | null;
  consecutiveCpuBreaches: number;
  consecutiveMemoryBreaches: number;
  consecutiveDiskBreaches: number;
}

export interface EvaluatedAlertChange {
  id: string;
  alertType: MonitoringAlertType;
  severity: MonitoringAlertSeverity;
  status: MonitoringAlertStatus;
  action: 'CREATED' | 'UPDATED' | 'ESCALATED' | 'RESOLVED' | 'UNCHANGED';
}

async function upsertUnresolvedAlert(
  tx: PrismaTx,
  params: {
    serverId: string;
    alertType: MonitoringAlertType;
    severity: MonitoringAlertSeverity;
    title: string;
    message: string;
    metricValue: number | null;
    thresholdValue: number | null;
    unit: string | null;
    observedAt: Date;
    metadata?: Record<string, unknown>;
  },
): Promise<EvaluatedAlertChange> {
  const existing = await tx.serverMonitoringAlert.findFirst({
    where: {
      serverId: params.serverId,
      alertType: params.alertType,
      status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
    },
  });

  if (!existing) {
    const created = await tx.serverMonitoringAlert.create({
      data: {
        serverId: params.serverId,
        alertType: params.alertType,
        severity: params.severity,
        status: MonitoringAlertStatus.OPEN,
        title: params.title,
        message: params.message,
        metricValue: params.metricValue !== null ? new Prisma.Decimal(params.metricValue.toFixed(2)) : null,
        thresholdValue:
          params.thresholdValue !== null ? new Prisma.Decimal(params.thresholdValue.toFixed(2)) : null,
        unit: params.unit,
        triggeredAt: params.observedAt,
        lastObservedAt: params.observedAt,
        metadata: params.metadata as Prisma.InputJsonValue | undefined,
      },
    });
    return {
      id: created.id,
      alertType: created.alertType,
      severity: created.severity,
      status: created.status,
      action: 'CREATED',
    };
  }

  const escalated =
    existing.severity !== MonitoringAlertSeverity.CRITICAL &&
    params.severity === MonitoringAlertSeverity.CRITICAL;

  // If escalated from WARNING -> CRITICAL after previous acknowledgement, reopen to OPEN so owner is notified.
  const nextStatus = escalated ? MonitoringAlertStatus.OPEN : existing.status;

  const updated = await tx.serverMonitoringAlert.update({
    where: { id: existing.id },
    data: {
      severity: params.severity,
      status: nextStatus,
      title: params.title,
      message: params.message,
      metricValue: params.metricValue !== null ? new Prisma.Decimal(params.metricValue.toFixed(2)) : null,
      thresholdValue:
        params.thresholdValue !== null ? new Prisma.Decimal(params.thresholdValue.toFixed(2)) : null,
      lastObservedAt: params.observedAt,
      ...(escalated
        ? {
            acknowledgedAt: null,
            acknowledgedByUserId: null,
            acknowledgementNote: null,
          }
        : {}),
      metadata: params.metadata as Prisma.InputJsonValue | undefined,
    },
  });

  return {
    id: updated.id,
    alertType: updated.alertType,
    severity: updated.severity,
    status: updated.status,
    action: escalated ? 'ESCALATED' : 'UPDATED',
  };
}

async function resolveAlertIfOpen(
  tx: PrismaTx,
  params: {
    serverId: string;
    alertType: MonitoringAlertType;
    resolvedAt: Date;
    reason: string;
  },
): Promise<EvaluatedAlertChange | null> {
  const existing = await tx.serverMonitoringAlert.findFirst({
    where: {
      serverId: params.serverId,
      alertType: params.alertType,
      status: { in: [MonitoringAlertStatus.OPEN, MonitoringAlertStatus.ACKNOWLEDGED] },
    },
  });

  if (!existing) {
    return null;
  }

  const updated = await tx.serverMonitoringAlert.update({
    where: { id: existing.id },
    data: {
      status: MonitoringAlertStatus.RESOLVED,
      resolvedAt: params.resolvedAt,
      resolutionReason: params.reason,
      lastObservedAt: params.resolvedAt,
    },
  });

  return {
    id: updated.id,
    alertType: updated.alertType,
    severity: updated.severity,
    status: updated.status,
    action: 'RESOLVED',
  };
}

async function evaluatePercentMetricRule(
  tx: PrismaTx,
  params: {
    serverId: string;
    hostname: string;
    observedAt: Date;
    alertType: 'HIGH_CPU' | 'HIGH_MEMORY' | 'HIGH_DISK';
    label: string;
    value: number | null;
    warningThreshold: number;
    criticalThreshold: number;
    consecutiveBreaches: number;
    requiredConsecutive: number;
  },
): Promise<{ nextConsecutive: number; change: EvaluatedAlertChange | null }> {
  if (params.value === null) {
    // Missing telemetry is NEVER treated as recovery.
    return { nextConsecutive: params.consecutiveBreaches, change: null };
  }

  const recoveryCutoff = Math.max(0, params.warningThreshold - HYSTERESIS_DROP_PERCENT);

  if (params.value >= params.warningThreshold) {
    const nextConsecutive = params.consecutiveBreaches + 1;
    if (nextConsecutive < params.requiredConsecutive) {
      return { nextConsecutive, change: null };
    }

    const severity =
      params.value >= params.criticalThreshold
        ? MonitoringAlertSeverity.CRITICAL
        : MonitoringAlertSeverity.WARNING;
    const thresholdUsed =
      severity === MonitoringAlertSeverity.CRITICAL
        ? params.criticalThreshold
        : params.warningThreshold;

    const change = await upsertUnresolvedAlert(tx, {
      serverId: params.serverId,
      alertType: params.alertType,
      severity,
      title: `${severity === MonitoringAlertSeverity.CRITICAL ? 'Critical' : 'High'} ${params.label} usage on ${params.hostname}`,
      message: `${params.label} utilization reached ${params.value.toFixed(2)}% (threshold: ${thresholdUsed}%).`,
      metricValue: params.value,
      thresholdValue: thresholdUsed,
      unit: '%',
      observedAt: params.observedAt,
      metadata: {
        consecutiveBreaches: nextConsecutive,
        warningThreshold: params.warningThreshold,
        criticalThreshold: params.criticalThreshold,
      },
    });

    return { nextConsecutive, change };
  }

  if (params.value < recoveryCutoff) {
    const resolved = await resolveAlertIfOpen(tx, {
      serverId: params.serverId,
      alertType: params.alertType,
      resolvedAt: params.observedAt,
      reason: `${params.label} utilization recovered to ${params.value.toFixed(2)}% (below ${recoveryCutoff}% hysteresis threshold)`,
    });
    return { nextConsecutive: 0, change: resolved };
  }

  // Within hysteresis band: keep existing alert open without advancing breach streak.
  return { nextConsecutive: params.consecutiveBreaches, change: null };
}

export async function evaluateSampleAlerts(
  tx: PrismaTx,
  input: SampleAlertEvaluationInput,
): Promise<{
  consecutiveCpuBreaches: number;
  consecutiveMemoryBreaches: number;
  consecutiveDiskBreaches: number;
  changes: EvaluatedAlertChange[];
}> {
  const requiredConsecutive = env.MONITORING_ALERT_CONSECUTIVE_SAMPLES;
  const changes: EvaluatedAlertChange[] = [];

  // Telemetry arrived: any open connectivity alerts resolve cleanly.
  const staleResolved = await resolveAlertIfOpen(tx, {
    serverId: input.serverId,
    alertType: MonitoringAlertType.STALE_TELEMETRY,
    resolvedAt: input.observedAt,
    reason: 'Fresh telemetry sample received from VPS agent',
  });
  if (staleResolved) changes.push(staleResolved);

  const unreachableResolved = await resolveAlertIfOpen(tx, {
    serverId: input.serverId,
    alertType: MonitoringAlertType.UNREACHABLE,
    resolvedAt: input.observedAt,
    reason: 'Fresh telemetry sample received from VPS agent',
  });
  if (unreachableResolved) changes.push(unreachableResolved);

  const cpuEval = await evaluatePercentMetricRule(tx, {
    serverId: input.serverId,
    hostname: input.hostname,
    observedAt: input.observedAt,
    alertType: MonitoringAlertType.HIGH_CPU,
    label: 'CPU',
    value: input.cpuUsagePercent,
    warningThreshold: env.MONITORING_ALERT_CPU_WARNING_PERCENT,
    criticalThreshold: env.MONITORING_ALERT_CPU_CRITICAL_PERCENT,
    consecutiveBreaches: input.consecutiveCpuBreaches,
    requiredConsecutive,
  });
  if (cpuEval.change) changes.push(cpuEval.change);

  const memEval = await evaluatePercentMetricRule(tx, {
    serverId: input.serverId,
    hostname: input.hostname,
    observedAt: input.observedAt,
    alertType: MonitoringAlertType.HIGH_MEMORY,
    label: 'Memory',
    value: input.memoryUsagePercent,
    warningThreshold: env.MONITORING_ALERT_MEMORY_WARNING_PERCENT,
    criticalThreshold: env.MONITORING_ALERT_MEMORY_CRITICAL_PERCENT,
    consecutiveBreaches: input.consecutiveMemoryBreaches,
    requiredConsecutive,
  });
  if (memEval.change) changes.push(memEval.change);

  const diskEval = await evaluatePercentMetricRule(tx, {
    serverId: input.serverId,
    hostname: input.hostname,
    observedAt: input.observedAt,
    alertType: MonitoringAlertType.HIGH_DISK,
    label: 'Disk',
    value: input.diskUsagePercent,
    warningThreshold: env.MONITORING_ALERT_DISK_WARNING_PERCENT,
    criticalThreshold: env.MONITORING_ALERT_DISK_CRITICAL_PERCENT,
    consecutiveBreaches: input.consecutiveDiskBreaches,
    requiredConsecutive,
  });
  if (diskEval.change) changes.push(diskEval.change);

  // Bandwidth threshold evaluation (monthly billing period cumulative usage)
  if (input.bandwidthTotalBytes !== null && input.bandwidthAllowanceBytes !== null) {
    const bwPct = computeBandwidthUsagePercent(
      input.bandwidthTotalBytes,
      input.bandwidthAllowanceBytes,
    );
    if (bwPct !== null) {
      const warnPct = env.MONITORING_ALERT_BANDWIDTH_WARNING_PERCENT;
      const critPct = env.MONITORING_ALERT_BANDWIDTH_CRITICAL_PERCENT;

      if (bwPct >= critPct) {
        const exceededChange = await upsertUnresolvedAlert(tx, {
          serverId: input.serverId,
          alertType: MonitoringAlertType.BANDWIDTH_EXCEEDED,
          severity: MonitoringAlertSeverity.CRITICAL,
          title: `Bandwidth allowance exceeded on ${input.hostname}`,
          message: `Billing-period bandwidth usage reached ${bwPct.toFixed(2)}% of monthly allowance.`,
          metricValue: bwPct,
          thresholdValue: critPct,
          unit: '%',
          observedAt: input.observedAt,
          metadata: {
            totalBytes: input.bandwidthTotalBytes.toString(),
            allowanceBytes: input.bandwidthAllowanceBytes.toString(),
          },
        });
        changes.push(exceededChange);

        const resolvedWarning = await resolveAlertIfOpen(tx, {
          serverId: input.serverId,
          alertType: MonitoringAlertType.BANDWIDTH_WARNING,
          resolvedAt: input.observedAt,
          reason: 'Superseded by BANDWIDTH_EXCEEDED alert',
        });
        if (resolvedWarning) changes.push(resolvedWarning);
      } else if (bwPct >= warnPct) {
        const warningChange = await upsertUnresolvedAlert(tx, {
          serverId: input.serverId,
          alertType: MonitoringAlertType.BANDWIDTH_WARNING,
          severity: MonitoringAlertSeverity.WARNING,
          title: `Bandwidth usage approaching limit on ${input.hostname}`,
          message: `Billing-period bandwidth usage reached ${bwPct.toFixed(2)}% (warning threshold: ${warnPct}%).`,
          metricValue: bwPct,
          thresholdValue: warnPct,
          unit: '%',
          observedAt: input.observedAt,
          metadata: {
            totalBytes: input.bandwidthTotalBytes.toString(),
            allowanceBytes: input.bandwidthAllowanceBytes.toString(),
          },
        });
        changes.push(warningChange);
      } else if (bwPct < Math.max(0, warnPct - HYSTERESIS_DROP_PERCENT)) {
        const resWarn = await resolveAlertIfOpen(tx, {
          serverId: input.serverId,
          alertType: MonitoringAlertType.BANDWIDTH_WARNING,
          resolvedAt: input.observedAt,
          reason: 'Bandwidth usage within normal allowance (new period or updated limit)',
        });
        if (resWarn) changes.push(resWarn);

        const resCrit = await resolveAlertIfOpen(tx, {
          serverId: input.serverId,
          alertType: MonitoringAlertType.BANDWIDTH_EXCEEDED,
          resolvedAt: input.observedAt,
          reason: 'Bandwidth usage within normal allowance (new period or updated limit)',
        });
        if (resCrit) changes.push(resCrit);
      }
    }
  }

  return {
    consecutiveCpuBreaches: cpuEval.nextConsecutive,
    consecutiveMemoryBreaches: memEval.nextConsecutive,
    consecutiveDiskBreaches: diskEval.nextConsecutive,
    changes,
  };
}

export async function evaluateServerConnectivityState(
  tx: PrismaTx,
  params: {
    serverId: string;
    hostname: string;
    serverStatus: ServerStatus;
    isEnabled: boolean;
    currentState: MonitoringHealthState;
    latestObservedAt: Date | null;
    staleThresholdSeconds: number;
    unreachableThresholdSeconds: number;
    now: Date;
  },
): Promise<{
  previousState: MonitoringHealthState;
  nextState: MonitoringHealthState;
  changed: boolean;
}> {
  if (params.serverStatus !== ServerStatus.ACTIVE || !params.isEnabled) {
    return {
      previousState: params.currentState,
      nextState: params.currentState,
      changed: false,
    };
  }

  if (!params.latestObservedAt) {
    return {
      previousState: params.currentState,
      nextState: MonitoringHealthState.WAITING_FOR_FIRST_REPORT,
      changed: params.currentState !== MonitoringHealthState.WAITING_FOR_FIRST_REPORT,
    };
  }

  const ageSeconds = Math.max(
    0,
    Math.floor((params.now.getTime() - params.latestObservedAt.getTime()) / 1000),
  );

  let nextState: MonitoringHealthState;
  if (ageSeconds >= params.unreachableThresholdSeconds) {
    nextState = MonitoringHealthState.UNREACHABLE;
    await upsertUnresolvedAlert(tx, {
      serverId: params.serverId,
      alertType: MonitoringAlertType.UNREACHABLE,
      severity: MonitoringAlertSeverity.CRITICAL,
      title: `VPS unreachable: ${params.hostname}`,
      message: `No telemetry received from ${params.hostname} for ${ageSeconds}s (threshold: ${params.unreachableThresholdSeconds}s).`,
      metricValue: ageSeconds,
      thresholdValue: params.unreachableThresholdSeconds,
      unit: 'seconds',
      observedAt: params.now,
      metadata: {
        latestObservedAt: params.latestObservedAt.toISOString(),
        ageSeconds,
      },
    });
    await resolveAlertIfOpen(tx, {
      serverId: params.serverId,
      alertType: MonitoringAlertType.STALE_TELEMETRY,
      resolvedAt: params.now,
      reason: 'Superseded by UNREACHABLE alert',
    });
  } else if (ageSeconds >= params.staleThresholdSeconds) {
    nextState = MonitoringHealthState.STALE;
    await upsertUnresolvedAlert(tx, {
      serverId: params.serverId,
      alertType: MonitoringAlertType.STALE_TELEMETRY,
      severity: MonitoringAlertSeverity.WARNING,
      title: `Telemetry delayed for ${params.hostname}`,
      message: `Last telemetry report was ${ageSeconds}s ago (stale threshold: ${params.staleThresholdSeconds}s).`,
      metricValue: ageSeconds,
      thresholdValue: params.staleThresholdSeconds,
      unit: 'seconds',
      observedAt: params.now,
      metadata: {
        latestObservedAt: params.latestObservedAt.toISOString(),
        ageSeconds,
      },
    });
  } else {
    nextState = MonitoringHealthState.HEALTHY;
  }

  await tx.monitoringConfiguration.update({
    where: { serverId: params.serverId },
    data: {
      monitoringState: nextState,
      lastEvaluatedAt: params.now,
    },
  });

  await tx.server.update({
    where: { id: params.serverId },
    data: {
      monitoringStatus: mapHealthStateToLegacyStatus(nextState),
    },
  });

  return {
    previousState: params.currentState,
    nextState,
    changed: params.currentState !== nextState,
  };
}

export async function acknowledgeMonitoringAlert(params: {
  alertId: string;
  actorUserId: string;
  note?: string;
  requestId?: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const alert = await tx.serverMonitoringAlert.findUnique({
      where: { id: params.alertId },
      include: {
        server: {
          select: {
            id: true,
            hostname: true,
          },
        },
      },
    });

    if (!alert) {
      throw new AppError('Monitoring alert not found', 404, 'MONITORING_ALERT_NOT_FOUND');
    }

    if (alert.status === MonitoringAlertStatus.RESOLVED) {
      throw new AppError(
        'Cannot acknowledge an alert that is already resolved',
        409,
        'MONITORING_ALERT_ALREADY_RESOLVED',
      );
    }

    const now = new Date();
    const updated = await tx.serverMonitoringAlert.update({
      where: { id: alert.id },
      data: {
        status: MonitoringAlertStatus.ACKNOWLEDGED,
        acknowledgedAt: alert.acknowledgedAt ?? now,
        acknowledgedByUserId: params.actorUserId,
        acknowledgementNote: params.note ?? alert.acknowledgementNote,
      },
    });

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'ADMIN_MONITORING_ALERT_ACKNOWLEDGED',
      resourceType: 'ServerMonitoringAlert',
      resourceId: alert.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      metadata: {
        serverId: alert.serverId,
        hostname: alert.server.hostname,
        alertType: alert.alertType,
        severity: alert.severity,
        note: params.note ?? null,
      },
      tx,
    });

    return {
      id: updated.id,
      serverId: updated.serverId,
      hostname: alert.server.hostname,
      alertType: updated.alertType,
      severity: updated.severity,
      status: updated.status,
      title: updated.title,
      message: updated.message,
      metricValue: updated.metricValue ? Number(updated.metricValue) : null,
      thresholdValue: updated.thresholdValue ? Number(updated.thresholdValue) : null,
      unit: updated.unit,
      triggeredAt: updated.triggeredAt.toISOString(),
      lastObservedAt: updated.lastObservedAt.toISOString(),
      acknowledgedAt: updated.acknowledgedAt?.toISOString() ?? null,
      acknowledgedByUserId: updated.acknowledgedByUserId,
      acknowledgementNote: updated.acknowledgementNote,
      resolvedAt: updated.resolvedAt?.toISOString() ?? null,
    };
  });
}
