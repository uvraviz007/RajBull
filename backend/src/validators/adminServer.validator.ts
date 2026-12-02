import {
  ConnectionProtocol,
  MonitoringStatus,
  ProductType,
  ServerStatus,
  VpsAuthenticationMethod,
} from '@prisma/client';
import { z } from 'zod';
import {
  MAX_ADMIN_PAGE_LIMIT,
  optionalIsoDateSchema,
  sortOrderSchema,
} from '../utils/adminQuery.js';
import {
  hostnameSchema,
  initialPasswordSchema,
  ipv4Schema,
  ipv6Schema,
  sshPublicKeySchema,
  USERNAME_REGEX,
} from './adminProvisioning.validator.js';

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

export const adminUpdateServerBodySchema = z
  .object({
    displayName: z.string().trim().min(2).max(120).nullable().optional(),
    hostname: hostnameSchema.optional(),
    region: z.string().trim().min(2).max(100).optional(),
    providerId: z.string().uuid('Invalid provider ID').optional(),
    providerServerId: z.string().trim().min(1).max(128).optional(),
    ipv4Address: ipv4Schema.optional(),
    ipv6Address: ipv6Schema.nullable().optional(),
    additionalIpv4Addresses: z.array(ipv4Schema).max(10).optional(),
    additionalIpv6Addresses: z.array(ipv6Schema).max(10).optional(),
    connectionProtocol: z.nativeEnum(ConnectionProtocol).optional(),
    connectionPort: z.coerce.number().int().min(1).max(65535).optional(),
    monitoringStatus: z.nativeEnum(MonitoringStatus).optional(),
    internalNotes: z.string().trim().max(2000).nullable().optional(),
    providerCostPaise: z.coerce.number().int().min(0).max(100_000_000).nullable().optional(),
    authenticationMethod: z.nativeEnum(VpsAuthenticationMethod).optional(),
    username: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(USERNAME_REGEX, 'Username contains invalid characters')
      .optional(),
    initialPassword: initialPasswordSchema.optional(),
    sshPublicKey: sshPublicKeySchema.nullable().optional(),
    credentialExpiresAt: z.string().datetime({ offset: true }).nullable().optional(),
    credentialReplacementConfirmed: z.boolean().optional(),
  })
  .strict()
  .superRefine((body, ctx) => {
    const keys = Object.keys(body).filter(
      (k) => k !== 'credentialReplacementConfirmed',
    );
    if (keys.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one updatable field must be provided',
      });
    }

    const rotatesCredential =
      body.initialPassword !== undefined ||
      body.sshPublicKey !== undefined ||
      body.authenticationMethod !== undefined ||
      body.username !== undefined;

    if (rotatesCredential && body.credentialReplacementConfirmed !== true) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['credentialReplacementConfirmed'],
        message:
          'credentialReplacementConfirmed must be true when modifying server access credentials',
      });
    }

    if (
      body.authenticationMethod === VpsAuthenticationMethod.PASSWORD &&
      body.initialPassword === undefined &&
      rotatesCredential
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['initialPassword'],
        message: 'initialPassword is required when switching credential to PASSWORD',
      });
    }

    if (
      body.authenticationMethod === VpsAuthenticationMethod.PASSWORD_AND_SSH_KEY &&
      (!body.initialPassword || !body.sshPublicKey)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['authenticationMethod'],
        message:
          'Both initialPassword and sshPublicKey are required when setting PASSWORD_AND_SSH_KEY',
      });
    }

    if (body.credentialExpiresAt) {
      const parsed = new Date(body.credentialExpiresAt);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['credentialExpiresAt'],
          message: 'credentialExpiresAt must be a valid future ISO timestamp',
        });
      }
    }
  });

export const adminPatchServerStatusBodySchema = z
  .object({
    status: z.nativeEnum(ServerStatus),
    reason: z
      .string()
      .trim()
      .min(5, 'A lifecycle reason of at least 5 characters is required')
      .max(500, 'Lifecycle reason must not exceed 500 characters'),
    infrastructureConfirmed: z.boolean().optional().default(false),
  })
  .strict();
