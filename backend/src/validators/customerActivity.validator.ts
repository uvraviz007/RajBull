import { z } from 'zod';
import { CUSTOMER_VISIBLE_ACTIVITY_ACTIONS } from '../services/customerActivity.service.js';
import {
  MAX_ADMIN_PAGE_LIMIT,
  optionalIsoDateSchema,
  sortOrderSchema,
} from '../utils/adminQuery.js';

export const customerListActivityQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    action: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.enum(CUSTOMER_VISIBLE_ACTIVITY_ACTIONS))
      .optional(),
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    sortOrder: sortOrderSchema,
  })
  .strict();
