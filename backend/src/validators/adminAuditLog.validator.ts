import { z } from 'zod';
import {
  MAX_ADMIN_PAGE_LIMIT,
  optionalIsoDateSchema,
  sortOrderSchema,
} from '../utils/adminQuery.js';

export const adminActivityLogIdParamSchema = z
  .object({
    logId: z.string().uuid('Invalid activity log ID'),
  })
  .strict();

export const adminListActivityLogsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    action: z.string().trim().min(1).max(100).optional(),
    actorUserId: z.string().uuid('Invalid actor user ID').optional(),
    resourceType: z.string().trim().min(1).max(80).optional(),
    resourceId: z.string().trim().min(1).max(120).optional(),
    requestId: z.string().trim().min(1).max(64).optional(),
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    sortOrder: sortOrderSchema,
  })
  .strict();
