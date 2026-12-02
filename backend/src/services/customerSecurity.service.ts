import { getPrismaClient } from '../lib/prisma.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditEvent } from './audit.service.js';

export async function listCustomerSessions(params: {
  userId: string;
  currentSessionId: string;
}) {
  const prisma = getPrismaClient();
  const now = new Date();

  const rows = await prisma.session.findMany({
    where: {
      userId: params.userId,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { lastUsedAt: 'desc' },
    select: {
      id: true,
      userAgent: true,
      ipAddress: true,
      createdAt: true,
      lastAuthAt: true,
      lastUsedAt: true,
      expiresAt: true,
    },
  });

  return rows.map((session) => ({
    id: session.id,
    isCurrent: session.id === params.currentSessionId,
    userAgent: session.userAgent,
    ipAddress: session.ipAddress,
    createdAt: session.createdAt.toISOString(),
    lastAuthAt: session.lastAuthAt.toISOString(),
    lastUsedAt: session.lastUsedAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
  }));
}

export async function revokeCustomerSessionById(params: {
  userId: string;
  currentSessionId: string;
  sessionId: string;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();
  const session = await prisma.session.findUnique({
    where: { id: params.sessionId },
    select: {
      id: true,
      userId: true,
      revokedAt: true,
    },
  });

  if (!session) {
    throw new AppError('Session not found', 404, 'SESSION_NOT_FOUND');
  }

  if (session.userId !== params.userId) {
    throw new AppError('Access to requested session is denied', 403, 'FORBIDDEN');
  }

  if (session.id === params.currentSessionId) {
    throw new AppError(
      'Cannot revoke the active session from this endpoint. Use POST /api/auth/logout instead.',
      409,
      'CANNOT_REVOKE_CURRENT_SESSION',
    );
  }

  if (session.revokedAt !== null) {
    throw new AppError('Session has already been revoked', 409, 'SESSION_ALREADY_REVOKED');
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.session.updateMany({
      where: { id: session.id, userId: params.userId, revokedAt: null },
      data: { revokedAt: now },
    });

    await recordAuditEvent({
      actorUserId: params.userId,
      action: 'CUSTOMER_SESSION_REVOKED',
      resourceType: 'Session',
      resourceId: session.id,
      metadata: { revokedSessionId: session.id },
      ipAddress: params.ipAddress,
      tx,
    });
  });

  return {
    revokedSessionId: session.id,
    revokedAt: now.toISOString(),
  };
}
