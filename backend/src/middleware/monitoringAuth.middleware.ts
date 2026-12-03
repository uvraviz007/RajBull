import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  MonitoringHealthState,
  MonitoringSource,
  ServerStatus,
} from '@prisma/client';
import { env } from '../config/env.js';
import { getPrismaClient } from '../lib/prisma.js';
import { AppError } from '../utils/AppError.js';

export interface MonitoringAuthContext {
  credentialId: string;
  credentialIdentifier: string;
  serverId: string;
  serverStatus: ServerStatus;
  source: MonitoringSource;
  reportingIntervalSeconds: number;
  staleThresholdSeconds: number;
  unreachableThresholdSeconds: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      monitoringAuth?: MonitoringAuthContext;
    }
  }
}

export function getMonitoringTokenHmacSecret(): string {
  const secret =
    env.MONITORING_TOKEN_HMAC_SECRET ??
    env.VPS_CREDENTIAL_ENCRYPTION_KEY ??
    env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new AppError(
      'Monitoring token HMAC secret is not configured',
      500,
      'MONITORING_SECRET_NOT_CONFIGURED',
    );
  }
  return secret;
}

export function hashMonitoringSecret(rawSecret: string): string {
  return createHmac('sha256', getMonitoringTokenHmacSecret())
    .update(`monitoring-credential-v1:${rawSecret}`)
    .digest('hex');
}

export function generateMonitoringTokenPair(): {
  credentialIdentifier: string;
  rawSecret: string;
  plaintextToken: string;
  secretHash: string;
} {
  const credentialIdentifier = `mon_${randomBytes(12).toString('hex')}`;
  const rawSecret = randomBytes(32).toString('base64url');
  const plaintextToken = `${credentialIdentifier}.${rawSecret}`;
  const secretHash = hashMonitoringSecret(rawSecret);

  return {
    credentialIdentifier,
    rawSecret,
    plaintextToken,
    secretHash,
  };
}

export function extractMonitoringToken(req: Request): {
  credentialIdentifier: string;
  rawSecret: string;
} | null {
  const authHeader = req.header('authorization');
  const altHeader = req.header('x-monitoring-token');

  let token: string | undefined;
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    token = authHeader.replace(/^Bearer\s+/i, '').trim();
  } else if (altHeader) {
    token = altHeader.trim();
  }

  if (!token || token.length > 256) {
    return null;
  }

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= token.length - 1) {
    return null;
  }

  const credentialIdentifier = token.slice(0, dotIdx);
  const rawSecret = token.slice(dotIdx + 1);

  if (!/^[A-Za-z0-9_-]{8,64}$/.test(credentialIdentifier)) {
    return null;
  }
  if (rawSecret.length < 16 || rawSecret.length > 192) {
    return null;
  }

  return { credentialIdentifier, rawSecret };
}

function constantTimeHexMatch(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'utf8');
  const bBuf = Buffer.from(bHex, 'utf8');
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return timingSafeEqual(aBuf, bBuf);
}

/**
 * Authenticates VPS monitoring agents using scoped bearer/header tokens
 * (`<credentialIdentifier>.<secret>`). Never trusts caller-supplied server IDs
 * and enforces credential revocation, expiration, monitoring enablement, and
 * server lifecycle state.
 */
export async function requireMonitoringToken(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!env.MONITORING_ENABLED) {
      next(new AppError('Monitoring ingestion is currently disabled', 503, 'MONITORING_SERVICE_DISABLED'));
      return;
    }

    const parsed = extractMonitoringToken(req);
    if (!parsed) {
      next(new AppError('Valid monitoring token is required', 401, 'MONITORING_AUTH_REQUIRED'));
      return;
    }

    const computedHash = hashMonitoringSecret(parsed.rawSecret);
    const prisma = getPrismaClient();

    const credential = await prisma.monitoringCredential.findUnique({
      where: { credentialIdentifier: parsed.credentialIdentifier },
      include: {
        server: {
          select: {
            id: true,
            status: true,
            monitoringConfig: true,
          },
        },
      },
    });

    if (!credential) {
      // Constant-time work already performed above; reject without leaking existence.
      next(new AppError('Invalid monitoring credentials', 401, 'INVALID_MONITORING_TOKEN'));
      return;
    }

    const hashMatches = constantTimeHexMatch(computedHash, credential.secretHash);
    if (!hashMatches) {
      next(new AppError('Invalid monitoring credentials', 401, 'INVALID_MONITORING_TOKEN'));
      return;
    }

    if (!credential.isActive || credential.revokedAt !== null) {
      next(new AppError('Monitoring credential has been revoked', 401, 'MONITORING_CREDENTIAL_REVOKED'));
      return;
    }

    if (credential.expiresAt && credential.expiresAt <= new Date()) {
      next(new AppError('Monitoring credential has expired', 401, 'MONITORING_CREDENTIAL_EXPIRED'));
      return;
    }

    const server = credential.server;
    if (server.status === ServerStatus.TERMINATED) {
      next(
        new AppError(
          'Monitoring ingestion rejected because this VPS is terminated',
          403,
          'SERVER_TERMINATED',
        ),
      );
      return;
    }

    if (server.status === ServerStatus.SUSPENDED) {
      next(
        new AppError(
          'Monitoring ingestion paused while this VPS is suspended',
          403,
          'SERVER_SUSPENDED',
        ),
      );
      return;
    }

    if (server.status !== ServerStatus.ACTIVE) {
      next(
        new AppError(
          `Monitoring ingestion requires an ACTIVE server (current status: ${server.status})`,
          403,
          'SERVER_NOT_ACTIVE_FOR_MONITORING',
        ),
      );
      return;
    }

    const config = server.monitoringConfig;
    if (
      !config ||
      !config.isEnabled ||
      config.monitoringState === MonitoringHealthState.DISABLED ||
      config.monitoringState === MonitoringHealthState.NOT_CONFIGURED
    ) {
      next(
        new AppError(
          'Monitoring is disabled or not configured for this server',
          403,
          'MONITORING_DISABLED',
        ),
      );
      return;
    }

    req.monitoringAuth = {
      credentialId: credential.id,
      credentialIdentifier: credential.credentialIdentifier,
      serverId: server.id,
      serverStatus: server.status,
      source: config.source,
      reportingIntervalSeconds: config.reportingIntervalSeconds,
      staleThresholdSeconds: config.staleThresholdSeconds,
      unreachableThresholdSeconds: config.unreachableThresholdSeconds,
    };

    next();
  } catch (error) {
    next(error);
  }
}
