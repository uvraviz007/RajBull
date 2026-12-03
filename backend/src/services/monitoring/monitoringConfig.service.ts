import {
  MonitoringHealthState,
  MonitoringSource,
  MonitoringStatus,
  ServerStatus,
} from '@prisma/client';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../lib/prisma.js';
import { generateMonitoringTokenPair } from '../../middleware/monitoringAuth.middleware.js';
import { recordAuditEvent } from '../audit.service.js';
import { AppError } from '../../utils/AppError.js';
import {
  computeAllowanceBytesFromGB,
  mapHealthStateToLegacyStatus,
  serializeBigInt,
} from './monitoringCalculations.js';

export interface EnableMonitoringInput {
  serverId: string;
  actorUserId: string;
  source?: MonitoringSource;
  reportingIntervalSeconds?: number;
  staleThresholdSeconds?: number;
  unreachableThresholdSeconds?: number;
  bandwidthLimitGB?: number | null;
  expiresInDays?: number | null;
  requestId?: string;
  ipAddress?: string | null;
}

export interface MonitoringConfigDto {
  serverId: string;
  isEnabled: boolean;
  source: MonitoringSource;
  monitoringState: MonitoringHealthState;
  legacyMonitoringStatus: MonitoringStatus;
  reportingIntervalSeconds: number;
  staleThresholdSeconds: number;
  unreachableThresholdSeconds: number;
  bandwidthLimitBytes: string | null;
  latestObservedAt: string | null;
  latestBootId: string | null;
  lastErrorMessage: string | null;
  enabledAt: string | null;
  disabledAt: string | null;
  activeCredential: {
    id: string;
    credentialIdentifier: string;
    isActive: boolean;
    lastUsedAt: string | null;
    expiresAt: string | null;
    createdAt: string;
  } | null;
}

export function serializeMonitoringConfigDto(params: {
  serverId: string;
  legacyMonitoringStatus: MonitoringStatus;
  config: {
    isEnabled: boolean;
    source: MonitoringSource;
    monitoringState: MonitoringHealthState;
    reportingIntervalSeconds: number;
    staleThresholdSeconds: number;
    unreachableThresholdSeconds: number;
    bandwidthLimitBytes: bigint | null;
    latestObservedAt: Date | null;
    latestBootId: string | null;
    lastErrorMessage: string | null;
    enabledAt: Date | null;
    disabledAt: Date | null;
  } | null;
  activeCredential: {
    id: string;
    credentialIdentifier: string;
    isActive: boolean;
    lastUsedAt: Date | null;
    expiresAt: Date | null;
    createdAt: Date;
  } | null;
}): MonitoringConfigDto {
  const { config, activeCredential } = params;

  if (!config) {
    return {
      serverId: params.serverId,
      isEnabled: false,
      source: MonitoringSource.LIGHTWEIGHT_AGENT,
      monitoringState: MonitoringHealthState.NOT_CONFIGURED,
      legacyMonitoringStatus: params.legacyMonitoringStatus,
      reportingIntervalSeconds: env.MONITORING_DEFAULT_REPORT_INTERVAL_SECONDS,
      staleThresholdSeconds: env.MONITORING_STALE_AFTER_SECONDS,
      unreachableThresholdSeconds: env.MONITORING_UNREACHABLE_AFTER_SECONDS,
      bandwidthLimitBytes: null,
      latestObservedAt: null,
      latestBootId: null,
      lastErrorMessage: null,
      enabledAt: null,
      disabledAt: null,
      activeCredential: null,
    };
  }

  return {
    serverId: params.serverId,
    isEnabled: config.isEnabled,
    source: config.source,
    monitoringState: config.monitoringState,
    legacyMonitoringStatus: params.legacyMonitoringStatus,
    reportingIntervalSeconds: config.reportingIntervalSeconds,
    staleThresholdSeconds: config.staleThresholdSeconds,
    unreachableThresholdSeconds: config.unreachableThresholdSeconds,
    bandwidthLimitBytes: serializeBigInt(config.bandwidthLimitBytes),
    latestObservedAt: config.latestObservedAt?.toISOString() ?? null,
    latestBootId: config.latestBootId ?? null,
    lastErrorMessage: config.lastErrorMessage ?? null,
    enabledAt: config.enabledAt?.toISOString() ?? null,
    disabledAt: config.disabledAt?.toISOString() ?? null,
    activeCredential: activeCredential
      ? {
          id: activeCredential.id,
          credentialIdentifier: activeCredential.credentialIdentifier,
          isActive: activeCredential.isActive,
          lastUsedAt: activeCredential.lastUsedAt?.toISOString() ?? null,
          expiresAt: activeCredential.expiresAt?.toISOString() ?? null,
          createdAt: activeCredential.createdAt.toISOString(),
        }
      : null,
  };
}

