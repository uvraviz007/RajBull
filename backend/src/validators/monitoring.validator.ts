import {
  MonitoringAlertSeverity,
  MonitoringAlertStatus,
  MonitoringAlertType,
  MonitoringHealthState,
  MonitoringSource,
  ServerStatus,
} from '@prisma/client';
import { z } from 'zod';
import { optionalIsoDateSchema } from '../utils/adminQuery.js';

const MAX_POSTGRES_BIGINT = 9223372036854775807n;

function parseNonNegativeBigInt(val: unknown): bigint | typeof z.NEVER {
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || !Number.isInteger(val) || val < 0 || val > Number.MAX_SAFE_INTEGER) {
      return z.NEVER;
    }
    return BigInt(val);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!/^\d{1,19}$/.test(trimmed)) {
      return z.NEVER;
    }
    const parsed = BigInt(trimmed);
    if (parsed < 0n || parsed > MAX_POSTGRES_BIGINT) {
      return z.NEVER;
    }
    return parsed;
  }
  if (typeof val === 'bigint') {
    if (val < 0n || val > MAX_POSTGRES_BIGINT) {
      return z.NEVER;
    }
    return val;
  }
  return z.NEVER;
}

const nonNegativeBigIntSchema = z.unknown().transform((val, ctx) => {
  const parsed = parseNonNegativeBigInt(val);
  if (parsed === z.NEVER) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Must be a non-negative integer byte/second value within 64-bit bounds',
    });
    return z.NEVER;
  }
  return parsed;
});

const positiveBigIntSchema = nonNegativeBigIntSchema.refine(
  (val) => val > 0n,
  'Value must be greater than zero',
);

const extraMetricsValueSchema = z.union([
  z.number().finite(),
  z.string().trim().max(128),
  z.boolean(),
  z.null(),
]);

const extraMetricsSchema = z
  .record(z.string().trim().min(1).max(64), extraMetricsValueSchema)
  .refine((obj) => Object.keys(obj).length <= 20, 'extraMetrics cannot exceed 20 keys')
  .refine(
    (obj) => Buffer.byteLength(JSON.stringify(obj), 'utf8') <= 2048,
    'extraMetrics payload too large',
  )
  .optional();

export const serverIdParamSchema = z.object({
  serverId: z.string().uuid('Valid serverId UUID is required'),
});

export const alertIdParamSchema = z.object({
  alertId: z.string().uuid('Valid alertId UUID is required'),
});

export const ingestMetricsBodySchema = z
  .object({
    reportId: z
      .string()
      .trim()
      .min(4, 'reportId must be at least 4 characters')
      .max(128, 'reportId cannot exceed 128 characters')
      .regex(/^[A-Za-z0-9._:-]+$/, 'reportId contains invalid characters'),
    observedAt: z.string().trim().datetime({ offset: true, message: 'observedAt must be ISO-8601 UTC/offset timestamp' }),
    bootId: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .regex(/^[A-Za-z0-9._:-]+$/)
      .optional(),
    cpuUsagePercent: z.number().finite().min(0).max(100),
    memoryUsedBytes: nonNegativeBigIntSchema,
    memoryTotalBytes: positiveBigIntSchema,
    diskUsedBytes: nonNegativeBigIntSchema,
    diskTotalBytes: positiveBigIntSchema,
    networkRxBytes: nonNegativeBigIntSchema,
    networkTxBytes: nonNegativeBigIntSchema,
    uptimeSeconds: nonNegativeBigIntSchema.optional(),
    loadAverage1m: z.number().finite().min(0).max(10000).optional(),
    loadAverage5m: z.number().finite().min(0).max(10000).optional(),
    loadAverage15m: z.number().finite().min(0).max(10000).optional(),
    extraMetrics: extraMetricsSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.memoryUsedBytes > data.memoryTotalBytes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['memoryUsedBytes'],
        message: 'memoryUsedBytes cannot exceed memoryTotalBytes',
      });
    }
    if (data.diskUsedBytes > data.diskTotalBytes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['diskUsedBytes'],
        message: 'diskUsedBytes cannot exceed diskTotalBytes',
      });
    }
  });

export const enableMonitoringBodySchema = z
  .object({
    source: z.nativeEnum(MonitoringSource).default(MonitoringSource.LIGHTWEIGHT_AGENT),
    reportingIntervalSeconds: z.number().int().min(10).max(3600).optional(),
    staleThresholdSeconds: z.number().int().min(60).max(86400).optional(),
    unreachableThresholdSeconds: z.number().int().min(120).max(604800).optional(),
    bandwidthLimitGB: z.number().int().positive().max(1000000).nullable().optional(),
    expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const interval = data.reportingIntervalSeconds ?? 60;
    const stale = data.staleThresholdSeconds ?? 300;
    const unreachable = data.unreachableThresholdSeconds ?? 900;
    if (stale < interval) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['staleThresholdSeconds'],
        message: 'staleThresholdSeconds must be >= reportingIntervalSeconds',
      });
    }
    if (unreachable < stale) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['unreachableThresholdSeconds'],
        message: 'unreachableThresholdSeconds must be >= staleThresholdSeconds',
      });
    }
  });

export const rotateMonitoringTokenBodySchema = z
  .object({
    reason: z.string().trim().min(3).max(255).optional(),
    expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
  })
  .strict();

export const disableMonitoringBodySchema = z
  .object({
    reason: z.string().trim().min(3).max(255).optional(),
  })
  .strict();

export const metricHistoryQuerySchema = z.object({
  range: z.enum(['1h', '6h', '24h', '7d', '30d', '90d']).optional(),
  resolution: z.enum(['raw', '5m', '1h', '1d']).optional(),
  startDate: optionalIsoDateSchema,
  endDate: optionalIsoDateSchema,
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export const alertsQuerySchema = z.object({
  status: z.nativeEnum(MonitoringAlertStatus).optional(),
  severity: z.nativeEnum(MonitoringAlertSeverity).optional(),
  alertType: z.nativeEnum(MonitoringAlertType).optional(),
  serverId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const acknowledgeAlertBodySchema = z
  .object({
    note: z.string().trim().min(2).max(500).optional(),
  })
  .strict();

export const adminFleetMonitoringQuerySchema = z.object({
  state: z.nativeEnum(MonitoringHealthState).optional(),
  serverStatus: z.nativeEnum(ServerStatus).optional(),
  providerId: z.string().uuid().optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const adminOverviewAlertsQuerySchema = z.object({
  status: z.nativeEnum(MonitoringAlertStatus).optional(),
  severity: z.nativeEnum(MonitoringAlertSeverity).optional(),
  alertType: z.nativeEnum(MonitoringAlertType).optional(),
  serverId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
