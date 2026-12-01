import { z } from 'zod';
import { optionalIsoDateSchema } from '../utils/adminQuery.js';

export const analyticsGranularitySchema = z
  .enum(['daily', 'weekly', 'monthly'])
  .default('daily');

export const adminAnalyticsRangeQuerySchema = z
  .object({
    granularity: analyticsGranularitySchema,
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
  })
  .strict();

export const adminPlanAnalyticsQuerySchema = z
  .object({
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