export async function enableServerMonitoring(input: EnableMonitoringInput) {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "servers" WHERE "id" = ${input.serverId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
    }

    const server = await tx.server.findUniqueOrThrow({
      where: { id: input.serverId },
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
      throw new AppError(
        'Monitoring cannot be enabled for a terminated server',
        409,
        'SERVER_TERMINATED_MONITORING_FORBIDDEN',
      );
    }

    if (server.status !== ServerStatus.ACTIVE) {
      throw new AppError(
        `Monitoring can only be enabled for ACTIVE servers (current status: ${server.status})`,
        409,
        'SERVER_NOT_ACTIVE_FOR_MONITORING',
      );
    }

    const now = new Date();
    const reportingIntervalSeconds =
      input.reportingIntervalSeconds ??
      server.monitoringConfig?.reportingIntervalSeconds ??
      env.MONITORING_DEFAULT_REPORT_INTERVAL_SECONDS;
    const staleThresholdSeconds =
      input.staleThresholdSeconds ??
      server.monitoringConfig?.staleThresholdSeconds ??
      env.MONITORING_STALE_AFTER_SECONDS;
    const unreachableThresholdSeconds =
      input.unreachableThresholdSeconds ??
      server.monitoringConfig?.unreachableThresholdSeconds ??
      env.MONITORING_UNREACHABLE_AFTER_SECONDS;

    if (staleThresholdSeconds < reportingIntervalSeconds || unreachableThresholdSeconds < staleThresholdSeconds) {
      throw new AppError(
        'Monitoring thresholds must satisfy reportingInterval <= staleThreshold <= unreachableThreshold',
        400,
        'INVALID_MONITORING_THRESHOLDS',
      );
    }

    const bandwidthLimitBytes =
      input.bandwidthLimitGB !== undefined
        ? computeAllowanceBytesFromGB(input.bandwidthLimitGB)
        : (server.monitoringConfig?.bandwidthLimitBytes ??
          computeAllowanceBytesFromGB(server.bandwidthLimitGB));

    await tx.monitoringCredential.updateMany({
      where: {
        serverId: server.id,
        isActive: true,
      },
      data: {
        isActive: false,
        revokedAt: now,
        revokedReason: 'monitoring_re_enabled',
      },
    });

    const tokenPair = generateMonitoringTokenPair();
    const expiresAt =
      input.expiresInDays !== undefined && input.expiresInDays !== null
        ? new Date(now.getTime() + input.expiresInDays * 24 * 60 * 60 * 1000)
        : null;

    const credential = await tx.monitoringCredential.create({
      data: {
        serverId: server.id,
        credentialIdentifier: tokenPair.credentialIdentifier,
        secretHash: tokenPair.secretHash,
        hashAlgorithm: 'hmac-sha256-v1',
        isActive: true,
        expiresAt,
      },
    });

    const nextState = MonitoringHealthState.WAITING_FOR_FIRST_REPORT;
    const nextLegacyStatus = mapHealthStateToLegacyStatus(nextState);

    const config = await tx.monitoringConfiguration.upsert({
      where: { serverId: server.id },
      create: {
        serverId: server.id,
        isEnabled: true,
        source: input.source ?? MonitoringSource.LIGHTWEIGHT_AGENT,
        monitoringState: nextState,
        reportingIntervalSeconds,
        staleThresholdSeconds,
        unreachableThresholdSeconds,
        bandwidthLimitBytes,
        enabledAt: now,
        disabledAt: null,
        lastErrorMessage: null,
      },
      update: {
        isEnabled: true,
        source: input.source ?? server.monitoringConfig?.source ?? MonitoringSource.LIGHTWEIGHT_AGENT,
        monitoringState: nextState,
        reportingIntervalSeconds,
        staleThresholdSeconds,
        unreachableThresholdSeconds,
        bandwidthLimitBytes,
        enabledAt: now,
        disabledAt: null,
        lastErrorMessage: null,
        consecutiveCpuBreaches: 0,
        consecutiveMemoryBreaches: 0,
        consecutiveDiskBreaches: 0,
      },
    });

    await tx.server.update({
      where: { id: server.id },
      data: { monitoringStatus: nextLegacyStatus },
    });

    if (server.subscription.currentPeriodStart && server.subscription.currentPeriodEnd) {
      await tx.bandwidthUsage.upsert({
        where: {
          serverId_periodStart_periodEnd: {
            serverId: server.id,
            periodStart: server.subscription.currentPeriodStart,
            periodEnd: server.subscription.currentPeriodEnd,
          },
        },
        create: {
          serverId: server.id,
          subscriptionId: server.subscription.id,
          periodStart: server.subscription.currentPeriodStart,
          periodEnd: server.subscription.currentPeriodEnd,
          allowanceBytes: bandwidthLimitBytes,
        },
        update: {
          allowanceBytes: bandwidthLimitBytes,
        },
      });
    }

    await recordAuditEvent({
      actorUserId: input.actorUserId,
      action: 'ADMIN_MONITORING_ENABLED',
      resourceType: 'Server',
      resourceId: server.id,
      requestId: input.requestId,
      ipAddress: input.ipAddress,
      metadata: {
        hostname: server.hostname,
        source: config.source,
        reportingIntervalSeconds: config.reportingIntervalSeconds,
        staleThresholdSeconds: config.staleThresholdSeconds,
        unreachableThresholdSeconds: config.unreachableThresholdSeconds,
        credentialIdentifier: credential.credentialIdentifier,
      },
      tx,
    });

    return {
      config: serializeMonitoringConfigDto({
        serverId: server.id,
        legacyMonitoringStatus: nextLegacyStatus,
        config,
        activeCredential: credential,
      }),
      monitoringToken: tokenPair.plaintextToken,
      credentialIdentifier: credential.credentialIdentifier,
      expiresAt: credential.expiresAt?.toISOString() ?? null,
      warning: 'Store this monitoring token securely. It is shown only once.',
    };
  });
}

