import { isIP } from 'node:net';
import {
  ConnectionProtocol,
  OrderStatus,
  ProductType,
  VpsAuthenticationMethod,
} from '@prisma/client';
import { z } from 'zod';
import {
  MAX_ADMIN_PAGE_LIMIT,
  optionalIsoDateSchema,
  sortOrderSchema,
} from '../utils/adminQuery.js';

export const HOSTNAME_REGEX =
  /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

export const USERNAME_REGEX = /^[a-zA-Z0-9._\\-]{1,64}$/;

export const SSH_PUBLIC_KEY_REGEX =
  /^(ssh-rsa|ssh-ed25519|ecdsa-sha2-nistp256|ecdsa-sha2-nistp384|ecdsa-sha2-nistp521|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com)\s+[A-Za-z0-9+/=]+(?:\s+.*)?$/;

export const ipv4Schema = z
  .string()
  .trim()
  .refine((val) => isIP(val) === 4, 'Invalid IPv4 address');

export const ipv6Schema = z
  .string()
  .trim()
  .refine((val) => isIP(val) === 6, 'Invalid IPv6 address');

export const hostnameSchema = z
  .string()
  .trim()
  .min(3, 'Hostname must be at least 3 characters')
  .max(253, 'Hostname must not exceed 253 characters')
  .regex(HOSTNAME_REGEX, 'Hostname must be a valid DNS hostname');

export const sshPublicKeySchema = z
  .string()
  .trim()
  .min(20, 'SSH public key is too short')
  .max(4096, 'SSH public key must not exceed 4096 characters')
  .regex(SSH_PUBLIC_KEY_REGEX, 'SSH public key must use a supported OpenSSH format');

export const initialPasswordSchema = z
  .string()
  .min(12, 'Initial VPS password must be at least 12 characters')
  .max(128, 'Initial VPS password must not exceed 128 characters')
  .refine((val) => !/^\s+$/.test(val), 'Initial VPS password cannot be blank whitespace');

export const adminProvisioningOrderIdParamSchema = z
  .object({
    orderId: z.string().uuid('Invalid order ID'),
  })
  .strict();

export const adminProvisioningQueueQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE_LIMIT).default(20),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(
        z.enum([
          OrderStatus.AWAITING_PROVISIONING,
          OrderStatus.PROVISIONING,
          OrderStatus.FAILED,
        ]),
      )
      .optional(),
    productType: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(ProductType))
      .optional(),
    search: z.string().trim().min(1).max(100).optional(),
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    sortBy: z.enum(['createdAt', 'totalPaise', 'status']).default('createdAt'),
    sortOrder: sortOrderSchema,
  })
  .strict();

export const provisionServerUnitSchema = z
  .object({
    orderItemId: z.string().uuid('Invalid order item ID').optional(),
    unitIndex: z.coerce.number().int().min(1).max(100).optional(),
    providerId: z.string().uuid('Invalid provider ID'),
    providerServerId: z
      .string()
      .trim()
      .min(1, 'Provider server reference is required')
      .max(128, 'Provider server reference must not exceed 128 characters'),
    region: z
      .string()
      .trim()
      .min(2, 'Region must be at least 2 characters')
      .max(100, 'Region must not exceed 100 characters'),
    displayName: z
      .string()
      .trim()
      .min(2, 'Display name must be at least 2 characters')
      .max(120, 'Display name must not exceed 120 characters')
      .optional(),
    hostname: hostnameSchema,
    ipv4Address: ipv4Schema,
    ipv6Address: ipv6Schema.nullable().optional(),
    additionalIpv4Addresses: z.array(ipv4Schema).max(10).optional().default([]),
    additionalIpv6Addresses: z.array(ipv6Schema).max(10).optional().default([]),
    connectionProtocol: z.nativeEnum(ConnectionProtocol).optional(),
    connectionPort: z.coerce.number().int().min(1).max(65535).optional(),
    authenticationMethod: z
      .nativeEnum(VpsAuthenticationMethod)
      .default(VpsAuthenticationMethod.PASSWORD),
    username: z
      .string()
      .trim()
      .min(1, 'Username is required')
      .max(64, 'Username must not exceed 64 characters')
      .regex(USERNAME_REGEX, 'Username contains invalid characters'),
    initialPassword: initialPasswordSchema.optional(),
    sshPublicKey: sshPublicKeySchema.optional(),
    credentialExpiresAt: z.string().datetime({ offset: true }).optional(),
    internalNotes: z.string().trim().max(2000).optional(),
    providerCostPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
  })
  .strict()
  .superRefine((unit, ctx) => {
    if (
      (unit.authenticationMethod === VpsAuthenticationMethod.PASSWORD ||
        unit.authenticationMethod === VpsAuthenticationMethod.PASSWORD_AND_SSH_KEY) &&
      !unit.initialPassword
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['initialPassword'],
        message: 'initialPassword is required when password authentication is enabled',
      });
    }

    if (
      (unit.authenticationMethod === VpsAuthenticationMethod.SSH_KEY ||
        unit.authenticationMethod === VpsAuthenticationMethod.PASSWORD_AND_SSH_KEY) &&
      !unit.sshPublicKey
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sshPublicKey'],
        message: 'sshPublicKey is required when SSH key authentication is enabled',
      });
    }

    if (unit.additionalIpv4Addresses.includes(unit.ipv4Address)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['additionalIpv4Addresses'],
        message: 'additionalIpv4Addresses must not duplicate primary ipv4Address',
      });
    }

    if (unit.ipv6Address && unit.additionalIpv6Addresses.includes(unit.ipv6Address)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['additionalIpv6Addresses'],
        message: 'additionalIpv6Addresses must not duplicate primary ipv6Address',
      });
    }

    if (unit.credentialExpiresAt) {
      const expiresAt = new Date(unit.credentialExpiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['credentialExpiresAt'],
          message: 'credentialExpiresAt must be a valid future ISO timestamp',
        });
      }
    }
  });

export type ProvisionServerUnitInput = z.infer<typeof provisionServerUnitSchema>;

export const adminProvisionOrderBodySchema = z.union([
  z
    .object({
      activatedAt: z.string().datetime({ offset: true }).optional(),
      notes: z.string().trim().max(2000).optional(),
      servers: z
        .array(provisionServerUnitSchema)
        .min(1, 'At least one server payload must be provided')
        .max(25, 'Cannot provision more than 25 units in a single request'),
    })
    .strict(),
  provisionServerUnitSchema.and(
    z
      .object({
        activatedAt: z.string().datetime({ offset: true }).optional(),
        notes: z.string().trim().max(2000).optional(),
      })
      .strict()
      .partial(),
  ),
]);

export const adminProvisioningFailureBodySchema = z
  .object({
    failureCode: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[A-Z0-9_]+$/, 'failureCode must contain uppercase letters, digits, or underscores')
      .default('PROVISIONING_FAILED'),
    failureReason: z
      .string()
      .trim()
      .min(5, 'failureReason must be at least 5 characters')
      .max(500, 'failureReason must not exceed 500 characters'),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export const adminProvisioningRetryBodySchema = z
  .object({
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();
