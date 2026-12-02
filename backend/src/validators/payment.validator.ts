import { PaymentStatus } from '@prisma/client';
import { z } from 'zod';
import { optionalIsoDateSchema } from '../utils/adminQuery.js';

export const createPaymentOrderSchema = z
  .object({
    orderId: z.string().uuid('Invalid internal order ID'),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  })
  .strict();

export const verifyPaymentSchema = z
  .object({
    orderId: z.string().uuid('Invalid internal order ID'),
    razorpayOrderId: z
      .string()
      .trim()
      .min(6)
      .max(80)
      .regex(/^order_[A-Za-z0-9_-]+$/, 'Invalid Razorpay order ID format'),
    razorpayPaymentId: z
      .string()
      .trim()
      .min(6)
      .max(80)
      .regex(/^pay_[A-Za-z0-9_-]+$/, 'Invalid Razorpay payment ID format'),
    razorpaySignature: z
      .string()
      .trim()
      .regex(/^[a-fA-F0-9]{64}$/, 'Invalid Razorpay signature format'),
  })
  .strict();

export const paymentIdParamSchema = z
  .object({
    paymentId: z.string().uuid('Invalid payment ID'),
  })
  .strict();

export const orderIdParamForPaymentsSchema = z
  .object({
    orderId: z.string().uuid('Invalid order ID'),
  })
  .strict();

export const listCustomerPaymentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(PaymentStatus))
      .optional(),
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const adminListPaymentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.nativeEnum(PaymentStatus))
      .optional(),
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    customerId: z.string().uuid('Invalid customer ID').optional(),
    orderNumber: z.string().trim().min(1).max(60).optional(),
    search: z.string().trim().min(1).max(100).optional(),
    needsReconciliation: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),
  })
  .strict();

export const adminPaymentSummaryQuerySchema = z
  .object({
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
  })
  .strict();
