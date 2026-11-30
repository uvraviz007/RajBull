import type { Request, Response } from 'express';
import {
  cancelCustomerOrder,
  createCustomerOrder,
  getCustomerOrderById,
  getOrderQuote,
  listCustomerOrders,
} from '../services/order.service.js';
import { AppError } from '../utils/AppError.js';
import {
  createOrderSchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
  orderQuoteSchema,
} from '../validators/order.validator.js';

function getAuthenticatedUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

function resolveIdempotencyKey(req: Request, bodyKey?: string): string {
  const headerKey = req.get('Idempotency-Key')?.trim();
  const resolved = headerKey || bodyKey?.trim();
  if (!resolved || resolved.length < 8 || resolved.length > 128) {
    throw new AppError(
      'An Idempotency-Key header (8-128 characters) is required when placing an order',
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
    );
  }
  return resolved;
}

export async function quoteOrder(req: Request, res: Response): Promise<void> {
  const parsed = orderQuoteSchema.parse(req.body);
  const quote = await getOrderQuote(parsed);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Order quote calculated successfully',
    data: { quote },
  });
}

export async function createOrder(req: Request, res: Response): Promise<void> {
  const userId = getAuthenticatedUserId(req);
  const parsed = createOrderSchema.parse(req.body);
  const idempotencyKey = resolveIdempotencyKey(req, parsed.idempotencyKey);

  const result = await createCustomerOrder({
    userId,
    planId: parsed.planId,
    planSlug: parsed.planSlug,
    operatingSystemId: parsed.operatingSystemId,
    billingCycle: parsed.billingCycle,
    quantity: parsed.quantity,
    hostname: parsed.hostname,
    expectedTotalPaise: parsed.expectedTotalPaise,
    idempotencyKey,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(result.created ? 201 : 200).json({
    success: true,
    message: result.created
      ? 'Order created and awaiting payment'
      : 'Existing order returned for idempotency key',
    data: {
      order: result.order,
      idempotentReplay: !result.created,
    },
  });
}

export async function listOrders(req: Request, res: Response): Promise<void> {
  const userId = getAuthenticatedUserId(req);
  const query = listOrdersQuerySchema.parse(req.query);
  const result = await listCustomerOrders({
    userId,
    page: query.page,
    limit: query.limit,
    status: query.status,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer orders retrieved successfully',
    data: result,
  });
}

export async function getOrderDetail(req: Request, res: Response): Promise<void> {
  const userId = getAuthenticatedUserId(req);
  const { id } = orderIdParamSchema.parse(req.params);
  const order = await getCustomerOrderById({ userId, orderId: id });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Order details retrieved successfully',
    data: { order },
  });
}

export async function cancelOrder(req: Request, res: Response): Promise<void> {
  const userId = getAuthenticatedUserId(req);
  const { id } = orderIdParamSchema.parse(req.params);
  const order = await cancelCustomerOrder({
    userId,
    orderId: id,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Order cancelled successfully',
    data: { order },
  });
}
