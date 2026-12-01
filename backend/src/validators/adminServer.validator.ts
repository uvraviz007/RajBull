import { ProductType, ServerStatus } from '@prisma/client';
import { z } from 'zod';
import {
  MAX_ADMIN_PAGE_LIMIT,
  optionalIsoDateSchema,
  sortOrderSchema,
} from '../utils/adminQuery.js';

export const adminServerIdParamSchema = z
  .object({
    serverId: z.string().uuid('Invalid server ID'),
  })
  .strict();

export const adminListServersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(ServerStatus))
      .optional(),
    productType: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(ProductType))
      .optional(),
    providerId: z.string().uuid('Invalid provider ID').optional(),
    customerId: z.string().uuid('Invalid customer ID').optional(),
    search: z.string().trim().min(1).max(100).optional(),
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    sortBy: z
      .enum(['createdAt', 'hostname', 'provisionedAt', 'status'])
      .default('createdAt'),
    sortOrder: sortOrderSchema,
  })
  .strict();
