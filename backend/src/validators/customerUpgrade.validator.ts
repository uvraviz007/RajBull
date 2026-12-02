import { BillingCycle } from '@prisma/client';
import { z } from 'zod';

export const customerUpgradeQuoteSchema = z
  .object({
    targetPlanId: z.string().uuid('Invalid target plan ID').optional(),
    targetPlanSlug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]+$/, 'Invalid target plan slug')
      .optional(),
    billingCycle: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(BillingCycle))
      .optional(),
  })
  .strict()
  .refine((data) => Boolean(data.targetPlanId || data.targetPlanSlug), {
    message: 'Either targetPlanId or targetPlanSlug is required',
  });