export async function getAdminServerMonitoringConfig(serverId: string): Promise<MonitoringConfigDto> {
  const prisma = getPrismaClient();
  const server = await prisma.server.findUnique({
    where: { id: serverId },
    select: {
      id: true,
      monitoringStatus: true,
      monitoringConfig: true,
      monitoringCredentials: {
        where: { isActive: true, revokedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: {
          id: true,
          credentialIdentifier: true,
          isActive: true,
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

  return serializeMonitoringConfigDto({
    serverId: server.id,
    legacyMonitoringStatus: server.monitoringStatus,
    config: server.monitoringConfig,
    activeCredential: server.monitoringCredentials[0] ?? null,
  });
}

export async function rotateServerMonitoringToken(params: {
  serverId: string;
  actorUserId: string;
  reason?: string;
  expiresInDays?: number | null;
  requestId?: string;
  ipAddress?: string | null;
}) {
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
      include: { monitoringConfig: true },
    });

    if (server.status === ServerStatus.TERMINATED) {
      throw new AppError('Cannot rotate monitoring token on a terminated server', 409, 'SERVER_TERMINATED');
    }
    if (server.status !== ServerStatus.ACTIVE) {
      throw new AppError(
        `Monitoring token rotation requires an ACTIVE server (current status: ${server.status})`,
        409,
        'SERVER_NOT_ACTIVE_FOR_MONITORING',
      );
    }

    if (!server.monitoringConfig || !server.monitoringConfig.isEnabled) {
      throw new AppError(
        'Monitoring must be enabled before rotating its ingestion token',
        409,
        'MONITORING_NOT_ENABLED',
      );
    }

    const now = new Date();
    const revoked = await tx.monitoringCredential.updateMany({
      where: {
        serverId: server.id,
        isActive: true,
      },
      data: {
        isActive: false,
        revokedAt: now,
        revokedReason: params.reason ?? 'owner_rotated',
      },
    });

    const tokenPair = generateMonitoringTokenPair();
    const expiresAt =
      params.expiresInDays !== undefined && params.expiresInDays !== null
        ? new Date(now.getTime() + params.expiresInDays * 24 * 60 * 60 * 1000)
        : null;

    const credential = await tx.monitoringCredential.create({
      data: {
        serverId: server.id,
        credentialIdentifier: tokenPair.credentialIdentifier,
        secretHash: tokenPair.secretHash,
        hashAlgorithm: 'hmac-sha256-v1',
        isActive: true,
        expiresAt,
      },
    });

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'ADMIN_MONITORING_TOKEN_ROTATED',
      resourceType: 'Server',
      resourceId: server.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      metadata: {
        hostname: server.hostname,
        revokedPreviousCount: revoked.count,
        newCredentialIdentifier: credential.credentialIdentifier,
        reason: params.reason ?? 'owner_rotated',
      },
      tx,
    });

    return {
      serverId: server.id,
      credentialIdentifier: credential.credentialIdentifier,
      monitoringToken: tokenPair.plaintextToken,
      expiresAt: credential.expiresAt?.toISOString() ?? null,
      revokedPreviousCount: revoked.count,
      warning: 'Store this monitoring token securely. Previous credentials have been revoked immediately.',
    };
  });
}

