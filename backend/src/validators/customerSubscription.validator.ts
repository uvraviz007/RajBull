import { BillingCycle, SubscriptionStatus } from '@prisma/client';
import { z } from 'zod';
import { MAX_ADMIN_PAGE_LIMIT, sortOrderSchema } from '../utils/adminQuery.js';

export const customerSubscriptionIdParamSchema = z
  .object({
    subscriptionId: z.string().uuid('Invalid subscription ID'),
  })
  .strict();

export const customerListSubscriptionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(SubscriptionStatus))
      .optional(),
    billingCycle: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(BillingCycle))
      .optional(),
    sortBy: z
      .enum(['createdAt', 'currentPeriodEnd', 'nextRenewalDate', 'renewalPricePaise'])
      .default('createdAt'),
    sortOrder: sortOrderSchema,
  })
  .strict();
