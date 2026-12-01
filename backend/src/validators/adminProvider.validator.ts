import { ProductType } from '@prisma/client';
import { z } from 'zod';
import {
  MAX_ADMIN_PAGE_LIMIT,
  optionalBooleanQuerySchema,
  sortOrderSchema,
} from '../utils/adminQuery.js';

function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const optionalUrlSchema = z
  .string()
  .trim()
  .url('Invalid website URL')
  .max(255)
  .refine(isHttpUrl, 'Website URL must use http or https')
  .nullable()
  .optional();

export const adminProviderIdParamSchema = z
  .object({
    providerId: z.string().uuid('Invalid provider ID'),
  })
  .strict();

export const adminListProvidersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    isActive: optionalBooleanQuerySchema,
    productType: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(ProductType))
      .optional(),
    search: z.string().trim().min(1).max(100).optional(),
    sortBy: z.enum(['createdAt', 'name', 'providerType']).default('createdAt'),
    sortOrder: sortOrderSchema,
  })
  .strict();

const providerBaseFields = {
  name: z.string().trim().min(2).max(100),
  websiteUrl: optionalUrlSchema,
  providerType: z.string().trim().min(2).max(60),
  description: z.string().trim().min(1).max(1000).nullable().optional(),
  supportedProductTypes: z.array(z.nativeEnum(ProductType)).max(4).optional(),
  availableRegions: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid contact email')
    .max(254)
    .nullable()
    .optional(),
  contactPhone: z.string().trim().min(5).max(30).nullable().optional(),
  accountReference: z.string().trim().min(1).max(120).nullable().optional(),
  internalNotes: z.string().trim().min(1).max(2000).nullable().optional(),
};

export const adminCreateProviderSchema = z
  .object({
    ...providerBaseFields,
    supportedProductTypes: providerBaseFields.supportedProductTypes.default([]),
    availableRegions: providerBaseFields.availableRegions.default([]),
    isActive: z.boolean().default(true),
  })
  .strict();

export const adminUpdateProviderSchema = z
  .object({
    name: providerBaseFields.name.optional(),
    websiteUrl: providerBaseFields.websiteUrl,
    providerType: providerBaseFields.providerType.optional(),
    description: providerBaseFields.description,
    supportedProductTypes: providerBaseFields.supportedProductTypes,
    availableRegions: providerBaseFields.availableRegions,
    contactEmail: providerBaseFields.contactEmail,
    contactPhone: providerBaseFields.contactPhone,
    accountReference: providerBaseFields.accountReference,
    internalNotes: providerBaseFields.internalNotes,
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one provider field must be provided',
  });

export const adminUpdateProviderStatusSchema = z
  .object({
    isActive: z.boolean(),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();
