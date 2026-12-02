import { isIP } from 'node:net';
import { UserRole, UserStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { getPrismaClient } from '../lib/prisma.js';
import type { AuthContext } from '../types/index.js';
import { generateOpaqueToken, hashToken } from '../utils/token.js';

function normalizeSessionIp(rawIp?: string | null): string | null {
  if (!rawIp) return null;
  const cleaned = rawIp.startsWith('::ffff:') ? rawIp.slice(7) : rawIp;
  return isIP(cleaned) !== 0 ? cleaned : null;
}

function normalizeUserAgent(rawAgent?: string | null): string | null {
  if (!rawAgent) return null;
  const trimmed = rawAgent.trim();
  return trimmed ? trimmed.slice(0, 256) : null;
}

export interface CreatedSession {
  rawToken: string;
  sessionId: string;
  expiresAt: Date;
  maxAgeMs: number;
}

export function getSessionDurationsForRole(role: UserRole): {
  absoluteMs: number;
  idleMs: number;
} {
  if (role === UserRole.OWNER) {
    return {
      absoluteMs: env.OWNER_SESSION_ABSOLUTE_MS,
      idleMs: env.OWNER_SESSION_IDLE_MS,
    };
  }
  return {
    absoluteMs: env.CUSTOMER_SESSION_ABSOLUTE_MS,
    idleMs: env.CUSTOMER_SESSION_IDLE_MS,
  };
}

/**
 * Creates a database-backed opaque session storing only the HMAC-SHA-256 token hash.
 */
export async function createSession(params: {
  userId: string;
  role: UserRole;
  mfaVerified: boolean;
  userAgent?: string | null;
  ipAddress?: string | null;
}): Promise<CreatedSession> {
  const prisma = getPrismaClient();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const { absoluteMs } = getSessionDurationsForRole(params.role);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + absoluteMs);

  const session = await prisma.session.create({
    data: {
      userId: params.userId,
      tokenHash,
      mfaVerified: params.mfaVerified,
      userAgent: normalizeUserAgent(params.userAgent),
      ipAddress: normalizeSessionIp(params.ipAddress),
      expiresAt,
      lastAuthAt: now,
      lastUsedAt: now,
    },
  });

  return {
    rawToken,
    sessionId: session.id,
    expiresAt,
    maxAgeMs: absoluteMs,
  };
}

/**
 * Validates a session cookie token against PostgreSQL, enforcing:
 * - active (unrevoked) session
 * - absolute expiration
 * - idle timeout
 * - active, non-deleted user account
 * - expected role match
 */
export async function validateSessionToken(
  rawToken: string | undefined,
  expectedRole?: UserRole,
): Promise<AuthContext | null> {
  if (!rawToken || rawToken.length < 32) {
    return null;
  }

  const prisma = getPrismaClient();
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          status: true,
          emailVerifiedAt: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!session || session.revokedAt !== null) {
    return null;
  }

  if (session.expiresAt <= now) {
    return null;
  }

  const { user } = session;
  if (user.deletedAt !== null || user.status !== UserStatus.ACTIVE) {
    return null;
  }

  if (expectedRole && user.role !== expectedRole) {
    return null;
  }

  const { idleMs } = getSessionDurationsForRole(user.role);
  if (now.getTime() - session.lastUsedAt.getTime() > idleMs) {
    await prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: now },
    });
    return null;
  }

  // Update idle activity timestamp cleanly.
  await prisma.session.update({
    where: { id: session.id },
    data: { lastUsedAt: now },
  });

  return {
    userId: user.id,
    sessionId: session.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
    mfaVerified: session.mfaVerified,
    lastAuthAt: session.lastAuthAt,
  };
}

export async function revokeSessionByRawToken(rawToken: string | undefined): Promise<string | null> {
  if (!rawToken) return null;
  const prisma = getPrismaClient();
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true, revokedAt: true },
  });

  if (!session) return null;
  if (!session.revokedAt) {
    await prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: now },
    });
  }
  return session.userId;
}

export async function revokeAllUserSessions(userId: string): Promise<number> {
  const prisma = getPrismaClient();
  const result = await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}
