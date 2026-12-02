import { InvoiceStatus } from '@prisma/client';
import { z } from 'zod';
import {
  MAX_ADMIN_PAGE_LIMIT,
  optionalIsoDateSchema,
  sortOrderSchema,
} from '../utils/adminQuery.js';

export const customerInvoiceIdParamSchema = z
  .object({
    invoiceId: z.string().uuid('Invalid invoice ID'),
  })
  .strict();

export const customerListInvoicesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(InvoiceStatus))
      .optional(),
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    sortBy: z
      .enum(['createdAt', 'issuedAt', 'totalPaise', 'invoiceNumber'])
      .default('createdAt'),
    sortOrder: sortOrderSchema,
  })
  .strict();