export async function disableServerMonitoring(params: {
  serverId: string;
  actorUserId: string;
  reason?: string;
  requestId?: string;
  ipAddress?: string | null;
}) {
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
      include: { monitoringConfig: true },
    });

    if (!server.monitoringConfig) {
      throw new AppError('Monitoring is not configured for this server', 409, 'MONITORING_NOT_CONFIGURED');
    }

    const now = new Date();

    const revoked = await tx.monitoringCredential.updateMany({
      where: { serverId: server.id, isActive: true },
      data: {
        isActive: false,
        revokedAt: now,
        revokedReason: params.reason ?? 'owner_disabled',
      },
    });

    const config = await tx.monitoringConfiguration.update({
      where: { serverId: server.id },
      data: {
        isEnabled: false,
        monitoringState: MonitoringHealthState.DISABLED,
        disabledAt: now,
        consecutiveCpuBreaches: 0,
        consecutiveMemoryBreaches: 0,
        consecutiveDiskBreaches: 0,
      },
    });

    await tx.server.update({
      where: { id: server.id },
      data: { monitoringStatus: MonitoringStatus.UNAVAILABLE },
    });

    await tx.serverMonitoringAlert.updateMany({
      where: {
        serverId: server.id,
        status: { in: ['OPEN', 'ACKNOWLEDGED'] },
        alertType: { in: ['STALE_TELEMETRY', 'UNREACHABLE'] },
      },
      data: {
        status: 'RESOLVED',
        resolvedAt: now,
        resolutionReason: 'Monitoring disabled by owner',
      },
    });

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'ADMIN_MONITORING_DISABLED',
      resourceType: 'Server',
      resourceId: server.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      metadata: {
        hostname: server.hostname,
        reason: params.reason ?? 'owner_disabled',
        revokedCredentialsCount: revoked.count,
      },
      tx,
    });

    return serializeMonitoringConfigDto({
      serverId: server.id,
      legacyMonitoringStatus: MonitoringStatus.UNAVAILABLE,
      config,
      activeCredential: null,
    });
  });
}

/**
 * Atomically revokes active monitoring credentials and marks monitoring disabled
 * when an owner terminates a VPS server. Must be called inside the termination transaction.
 */
export async function revokeMonitoringForTerminatedServer(params: {
  tx: Parameters<Parameters<ReturnType<typeof getPrismaClient>['$transaction']>[0]>[0];
  serverId: string;
  actorUserId: string;
  now: Date;
}): Promise<void> {
  const { tx, serverId, now } = params;

  await tx.monitoringCredential.updateMany({
    where: { serverId, isActive: true },
    data: {
      isActive: false,
      revokedAt: now,
      revokedReason: 'server_terminated',
    },
  });

  const existingConfig = await tx.monitoringConfiguration.findUnique({
    where: { serverId },
  });

  if (existingConfig) {
    await tx.monitoringConfiguration.update({
      where: { serverId },
      data: {
        isEnabled: false,
        monitoringState: MonitoringHealthState.DISABLED,
        disabledAt: now,
      },
    });

    await tx.server.update({
      where: { id: serverId },
      data: { monitoringStatus: MonitoringStatus.UNAVAILABLE },
    });
  }

  await tx.serverMonitoringAlert.updateMany({
    where: {
      serverId,
      status: { in: ['OPEN', 'ACKNOWLEDGED'] },
    },
    data: {
      status: 'RESOLVED',
      resolvedAt: now,
      resolutionReason: 'Server terminated by owner',
    },
  });
}
