import { OrderStatus, PaymentStatus, ServerStatus, UserStatus } from '@prisma/client';
import { z } from 'zod';
import {
  MAX_ADMIN_PAGE_LIMIT,
  optionalBooleanQuerySchema,
  optionalIsoDateSchema,
  sortOrderSchema,
} from '../utils/adminQuery.js';

export const customerIdParamSchema = z
  .object({
    customerId: z.string().uuid('Invalid customer ID'),
  })
  .strict();

export const adminListCustomersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    search: z.string().trim().min(1).max(100).optional(),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(UserStatus))
      .optional(),
    emailVerified: optionalBooleanQuerySchema,
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    sortBy: z
      .enum(['createdAt', 'fullName', 'email', 'lastLoginAt'])
      .default('createdAt'),
    sortOrder: sortOrderSchema,
  })
  .strict();

export const adminCustomerOrdersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(OrderStatus))
      .optional(),
    sortOrder: sortOrderSchema,
  })
  .strict();

export const adminCustomerPaymentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(PaymentStatus))
      .optional(),
    sortOrder: sortOrderSchema,
  })
  .strict();

export const adminCustomerServersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(ServerStatus))
      .optional(),
    sortOrder: sortOrderSchema,
  })
  .strict();

export const adminUpdateCustomerStatusSchema = z
  .object({
    status: z.enum([UserStatus.ACTIVE, UserStatus.SUSPENDED, UserStatus.DISABLED]),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();
