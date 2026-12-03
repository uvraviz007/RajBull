import { isIP } from 'node:net';
import {
  MonitoringHealthState,
  Prisma,
  ProductType,
  ServerStatus,
  SubscriptionStatus,
  VpsAuthenticationMethod,
} from '@prisma/client';
import { env } from '../config/env.js';
import { getPrismaClient } from '../lib/prisma.js';
import { buildPaginationMeta } from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';
import { verifyPassword } from '../utils/password.js';
import { decryptVpsCredential } from '../utils/vpsCredentialCrypto.js';
import { recordAuditEvent } from './audit.service.js';

/**
 * Customer-visible server projection strictly omitting username, ServerCredential ciphertext,
 * providerId, providerServerId, provider internal notes, and cost data.
 */
export const CUSTOMER_SERVER_SELECT = {
  id: true,
  userId: true,
  displayName: true,
  hostname: true,
  region: true,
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
  status: true,
  monitoringStatus: true,
  monitoringConfig: {
    select: {
      isEnabled: true,
      monitoringState: true,
      latestObservedAt: true,
      reportingIntervalSeconds: true,
    },
  },
  provisionedAt: true,
  suspendedAt: true,
  terminatedAt: true,
  createdAt: true,
  updatedAt: true,
  credential: {
    select: {
      authenticationMethod: true,
      sshPublicKey: true,
      isOneTime: true,
      revealedAt: true,
      expiresAt: true,
      rotatedAt: true,
      encryptedCredential: true,
    },
  },
  operatingSystem: {
    select: {
      id: true,
      name: true,
      slug: true,
      version: true,
      family: true,
      architecture: true,
      requiresLicense: true,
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
            select: {
              id: true,
              orderNumber: true,
              status: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.ServerSelect;

type CustomerServerRow = Prisma.ServerGetPayload<{
  select: typeof CUSTOMER_SERVER_SELECT;
}>;

export function mapCustomerServerDto(row: CustomerServerRow) {
  const now = Date.now();
  const isExpiredCredential = Boolean(
    row.credential?.expiresAt && row.credential.expiresAt.getTime() <= now,
  );
  const canRevealPassword = Boolean(
    row.status !== ServerStatus.TERMINATED &&
      row.credential &&
      !row.credential.revealedAt &&
      !isExpiredCredential &&
      (row.credential.encryptedCredential ||
        row.credential.authenticationMethod === VpsAuthenticationMethod.SSH_KEY),
  );

  return {
    id: row.id,
    displayName: row.displayName ?? `${row.subscription.plan.name} (${row.hostname})`,
    hostname: row.hostname,
    productType: row.subscription.plan.productType,
    region: row.region,
    status: row.status,
    monitoringStatus: row.monitoringStatus,
    monitoringSummary: {
      isEnabled: row.monitoringConfig?.isEnabled ?? false,
      monitoringState:
        row.monitoringConfig?.monitoringState ?? MonitoringHealthState.NOT_CONFIGURED,
      latestObservedAt: row.monitoringConfig?.latestObservedAt?.toISOString() ?? null,
      reportingIntervalSeconds:
        row.monitoringConfig?.reportingIntervalSeconds ?? null,
    },
    provisioningStatus: row.subscription.orderItem.order.status,
    plan: {
      id: row.subscription.plan.id,
      name: row.subscription.plan.name,
      slug: row.subscription.plan.slug,
      productType: row.subscription.plan.productType,
    },
    operatingSystem: row.operatingSystem,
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
    credentialStatus: row.credential
      ? {
          configured: true,
          authenticationMethod: row.credential.authenticationMethod,
          isOneTime: row.credential.isOneTime,
          canReveal: canRevealPassword,
          revealedAt: row.credential.revealedAt
            ? row.credential.revealedAt.toISOString()
            : null,
          expiresAt: row.credential.expiresAt
            ? row.credential.expiresAt.toISOString()
            : null,
          rotatedAt: row.credential.rotatedAt
            ? row.credential.rotatedAt.toISOString()
            : null,
          sshPublicKey: row.credential.sshPublicKey,
        }
      : {
          configured: false,
          authenticationMethod: row.authenticationMethod,
          isOneTime: true,
          canReveal: false,
          revealedAt: null,
          expiresAt: null,
          rotatedAt: null,
          sshPublicKey: null,
        },
    activationDate: row.provisionedAt ? row.provisionedAt.toISOString() : null,
    suspendedAt: row.suspendedAt ? row.suspendedAt.toISOString() : null,
    terminatedAt: row.terminatedAt ? row.terminatedAt.toISOString() : null,
    subscriptionExpiryDate: row.subscription.currentPeriodEnd
      ? row.subscription.currentPeriodEnd.toISOString()
      : null,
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
    order: row.subscription.orderItem.order,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listCustomerServers(params: {
  userId: string;
  page: number;
  limit: number;
  status?: ServerStatus;
  productType?: ProductType;
  search?: string;
  sortBy: 'createdAt' | 'hostname' | 'provisionedAt' | 'status';
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();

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
          { region: { contains: params.search, mode: 'insensitive' } },
        ],
      };
    }
  }

  const where: Prisma.ServerWhereInput = {
    userId: params.userId,
    ...(params.status ? { status: params.status } : {}),
    ...(params.productType
      ? { subscription: { plan: { productType: params.productType } } }
      : {}),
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
      select: CUSTOMER_SERVER_SELECT,
    }),
  ]);

  return {
    servers: rows.map(mapCustomerServerDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getCustomerServerById(params: {
  userId: string;
  serverId: string;
}) {
  const prisma = getPrismaClient();
  const row = await prisma.server.findUnique({
    where: { id: params.serverId },
    select: CUSTOMER_SERVER_SELECT,
  });

  if (!row) {
    throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
  }

  if (row.userId !== params.userId) {
    throw new AppError('Access to requested server is denied', 403, 'FORBIDDEN');
  }

  return mapCustomerServerDto(row);
}

export async function getCustomerServersSummary(userId: string) {
  const prisma = getPrismaClient();

  const [groupedByStatus, expiredServers, byProductTypeRows] = await Promise.all([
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
    prisma.$queryRaw<Array<{ productType: ProductType; count: bigint }>>`
      SELECT p."productType", COUNT(s."id")::bigint AS count
      FROM "servers" s
      INNER JOIN "subscriptions" sub ON sub."id" = s."subscriptionId"
      INNER JOIN "plans" p ON p."id" = sub."planId"
      WHERE s."userId" = ${userId}::uuid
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

  const byProductType: Record<ProductType, number> = {
    LINUX: 0,
    WINDOWS: 0,
  };
  for (const row of byProductTypeRows) {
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
  };
}

export async function revealCustomerServerCredential(params: {
  userId: string;
  serverId: string;
  sessionLastAuthAt: Date;
  password?: string;
  requestId?: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  const server = await prisma.server.findUnique({
    where: { id: params.serverId },
    select: {
      id: true,
      userId: true,
      hostname: true,
      ipv4Address: true,
      ipv6Address: true,
      connectionPort: true,
      connectionProtocol: true,
      authenticationMethod: true,
      username: true,
      status: true,
    },
  });

  if (!server) {
    throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
  }

  if (server.userId !== params.userId) {
    await recordAuditEvent({
      actorUserId: params.userId,
      action: 'SERVER_CREDENTIAL_REVEAL_FORBIDDEN',
      resourceType: 'Server',
      resourceId: server.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      metadata: { reason: 'NOT_OWNER' },
    });
    throw new AppError('Access to requested server is denied', 403, 'FORBIDDEN');
  }

  if (params.password !== undefined) {
    const user = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { passwordHash: true },
    });

    const passwordValid = user
      ? await verifyPassword(user.passwordHash, params.password)
      : false;

    if (!passwordValid) {
      await recordAuditEvent({
        actorUserId: params.userId,
        action: 'SERVER_CREDENTIAL_REVEAL_AUTH_FAILED',
        resourceType: 'Server',
        resourceId: server.id,
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        metadata: { method: 'password', hostname: server.hostname },
      });
      throw new AppError(
        'Invalid account password for credential reveal',
        401,
        'INVALID_CREDENTIALS',
      );
    }
  } else if (
    Date.now() - params.sessionLastAuthAt.getTime() >
    env.RECENT_AUTH_WINDOW_MS
  ) {
    await recordAuditEvent({
      actorUserId: params.userId,
      action: 'SERVER_CREDENTIAL_REVEAL_AUTH_FAILED',
      resourceType: 'Server',
      resourceId: server.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      metadata: { method: 'recent_auth', hostname: server.hostname },
    });
    throw new AppError(
      'Recent authentication or password confirmation is required to reveal VPS credentials',
      403,
      'RECENT_AUTH_REQUIRED',
    );
  }

  if (server.status === ServerStatus.TERMINATED) {
    throw new AppError(
      'Credentials cannot be revealed for terminated servers',
      409,
      'SERVER_TERMINATED_CREDENTIAL_UNAVAILABLE',
    );
  }

  const revealed = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "server_credentials"
      WHERE "serverId" = ${server.id}::uuid
      FOR UPDATE
    `;

    if (locked.length === 0) {
      throw new AppError(
        'No initial credentials are configured for this server',
        404,
        'CREDENTIAL_NOT_CONFIGURED',
      );
    }

    const cred = await tx.serverCredential.findUniqueOrThrow({
      where: { serverId: server.id },
    });

    const now = new Date();
    if (cred.expiresAt && cred.expiresAt.getTime() <= now.getTime()) {
      await recordAuditEvent({
        actorUserId: params.userId,
        action: 'SERVER_CREDENTIAL_REVEAL_EXPIRED',
        resourceType: 'Server',
        resourceId: server.id,
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        metadata: { hostname: server.hostname },
        tx,
      });
      throw new AppError(
        'Initial one-time credential window has expired. Contact support or ask the administrator to rotate credentials.',
        410,
        'CREDENTIAL_EXPIRED',
      );
    }

    if (cred.revealedAt !== null) {
      await recordAuditEvent({
        actorUserId: params.userId,
        action: 'SERVER_CREDENTIAL_REVEAL_REPLAY_BLOCKED',
        resourceType: 'Server',
        resourceId: server.id,
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        metadata: { hostname: server.hostname },
        tx,
      });
      throw new AppError(
        'Initial VPS credential has already been revealed and cannot be viewed again unless rotated by an administrator',
        409,
        'CREDENTIAL_ALREADY_REVEALED',
      );
    }

    let plaintextPassword: string | null = null;
    if (
      cred.authenticationMethod === VpsAuthenticationMethod.PASSWORD ||
      cred.authenticationMethod === VpsAuthenticationMethod.PASSWORD_AND_SSH_KEY
    ) {
      if (
        !cred.encryptedCredential ||
        !cred.encryptionNonce ||
        !cred.authenticationTag
      ) {
        throw new AppError(
          'Encrypted credential payload is no longer available',
          409,
          'CREDENTIAL_ALREADY_REVEALED',
        );
      }

      plaintextPassword = decryptVpsCredential({
        serverId: server.id,
        encryptedCredential: cred.encryptedCredential,
        encryptionNonce: cred.encryptionNonce,
        authenticationTag: cred.authenticationTag,
        encryptionKeyVersion: cred.encryptionKeyVersion,
      });
    }

    await tx.serverCredential.update({
      where: { id: cred.id },
      data: {
        revealedAt: now,
        revealCount: { increment: 1 },
        ...(cred.isOneTime
          ? {
              encryptedCredential: null,
              encryptionNonce: null,
              authenticationTag: null,
            }
          : {}),
      },
    });

    await recordAuditEvent({
      actorUserId: params.userId,
      action: 'SERVER_CREDENTIAL_REVEALED',
      resourceType: 'Server',
      resourceId: server.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      metadata: {
        hostname: server.hostname,
        authenticationMethod: cred.authenticationMethod,
        oneTimeConsumed: cred.isOneTime,
      },
      tx,
    });

    return {
      serverId: server.id,
      hostname: server.hostname,
      ipv4Address: server.ipv4Address,
      ipv6Address: server.ipv6Address,
      connectionProtocol: server.connectionProtocol,
      connectionPort: server.connectionPort,
      authenticationMethod: cred.authenticationMethod,
      username: server.username,
      initialPassword: plaintextPassword,
      sshPublicKey: cred.sshPublicKey,
      revealedAt: now.toISOString(),
      oneTimeRevealConsumed: cred.isOneTime,
      securityNotice:
        cred.authenticationMethod === VpsAuthenticationMethod.SSH_KEY
          ? 'SSH key authentication is configured for this server. No password was provisioned.'
          : 'Save this password securely now. It has been consumed and cannot be revealed again; change the server password after first login.',
    };
  });

  return revealed;
}
