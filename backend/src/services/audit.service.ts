import { isIP } from 'node:net';
import type { Prisma } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import { getRequestIdFromContext } from '../lib/requestContext.js';
import { sanitizeMetadata } from '../utils/redact.js';

export interface AuditEventInput {
  actorUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  requestId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  tx?: Prisma.TransactionClient;
}

function normalizeIp(rawIp?: string | null): string | null {
  if (!rawIp) return null;
  const cleaned = rawIp.startsWith('::ffff:') ? rawIp.slice(7) : rawIp;
  return isIP(cleaned) !== 0 ? cleaned : null;
}

/**
 * Writes an append-only sanitized audit log entry to PostgreSQL.
 * Sensitive keys are stripped recursively and raw secrets are never persisted.
 */
export async function recordAuditEvent(input: AuditEventInput): Promise<void> {
  try {
    const db = input.tx ?? getPrismaClient();
    const sanitized = input.metadata
      ? (sanitizeMetadata(input.metadata) as Prisma.InputJsonValue)
      : undefined;
    const requestId = input.requestId ?? getRequestIdFromContext() ?? null;

    await db.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        requestId,
        sanitizedMetadata: sanitized,
        ipAddress: normalizeIp(input.ipAddress),
      },
    });
  } catch (error: unknown) {
    console.error(
      'Audit logging failed:',
      error instanceof Error ? error.message : 'Unknown error',
    );
  }
}
