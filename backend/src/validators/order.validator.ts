import { BillingCycle, OrderStatus } from '@prisma/client';
import { z } from 'zod';

const HOSTNAME_REGEX =
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

const optionalHostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(253, 'Hostname must not exceed 253 characters')
  .refine(
    (val) => val.length === 0 || HOSTNAME_REGEX.test(val),
    'Hostname must contain only lowercase letters, numbers, hyphens, and dots',
  )
  .transform((val) => (val.length === 0 ? undefined : val))
  .optional();

export const orderQuoteSchema = z
  .object({
    planId: z.string().uuid('Invalid plan ID').optional(),
    planSlug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]+$/, 'Invalid plan slug')
      .optional(),
    operatingSystemId: z.string().uuid('Invalid operating system ID'),
    billingCycle: z.nativeEnum(BillingCycle),
    quantity: z.number().int().min(1).max(10).default(1),
    hostname: optionalHostnameSchema,
  })
  .strict()
  .refine((data) => Boolean(data.planId || data.planSlug), {
    message: 'Either planId or planSlug is required',
  });

export const createOrderSchema = z
  .object({
    planId: z.string().uuid('Invalid plan ID').optional(),
    planSlug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]+$/, 'Invalid plan slug')
      .optional(),
    operatingSystemId: z.string().uuid('Invalid operating system ID'),
    billingCycle: z.nativeEnum(BillingCycle),
    quantity: z.number().int().min(1).max(10).default(1),
    hostname: optionalHostnameSchema,
    expectedTotalPaise: z.number().int().min(0).optional(),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  })
  .strict()
  .refine((data) => Boolean(data.planId || data.planSlug), {
    message: 'Either planId or planSlug is required',
  });

export const orderIdParamSchema = z
  .object({
    id: z.string().uuid('Invalid order ID'),
  })
  .strict();

export const listOrdersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(OrderStatus))
      .optional(),
  })
  .strict();
