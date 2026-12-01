import { BillingCycle, OrderStatus, ProductType } from '@prisma/client';
import { z } from 'zod';
import {
  MAX_ADMIN_PAGE_LIMIT,
  optionalIsoDateSchema,
  sortOrderSchema,
} from '../utils/adminQuery.js';

export const adminOrderIdParamSchema = z
  .object({
    orderId: z.string().uuid('Invalid order ID'),
  })
  .strict();

export const adminListOrdersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    search: z.string().trim().min(1).max(100).optional(),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(OrderStatus))
      .optional(),
    productType: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(ProductType))
      .optional(),
    billingCycle: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(BillingCycle))
      .optional(),
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    sortBy: z
      .enum(['createdAt', 'totalPaise', 'status', 'orderNumber'])
      .default('createdAt'),
    sortOrder: sortOrderSchema,
  })
  .strict();

export const adminOrdersSummaryQuerySchema = z
  .object({
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
  })
  .strict();

export const adminAwaitingProvisioningQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    sortOrder: z.enum(['asc', 'desc']).default('asc'),
  })
  .strict();
