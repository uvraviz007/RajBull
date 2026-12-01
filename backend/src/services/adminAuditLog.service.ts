import { Prisma } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import {
  buildPaginationMeta,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeMetadata } from '../utils/redact.js';

const AUDIT_LOG_SELECT = {
  id: true,
  actorUserId: true,
  action: true,
  resourceType: true,
  resourceId: true,
  requestId: true,
  sanitizedMetadata: true,
  ipAddress: true,
  createdAt: true,
  actor: {
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
    },
  },
} satisfies Prisma.AuditLogSelect;

type AuditLogRow = Prisma.AuditLogGetPayload<{
  select: typeof AUDIT_LOG_SELECT;
}>;

function mapAuditLogDto(row: AuditLogRow) {
  return {
    id: row.id,
    actorUserId: row.actorUserId,
    actor: row.actor,
    action: row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    requestId: row.requestId,
    ipAddress: row.ipAddress,
    sanitizedMetadata:
      row.sanitizedMetadata === null
        ? null
        : sanitizeMetadata(row.sanitizedMetadata),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listAdminActivityLogs(params: {
  page: number;
  limit: number;
  action?: string;
  actorUserId?: string;
  resourceType?: string;
  resourceId?: string;
  requestId?: string;
  startDate?: string;
  endDate?: string;
  sortOrder: 'asc' | 'desc';
}) {
  const prisma = getPrismaClient();
  const { start, end } = resolveDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const createdAtFilter = toPrismaDateFilter(start, end);

  const where: Prisma.AuditLogWhereInput = {
    ...(params.action
      ? { action: { contains: params.action, mode: 'insensitive' } }
      : {}),
    ...(params.actorUserId ? { actorUserId: params.actorUserId } : {}),
    ...(params.resourceType
      ? { resourceType: { equals: params.resourceType, mode: 'insensitive' } }
      : {}),
    ...(params.resourceId ? { resourceId: params.resourceId } : {}),
    ...(params.requestId ? { requestId: params.requestId } : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: params.sortOrder },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: AUDIT_LOG_SELECT,
    }),
  ]);

  return {
    logs: rows.map(mapAuditLogDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getAdminActivityLogById(logId: string) {
  const prisma = getPrismaClient();
  const row = await prisma.auditLog.findUnique({
    where: { id: logId },
    select: AUDIT_LOG_SELECT,
  });

  if (!row) {
    throw new AppError('Activity log entry not found', 404, 'AUDIT_LOG_NOT_FOUND');
  }

  return mapAuditLogDto(row);
}
