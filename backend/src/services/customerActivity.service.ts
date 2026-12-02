import { Prisma } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import {
  buildPaginationMeta,
  resolveDateRange,
  toPrismaDateFilter,
} from '../utils/adminQuery.js';

/**
 * Strictly allowlisted customer-visible activity actions.
 * Internal/admin/owner/failure diagnostics and request IDs are never exposed here.
 */
export const CUSTOMER_VISIBLE_ACTIVITY_ACTIONS = [
  'CUSTOMER_REGISTERED',
  'EMAIL_VERIFIED',
  'CUSTOMER_LOGIN_SUCCESS',
  'CUSTOMER_LOGOUT',
  'CUSTOMER_LOGOUT_ALL',
  'CUSTOMER_SESSION_REVOKED',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET_COMPLETED',
  'CUSTOMER_PROFILE_UPDATED',
  'ORDER_CREATED',
  'ORDER_CANCELLED',
  'PAYMENT_ORDER_CREATED',
  'PAYMENT_AUTHORIZED',
  'PAYMENT_CAPTURED_VERIFIED',
  'PAYMENT_FAILED',
  'SERVER_PROVISIONED',
  'SERVER_CREDENTIAL_REVEALED',
] as const;

export type CustomerVisibleActivityAction =
  (typeof CUSTOMER_VISIBLE_ACTIVITY_ACTIONS)[number];

const ACTION_DESCRIPTIONS: Record<string, string> = {
  CUSTOMER_REGISTERED: 'Account registered',
  EMAIL_VERIFIED: 'Email address verified',
  CUSTOMER_LOGIN_SUCCESS: 'Signed in successfully',
  CUSTOMER_LOGOUT: 'Signed out',
  CUSTOMER_LOGOUT_ALL: 'Signed out from all sessions',
  CUSTOMER_SESSION_REVOKED: 'Session revoked',
  PASSWORD_CHANGED: 'Password updated',
  PASSWORD_RESET_COMPLETED: 'Password reset completed',
  CUSTOMER_PROFILE_UPDATED: 'Profile details updated',
  ORDER_CREATED: 'VPS order placed',
  ORDER_CANCELLED: 'Unpaid order cancelled',
  PAYMENT_ORDER_CREATED: 'Payment checkout initiated',
  PAYMENT_AUTHORIZED: 'Payment authorized',
  PAYMENT_CAPTURED_VERIFIED: 'Payment captured and verified',
  PAYMENT_FAILED: 'Payment attempt failed',
  SERVER_PROVISIONED: 'VPS server provisioned',
  SERVER_CREDENTIAL_REVEALED: 'Initial VPS credential revealed',
};

const SAFE_METADATA_KEYS = new Set([
  'orderNumber',
  'orderStatus',
  'totalPaise',
  'status',
  'changedFields',
  'hostname',
  'revokedSessionId',
]);

function pickSafeCustomerMetadata(
  raw: Prisma.JsonValue | null,
): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const filtered: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (SAFE_METADATA_KEYS.has(key)) {
      filtered[key] = val;
    }
  }
  return Object.keys(filtered).length > 0 ? filtered : null;
}

export function mapCustomerActivityDto(row: {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string;
  sanitizedMetadata: Prisma.JsonValue | null;
  createdAt: Date;
}) {
  return {
    id: row.id,
    action: row.action,
    description: ACTION_DESCRIPTIONS[row.action] ?? row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    metadata: pickSafeCustomerMetadata(row.sanitizedMetadata),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listCustomerActivity(params: {
  userId: string;
  page: number;
  limit: number;
  action?: CustomerVisibleActivityAction;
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
    actorUserId: params.userId,
    action: params.action
      ? params.action
      : { in: [...CUSTOMER_VISIBLE_ACTIVITY_ACTIONS] },
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: params.sortOrder },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: {
        id: true,
        action: true,
        resourceType: true,
        resourceId: true,
        sanitizedMetadata: true,
        createdAt: true,
      },
    }),
  ]);

  return {
    activities: rows.map(mapCustomerActivityDto),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}
