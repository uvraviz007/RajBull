import type { Request, Response } from 'express';
import {
  createCustomerPaymentOrder,
  getCustomerPaymentById,
  listCustomerOrderPayments,
  listCustomerPayments,
  verifyCustomerRazorpayPayment,
} from '../services/payment.service.js';
import { AppError } from '../utils/AppError.js';
import {
  createPaymentOrderSchema,
  listCustomerPaymentsQuerySchema,
  orderIdParamForPaymentsSchema,
  paymentIdParamSchema,
  verifyPaymentSchema,
} from '../validators/payment.validator.js';

function getCustomerUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

function resolveOptionalIdempotencyKey(
  req: Request,
  bodyKey?: string,
): string | undefined {
  const headerKey = req.get('Idempotency-Key')?.trim();
  const resolved = headerKey || bodyKey?.trim();
  if (!resolved) return undefined;
  if (resolved.length < 8 || resolved.length > 128) {
    throw new AppError(
      'Idempotency-Key must be between 8 and 128 characters',
      400,
      'INVALID_IDEMPOTENCY_KEY',
    );
  }
  return resolved;
}

export async function createPaymentOrder(req: Request, res: Response): Promise<void> {
  const userId = getCustomerUserId(req);
  const parsed = createPaymentOrderSchema.parse(req.body);
  const idempotencyKey = resolveOptionalIdempotencyKey(req, parsed.idempotencyKey);

  const result = await createCustomerPaymentOrder({
    userId,
    orderId: parsed.orderId,
    idempotencyKey,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(result.reused ? 200 : 201).json({
    success: true,
    message: result.reused
      ? 'Existing eligible Razorpay payment order reused'
      : 'Razorpay payment order created successfully',
    data: {
      ...result.payment,
      reused: result.reused,
    },
  });
}

export async function verifyPayment(req: Request, res: Response): Promise<void> {
  const userId = getCustomerUserId(req);
  const parsed = verifyPaymentSchema.parse(req.body);

  const result = await verifyCustomerRazorpayPayment({
    userId,
    orderId: parsed.orderId,
    razorpayOrderId: parsed.razorpayOrderId,
    razorpayPaymentId: parsed.razorpayPaymentId,
    razorpaySignature: parsed.razorpaySignature,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: result.reconciliationRequired
      ? 'Payment captured at gateway, but order requires manual owner reconciliation'
      : result.verified
        ? 'Payment verified and captured; order is now awaiting manual VPS provisioning'
        : 'Payment is authorized and awaiting capture confirmation from gateway',
    data: result,
  });
}

export async function listMyPayments(req: Request, res: Response): Promise<void> {
  const userId = getCustomerUserId(req);
  const query = listCustomerPaymentsQuerySchema.parse(req.query);
  const result = await listCustomerPayments({
    userId,
    page: query.page,
    limit: query.limit,
    status: query.status,
    startDate: query.startDate,
    endDate: query.endDate,
    sortOrder: query.sortOrder,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer payments retrieved successfully',
    data: result,
  });
}

export async function getMyPaymentDetail(req: Request, res: Response): Promise<void> {
  const userId = getCustomerUserId(req);
  const { paymentId } = paymentIdParamSchema.parse(req.params);
  const payment = await getCustomerPaymentById({ userId, paymentId });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Payment details retrieved successfully',
    data: { payment },
  });
}

export async function getPaymentsForOrder(req: Request, res: Response): Promise<void> {
  const userId = getCustomerUserId(req);
  const { orderId } = orderIdParamForPaymentsSchema.parse(req.params);
  const payments = await listCustomerOrderPayments({ userId, orderId });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Order payment attempts retrieved successfully',
    data: { payments },
  });
}
