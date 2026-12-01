import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError } from './AppError.js';

export const MAX_ADMIN_PAGE_LIMIT = 100;
export const MAX_ANALYTICS_RANGE_DAYS = 366;
const DAY_MS = 24 * 60 * 60 * 1000;

export const optionalIsoDateSchema = z
  .string()
  .trim()
  .datetime({ offset: true })
  .or(z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD or ISO-8601'))
  .optional();

export const optionalBooleanQuerySchema = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === 'true'));

export const sortOrderSchema = z.enum(['asc', 'desc']).default('desc');

export function parseRangeBoundary(value: string, boundary: 'start' | 'end'): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(
      boundary === 'start' ? `${value}T00:00:00.000Z` : `${value}T23:59:59.999Z`,
    );
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError('Invalid date format', 400, 'INVALID_DATE_RANGE');
  }
  return parsed;
}

export interface ResolvedDateRange {
  start?: Date;
  end?: Date;
}

/**
 * Validates optional or defaulted start/end bounds and enforces a maximum span
 * to prevent unbounded administrative and analytics queries.
 */
export function resolveDateRange(params: {
  startDate?: string;
  endDate?: string;
  defaultDays?: number;
  maxDays?: number;
}): ResolvedDateRange {
  let start = params.startDate ? parseRangeBoundary(params.startDate, 'start') : undefined;
  let end = params.endDate ? parseRangeBoundary(params.endDate, 'end') : undefined;

  if (!start && !end && params.defaultDays !== undefined) {
    const now = new Date();
    end = now;
    const startUtc = new Date(now.getTime() - (params.defaultDays - 1) * DAY_MS);
    startUtc.setUTCHours(0, 0, 0, 0);
    start = startUtc;
  } else if (start && !end && params.defaultDays !== undefined) {
    const maxDays = params.maxDays ?? MAX_ANALYTICS_RANGE_DAYS;
    const candidateEnd = new Date(
      Math.min(Date.now(), start.getTime() + maxDays * DAY_MS - 1),
    );
    end = candidateEnd >= start ? candidateEnd : start;
  } else if (!start && end && params.defaultDays !== undefined) {
    const startUtc = new Date(end.getTime() - (params.defaultDays - 1) * DAY_MS);
    startUtc.setUTCHours(0, 0, 0, 0);
    start = startUtc;
  }

  if (start && end) {
    if (start > end) {
      throw new AppError(
        'startDate must be earlier than or equal to endDate',
        400,
        'INVALID_DATE_RANGE',
      );
    }

    if (params.maxDays !== undefined) {
      const spanMs = end.getTime() - start.getTime();
      if (spanMs > params.maxDays * DAY_MS) {
        throw new AppError(
          `Date range must not exceed ${params.maxDays} days`,
          400,
          'DATE_RANGE_TOO_LARGE',
        );
      }
    }
  }

  return { start, end };
}

export function toPrismaDateFilter(
  start?: Date,
  end?: Date,
): Prisma.DateTimeFilter | undefined {
  if (!start && !end) return undefined;
  return {
    ...(start ? { gte: start } : {}),
    ...(end ? { lte: end } : {}),
  };
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function buildPaginationMeta(
  page: number,
  limit: number,
  total: number,
): PaginationMeta {
  const safeLimit = Math.max(1, limit);
  return {
    page,
    limit: safeLimit,
    total,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}
