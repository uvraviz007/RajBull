import {
  BillingCycle,
  PlanAvailabilityStatus,
  ProductType,
  StorageType,
} from '@prisma/client';
import { z } from 'zod';

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens');

const optionalBooleanQuery = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === 'true'));

const categoryQuerySchema = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.nativeEnum(ProductType))
  .optional();

const availabilityQuerySchema = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.nativeEnum(PlanAvailabilityStatus))
  .optional();

const billingCycleQuerySchema = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.nativeEnum(BillingCycle))
  .default(BillingCycle.MONTHLY);

export const publicPlanQuerySchema = z
  .object({
    category: categoryQuerySchema,
    availability: availabilityQuerySchema,
    featured: optionalBooleanQuery,
    minCpu: z.coerce.number().int().positive().max(128).optional(),
    maxCpu: z.coerce.number().int().positive().max(128).optional(),
    minRamMb: z.coerce.number().int().positive().optional(),
    maxRamMb: z.coerce.number().int().positive().optional(),
    minPricePaise: z.coerce.number().int().min(0).optional(),
    maxPricePaise: z.coerce.number().int().min(0).optional(),
    billingCycle: billingCycleQuerySchema,
    sortBy: z
      .enum(['displayOrder', 'price', 'cpu', 'ram', 'storage'])
      .default('displayOrder'),
    sortOrder: z.enum(['asc', 'desc']).default('asc'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const adminPlanQuerySchema = z
  .object({
    category: categoryQuerySchema,
    isActive: optionalBooleanQuery,
    availability: availabilityQuerySchema,
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const planSlugParamSchema = z
  .object({
    slug: slugSchema,
  })
  .strict();

export const planIdParamSchema = z
  .object({
    id: z.string().uuid('Invalid plan ID'),
  })
  .strict();

const planPriceInputSchema = z
  .object({
    billingCycle: z.nativeEnum(BillingCycle),
    amountPaise: z.number().int().min(0),
    discountPaise: z.number().int().min(0).default(0),
    currency: z.literal('INR').default('INR'),
    isActive: z.boolean().default(true),
  })
  .strict()
  .refine((p) => p.discountPaise <= p.amountPaise, {
    path: ['discountPaise'],
    message: 'discountPaise cannot exceed amountPaise',
  });

export const adminCreatePlanSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    slug: slugSchema,
    description: z.string().trim().max(500).optional(),
    productType: z.nativeEnum(ProductType),
    cpuCores: z.number().int().positive().max(256),
    ramMB: z.number().int().positive().max(2097152),
    storageGB: z.number().int().positive().max(102400),
    storageType: z.nativeEnum(StorageType),
    bandwidthLimitGB: z.number().int().positive().max(1048576),
    networkSpeedMbps: z.number().int().positive().max(100000),
    ipv4Count: z.number().int().positive().max(64).default(1),
    features: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
    isActive: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
    availabilityStatus: z
      .nativeEnum(PlanAvailabilityStatus)
      .default(PlanAvailabilityStatus.AVAILABLE),
    displayOrder: z.number().int().min(0).max(10000).default(0),
    prices: z
      .array(planPriceInputSchema)
      .min(1, 'At least one billing cycle price is required')
      .refine(
        (items) => new Set(items.map((i) => i.billingCycle)).size === items.length,
        'Duplicate billing cycles are not allowed',
      ),
    operatingSystemIds: z
      .array(z.string().uuid())
      .min(1, 'At least one compatible operating system is required'),
  })
  .strict();

export const adminUpdatePlanSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    productType: z.nativeEnum(ProductType).optional(),
    cpuCores: z.number().int().positive().max(256).optional(),
    ramMB: z.number().int().positive().max(2097152).optional(),
    storageGB: z.number().int().positive().max(102400).optional(),
    storageType: z.nativeEnum(StorageType).optional(),
    bandwidthLimitGB: z.number().int().positive().max(1048576).optional(),
    networkSpeedMbps: z.number().int().positive().max(100000).optional(),
    ipv4Count: z.number().int().positive().max(64).optional(),
    features: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
    isActive: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    availabilityStatus: z.nativeEnum(PlanAvailabilityStatus).optional(),
    displayOrder: z.number().int().min(0).max(10000).optional(),
    prices: z
      .array(planPriceInputSchema)
      .min(1)
      .refine(
        (items) => new Set(items.map((i) => i.billingCycle)).size === items.length,
        'Duplicate billing cycles are not allowed',
      )
      .optional(),
    operatingSystemIds: z.array(z.string().uuid()).min(1).optional(),
  })
  .strict();

export const adminUpdatePlanStatusSchema = z
  .object({
    isActive: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    availabilityStatus: z.nativeEnum(PlanAvailabilityStatus).optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.isActive !== undefined ||
      d.isFeatured !== undefined ||
      d.availabilityStatus !== undefined,
    'Provide at least one status field to update',
  );
