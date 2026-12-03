import { isIP } from 'node:net';
import {
  ConnectionProtocol,
  MonitoringHealthState,
  MonitoringStatus,
  Prisma,
  ProductType,
  ServerStatus,
  SubscriptionStatus,
  VpsAuthenticationMethod,
} from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import {
  buildPaginationMeta,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';
import {
  canTransitionServerStatus,
  resolveSubscriptionStatusForServerTransition,
} from '../utils/serverStateMachine.js';
import { encryptVpsCredential } from '../utils/vpsCredentialCrypto.js';
import { recordAuditEvent } from './audit.service.js';
import { revokeMonitoringForTerminatedServer } from './monitoring/monitoringConfig.service.js';
import {
  assertServerNetworkAndRefUniqueness,
  mapPrismaServerUniqueError,
  resolveDefaultConnectionSettings,
  validateProviderForServer,
} from './serverValidation.helper.js';

/**
 * Explicit safe server select excluding username and plaintext/ciphertext secrets in responses.
 */
const ADMIN_SERVER_SELECT = {
  id: true,
  userId: true,
  subscriptionId: true,
  providerId: true,
  operatingSystemId: true,
  displayName: true,
  hostname: true,
  region: true,
  providerServerId: true,
  ipv4Address: true,
  ipv6Address: true,
  additionalIpv4Addresses: true,
  additionalIpv6Addresses: true,
  connectionPort: true,
  connectionProtocol: true,
  authenticationMethod: true,
  cpuCores: true,
  ramMB: true,
  storageGB: true,
  storageType: true,
  bandwidthLimitGB: true,
  networkSpeedMbps: true,
  internalNotes: true,
  providerCostPaise: true,
  status: true,
  monitoringStatus: true,
  monitoringConfig: {
    select: {
      isEnabled: true,
      monitoringState: true,
      source: true,
      latestObservedAt: true,
      reportingIntervalSeconds: true,
    },
  },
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
  credential: {
    select: {
      id: true,
      authenticationMethod: true,
      sshPublicKey: true,
      isOneTime: true,
      revealedAt: true,
      revealCount: true,
      expiresAt: true,
      rotatedAt: true,
      encryptedCredential: true,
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
        select: {
          id: true,
          name: true,
          slug: true,
          productType: true,
          storageType: true,
          bandwidthLimitGB: true,
          networkSpeedMbps: true,
        },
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
    displayName: row.displayName ?? `${row.subscription.plan.name} (${row.hostname})`,
    hostname: row.hostname,
    region: row.region,
    productType: row.subscription.plan.productType,
    status: row.status,
    monitoringStatus: row.monitoringStatus,
    monitoringSummary: {
      isEnabled: row.monitoringConfig?.isEnabled ?? false,
      monitoringState:
        row.monitoringConfig?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED,
      source: row.monitoringConfig?.source ?? null,
      latestObservedAt: row.monitoringConfig?.latestObservedAt?.toISOString() ?? null,
      reportingIntervalSeconds:
        row.monitoringConfig?.reportingIntervalSeconds ?? null,
    },
    specs: {
      cpuCores: row.cpuCores,
      ramMB: row.ramMB,
      storageGB: row.storageGB,
      storageType: row.storageType ?? row.subscription.plan.storageType,
      bandwidthLimitGB:
        row.bandwidthLimitGB ?? row.subscription.plan.bandwidthLimitGB,
      networkSpeedMbps:
        row.networkSpeedMbps ?? row.subscription.plan.networkSpeedMbps,
    },
    network: {
      ipv4Address: row.ipv4Address,
      ipv6Address: row.ipv6Address,
      additionalIpv4Addresses: row.additionalIpv4Addresses,
      additionalIpv6Addresses: row.additionalIpv6Addresses,
      connectionPort: row.connectionPort,
      connectionProtocol: row.connectionProtocol,
      authenticationMethod: row.authenticationMethod,
    },
    providerServerId: row.providerServerId,
    internalNotes: row.internalNotes,
    providerCostPaise: row.providerCostPaise,
    credentialSummary: row.credential
      ? {
          configured: true,
          authenticationMethod: row.credential.authenticationMethod,
          sshPublicKey: row.credential.sshPublicKey,
          isOneTime: row.credential.isOneTime,
          hasUnrevealedPassword: Boolean(
            row.credential.encryptedCredential && !row.credential.revealedAt,
          ),
          revealedAt: row.credential.revealedAt
            ? row.credential.revealedAt.toISOString()
            : null,
          revealCount: row.credential.revealCount,
          expiresAt: row.credential.expiresAt
            ? row.credential.expiresAt.toISOString()
            : null,
          rotatedAt: row.credential.rotatedAt
            ? row.credential.rotatedAt.toISOString()
            : null,
        }
      : {
          configured: false,
          authenticationMethod: row.authenticationMethod,
          sshPublicKey: null,
          isOneTime: true,
          hasUnrevealedPassword: false,
          revealedAt: null,
          revealCount: 0,
          expiresAt: null,
          rotatedAt: null,
        },
    customer: row.user,
    operatingSystem: row.operatingSystem,
    provider: row.provider,
    plan: {
      id: row.subscription.plan.id,
      name: row.subscription.plan.name,
      slug: row.subscription.plan.slug,
      productType: row.subscription.plan.productType,
    },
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
          { displayName: { contains: params.search, mode: 'insensitive' } },
          { region: { contains: params.search, mode: 'insensitive' } },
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
  const [row, statusHistory] = await Promise.all([
    prisma.server.findUnique({
      where: { id: serverId },
      select: ADMIN_SERVER_SELECT,
    }),
    prisma.serverStatusHistory.findMany({
      where: { serverId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        previousStatus: true,
        newStatus: true,
        reason: true,
        infrastructureConfirmed: true,
        createdAt: true,
        actorUser: {
          select: { id: true, fullName: true, email: true },
        },
      },
    }),
  ]);

  if (!row) {
    throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
  }

  return {
    ...mapAdminServerDto(row),
    statusHistory: statusHistory.map((h) => ({
      id: h.id,
      previousStatus: h.previousStatus,
      newStatus: h.newStatus,
      reason: h.reason,
      infrastructureConfirmed: h.infrastructureConfirmed,
      actor: h.actorUser,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}

export async function updateAdminServer(params: {
  serverId: string;
  actorUserId: string;
  payload: {
    displayName?: string | null;
    hostname?: string;
    region?: string;
    providerId?: string;
    providerServerId?: string;
    ipv4Address?: string;
    ipv6Address?: string | null;
    additionalIpv4Addresses?: string[];
    additionalIpv6Addresses?: string[];
    connectionProtocol?: ConnectionProtocol;
    connectionPort?: number;
    monitoringStatus?: MonitoringStatus;
    internalNotes?: string | null;
    providerCostPaise?: number | null;
    authenticationMethod?: VpsAuthenticationMethod;
    username?: string;
    initialPassword?: string;
    sshPublicKey?: string | null;
    credentialExpiresAt?: string | null;
    credentialReplacementConfirmed?: boolean;
  };
  requestId?: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  let updatedRow;
  try {
    updatedRow = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "servers" WHERE "id" = ${params.serverId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
    }

    const existing = await tx.server.findUniqueOrThrow({
      where: { id: params.serverId },
      include: {
        operatingSystem: { select: { family: true } },
        subscription: {
          select: { plan: { select: { productType: true } } },
        },
        credential: true,
      },
    });

    if (existing.status === ServerStatus.TERMINATED) {
      throw new AppError(
        'Terminated servers are immutable and cannot be modified',
        409,
        'SERVER_TERMINATED_IMMUTABLE',
      );
    }

    const effectiveProviderId =
      params.payload.providerId !== undefined
        ? params.payload.providerId
        : existing.providerId;
    const effectiveRegion =
      params.payload.region !== undefined ? params.payload.region : existing.region;
    const effectiveProviderRef =
      params.payload.providerServerId !== undefined
        ? params.payload.providerServerId
        : existing.providerServerId;

    if (
      effectiveProviderId &&
      (params.payload.providerId !== undefined || params.payload.region !== undefined)
    ) {
      await validateProviderForServer({
        tx,
        providerId: effectiveProviderId,
        productType: existing.subscription.plan.productType,
        region: effectiveRegion,
      });
    }

    const nextIpv4 =
      params.payload.ipv4Address !== undefined
        ? params.payload.ipv4Address
        : existing.ipv4Address;
    const nextIpv6 =
      params.payload.ipv6Address !== undefined
        ? params.payload.ipv6Address
        : existing.ipv6Address;
    const nextAdditionalIpv4 =
      params.payload.additionalIpv4Addresses !== undefined
        ? params.payload.additionalIpv4Addresses
        : existing.additionalIpv4Addresses;
    const nextAdditionalIpv6 =
      params.payload.additionalIpv6Addresses !== undefined
        ? params.payload.additionalIpv6Addresses
        : existing.additionalIpv6Addresses;

    if (nextIpv4 && nextAdditionalIpv4.includes(nextIpv4)) {
      throw new AppError(
        'additionalIpv4Addresses must not duplicate primary ipv4Address',
        400,
        'DUPLICATE_IPV4_IN_REQUEST',
      );
    }

    if (nextIpv6 && nextAdditionalIpv6.includes(nextIpv6)) {
      throw new AppError(
        'additionalIpv6Addresses must not duplicate primary ipv6Address',
        400,
        'DUPLICATE_IPV6_IN_REQUEST',
      );
    }

    await assertServerNetworkAndRefUniqueness({
      tx,
      excludeServerId: existing.id,
      providerId: effectiveProviderId,
      providerServerId: effectiveProviderRef,
      ipv4Address: nextIpv4,
      ipv6Address: nextIpv6,
      additionalIpv4Addresses: nextAdditionalIpv4,
      additionalIpv6Addresses: nextAdditionalIpv6,
    });

    const protocolChangedWithoutExplicitPort =
      params.payload.connectionProtocol !== undefined &&
      params.payload.connectionProtocol !== existing.connectionProtocol &&
      params.payload.connectionPort === undefined;

    const { connectionProtocol, connectionPort } = resolveDefaultConnectionSettings(
      existing.operatingSystem.family,
      params.payload.connectionProtocol ?? existing.connectionProtocol,
      protocolChangedWithoutExplicitPort
        ? undefined
        : params.payload.connectionPort ?? existing.connectionPort,
    );

    const nextAuthMethod =
      params.payload.authenticationMethod ?? existing.authenticationMethod;
    const rotatesCredential =
      params.payload.credentialReplacementConfirmed === true &&
      (params.payload.initialPassword !== undefined ||
        params.payload.sshPublicKey !== undefined ||
        params.payload.authenticationMethod !== undefined ||
        params.payload.username !== undefined);

    const now = new Date();
    const serverUpdateData: Prisma.ServerUpdateInput = {
      ...(params.payload.displayName !== undefined
        ? { displayName: params.payload.displayName }
        : {}),
      ...(params.payload.hostname !== undefined
        ? { hostname: params.payload.hostname }
        : {}),
      ...(params.payload.region !== undefined ? { region: params.payload.region } : {}),
      ...(params.payload.providerId !== undefined
        ? { provider: { connect: { id: params.payload.providerId } } }
        : {}),
      ...(params.payload.providerServerId !== undefined
        ? { providerServerId: params.payload.providerServerId }
        : {}),
      ...(params.payload.ipv4Address !== undefined
        ? { ipv4Address: params.payload.ipv4Address }
        : {}),
      ...(params.payload.ipv6Address !== undefined
        ? { ipv6Address: params.payload.ipv6Address }
        : {}),
      ...(params.payload.additionalIpv4Addresses !== undefined
        ? { additionalIpv4Addresses: params.payload.additionalIpv4Addresses }
        : {}),
      ...(params.payload.additionalIpv6Addresses !== undefined
        ? { additionalIpv6Addresses: params.payload.additionalIpv6Addresses }
        : {}),
      ...(params.payload.connectionProtocol !== undefined
        ? { connectionProtocol }
        : {}),
      ...(params.payload.connectionPort !== undefined ? { connectionPort } : {}),
      ...(params.payload.monitoringStatus !== undefined
        ? { monitoringStatus: params.payload.monitoringStatus }
        : {}),
      ...(params.payload.internalNotes !== undefined
        ? { internalNotes: params.payload.internalNotes }
        : {}),
      ...(params.payload.providerCostPaise !== undefined
        ? { providerCostPaise: params.payload.providerCostPaise }
        : {}),
      ...(rotatesCredential
        ? {
            authenticationMethod: nextAuthMethod,
            ...(params.payload.username !== undefined
              ? { username: params.payload.username }
              : {}),
          }
        : {}),
    };

    if (rotatesCredential) {
      let encryptedPayload: {
        encryptedCredential: string;
        encryptionNonce: string;
        authenticationTag: string;
        encryptionKeyVersion: number;
      } | null = null;

      if (
        nextAuthMethod === VpsAuthenticationMethod.PASSWORD ||
        nextAuthMethod === VpsAuthenticationMethod.PASSWORD_AND_SSH_KEY
      ) {
        if (!params.payload.initialPassword) {
          throw new AppError(
            'initialPassword is required when rotating password credentials',
            400,
            'VALIDATION_ERROR',
          );
        }
        encryptedPayload = encryptVpsCredential({
          serverId: existing.id,
          plaintext: params.payload.initialPassword,
        });
      }

      const nextSshKey =
        params.payload.sshPublicKey !== undefined
          ? params.payload.sshPublicKey
          : existing.credential?.sshPublicKey ?? null;

      if (
        (nextAuthMethod === VpsAuthenticationMethod.SSH_KEY ||
          nextAuthMethod === VpsAuthenticationMethod.PASSWORD_AND_SSH_KEY) &&
        !nextSshKey
      ) {
        throw new AppError(
          'sshPublicKey is required for SSH_KEY or PASSWORD_AND_SSH_KEY authentication',
          400,
          'VALIDATION_ERROR',
        );
      }

      const nextExpiresAt =
        params.payload.credentialExpiresAt !== undefined
          ? params.payload.credentialExpiresAt
            ? new Date(params.payload.credentialExpiresAt)
            : null
          : existing.credential?.expiresAt ?? null;

      await tx.serverCredential.upsert({
        where: { serverId: existing.id },
        create: {
          serverId: existing.id,
          authenticationMethod: nextAuthMethod,
          encryptedCredential: encryptedPayload?.encryptedCredential ?? null,
          encryptionNonce: encryptedPayload?.encryptionNonce ?? null,
          authenticationTag: encryptedPayload?.authenticationTag ?? null,
          encryptionKeyVersion: encryptedPayload?.encryptionKeyVersion ?? 1,
          sshPublicKey: nextSshKey,
          isOneTime: true,
          revealedAt: null,
          revealCount: 0,
          expiresAt: nextExpiresAt,
          rotatedAt: now,
          createdByUserId: params.actorUserId,
          lastRotatedByUserId: params.actorUserId,
        },
        update: {
          authenticationMethod: nextAuthMethod,
          encryptedCredential: encryptedPayload?.encryptedCredential ?? null,
          encryptionNonce: encryptedPayload?.encryptionNonce ?? null,
          authenticationTag: encryptedPayload?.authenticationTag ?? null,
          encryptionKeyVersion: encryptedPayload?.encryptionKeyVersion ?? 1,
          sshPublicKey: nextSshKey,
          isOneTime: true,
          revealedAt: null,
          expiresAt: nextExpiresAt,
          rotatedAt: now,
          lastRotatedByUserId: params.actorUserId,
        },
      });
    }

    const saved = await tx.server.update({
      where: { id: existing.id },
      data: serverUpdateData,
      select: ADMIN_SERVER_SELECT,
    });

    const changedFields = Object.keys(params.payload).filter(
      (k) =>
        k !== 'initialPassword' &&
        k !== 'credentialReplacementConfirmed' &&
        k !== 'sshPublicKey',
    );
    if (rotatesCredential) {
      changedFields.push('credentialRotated');
    }

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'ADMIN_SERVER_UPDATED',
      resourceType: 'Server',
      resourceId: existing.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      metadata: {
        hostname: saved.hostname,
        changedFields,
        credentialRotated: rotatesCredential,
      },
      tx,
    });

    return saved;
    });
  } catch (error) {
    mapPrismaServerUniqueError(error);
  }

  return mapAdminServerDto(updatedRow);
}

export async function updateAdminServerStatus(params: {
  serverId: string;
  actorUserId: string;
  targetStatus: ServerStatus;
  reason: string;
  infrastructureConfirmed: boolean;
  requestId?: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  const updatedRow = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "servers" WHERE "id" = ${params.serverId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
    }

    const server = await tx.server.findUniqueOrThrow({
      where: { id: params.serverId },
      include: {
        subscription: true,
      },
    });

    if (server.status === params.targetStatus) {
      throw new AppError(
        `Server is already in ${params.targetStatus} status`,
        409,
        'SERVER_ALREADY_IN_STATUS',
      );
    }

    if (!canTransitionServerStatus(server.status, params.targetStatus)) {
      throw new AppError(
        `Invalid server status transition from ${server.status} to ${params.targetStatus}`,
        409,
        'INVALID_SERVER_STATUS_TRANSITION',
      );
    }

    if (
      params.targetStatus === ServerStatus.TERMINATED &&
      !params.infrastructureConfirmed
    ) {
      throw new AppError(
        'Terminating a VPS requires infrastructureConfirmed: true after confirming upstream decommission',
        400,
        'INFRASTRUCTURE_CONFIRMATION_REQUIRED',
      );
    }

    if (
      params.targetStatus === ServerStatus.ACTIVE &&
      (server.subscription.status === SubscriptionStatus.EXPIRED ||
        server.subscription.status === SubscriptionStatus.CANCELLED)
    ) {
      throw new AppError(
        `Cannot reactivate server while subscription is ${server.subscription.status}`,
        409,
        'SUBSCRIPTION_NOT_ACTIVE_FOR_REACTIVATION',
      );
    }

    const now = new Date();
    const nextSubscriptionStatus = resolveSubscriptionStatusForServerTransition({
      targetServerStatus: params.targetStatus,
      currentSubscriptionStatus: server.subscription.status,
    });

    if (nextSubscriptionStatus) {
      await tx.subscription.update({
        where: { id: server.subscription.id },
        data: {
          status: nextSubscriptionStatus,
          ...(nextSubscriptionStatus === SubscriptionStatus.CANCELLED
            ? { cancelledAt: now }
            : {}),
        },
      });
    }

    if (params.targetStatus === ServerStatus.TERMINATED) {
      await revokeMonitoringForTerminatedServer({
        tx,
        serverId: server.id,
        actorUserId: params.actorUserId,
        now,
      });
    }

    const updatedServer = await tx.server.update({
      where: { id: server.id },
      data: {
        status: params.targetStatus,
        ...(params.targetStatus === ServerStatus.ACTIVE
          ? {
              provisionedAt: server.provisionedAt ?? now,
              suspendedAt: null,
            }
          : {}),
        ...(params.targetStatus === ServerStatus.SUSPENDED
          ? { suspendedAt: now }
          : {}),
        ...(params.targetStatus === ServerStatus.TERMINATED
          ? { terminatedAt: now }
          : {}),
      },
      select: ADMIN_SERVER_SELECT,
    });

    await tx.serverStatusHistory.create({
      data: {
        serverId: server.id,
        actorUserId: params.actorUserId,
        previousStatus: server.status,
        newStatus: params.targetStatus,
        reason: params.reason,
        infrastructureConfirmed: params.infrastructureConfirmed,
      },
    });

    await recordAuditEvent({
      actorUserId: params.actorUserId,
      action: 'ADMIN_SERVER_STATUS_UPDATED',
      resourceType: 'Server',
      resourceId: server.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      metadata: {
        hostname: server.hostname,
        previousStatus: server.status,
        newStatus: params.targetStatus,
        reason: params.reason,
        infrastructureConfirmed: params.infrastructureConfirmed,
        subscriptionStatus: nextSubscriptionStatus ?? server.subscription.status,
      },
      tx,
    });

    return updatedServer;
  });

  return mapAdminServerDto(updatedRow);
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
