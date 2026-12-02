import type { Request, Response } from 'express';
import {
  getAdminProvisioningOrderDetail,
  getAdminProvisioningSummary,
  listAdminProvisioningQueue,
  markOrderProvisioningFailed,
  provisionOrderManually,
  retryOrderProvisioning,
} from '../services/adminProvisioning.service.js';
import { AppError } from '../utils/AppError.js';
import {
  adminProvisioningFailureBodySchema,
  adminProvisioningOrderIdParamSchema,
  adminProvisioningQueueQuerySchema,
  adminProvisioningRetryBodySchema,
  adminProvisionOrderBodySchema,
} from '../validators/adminProvisioning.validator.js';

function getOwnerActorId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getProvisioningSummaryController(
  _req: Request,
  res: Response,
): Promise<void> {
  const summary = await getAdminProvisioningSummary();

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Provisioning queue summary retrieved successfully',
    data: { summary },
  });
}

export async function getProvisioningQueueController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminProvisioningQueueQuerySchema.parse(req.query);
  const result = await listAdminProvisioningQueue(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Provisioning queue retrieved successfully',
    data: result,
  });
}

export async function getProvisioningOrderDetailController(
  req: Request,
  res: Response,
): Promise<void> {
  const { orderId } = adminProvisioningOrderIdParamSchema.parse(req.params);
  const order = await getAdminProvisioningOrderDetail(orderId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Provisioning order details retrieved successfully',
    data: { order },
  });
}

export async function provisionOrderController(
  req: Request,
  res: Response,
): Promise<void> {
  const actorUserId = getOwnerActorId(req);
  const { orderId } = adminProvisioningOrderIdParamSchema.parse(req.params);
  const rawIdempotencyKey = req.header('Idempotency-Key');
  if (!rawIdempotencyKey || rawIdempotencyKey.trim().length === 0) {
    throw new AppError(
      'Idempotency-Key header is required for manual VPS provisioning',
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
    );
  }

  const parsedBody = adminProvisionOrderBodySchema.parse(req.body);
  const units =
    'servers' in parsedBody ? parsedBody.servers : [parsedBody];

  const outcome = await provisionOrderManually({
    orderId,
    actorUserId,
    idempotencyKey: rawIdempotencyKey,
    activatedAt: parsedBody.activatedAt,
    notes: parsedBody.notes,
    units,
    requestId: req.requestId,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(outcome.replayed ? 200 : 201).json({
    success: true,
    message: outcome.replayed
      ? 'Provisioning result replayed idempotently'
      : 'VPS provisioned successfully',
    data: {
      replayed: outcome.replayed,
      ...outcome.result,
    },
  });
}

export async function markProvisioningFailedController(
  req: Request,
  res: Response,
): Promise<void> {
  const actorUserId = getOwnerActorId(req);
  const { orderId } = adminProvisioningOrderIdParamSchema.parse(req.params);
  const body = adminProvisioningFailureBodySchema.parse(req.body);

  const result = await markOrderProvisioningFailed({
    orderId,
    actorUserId,
    failureCode: body.failureCode,
    failureReason: body.failureReason,
    notes: body.notes,
    requestId: req.requestId,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Order marked as provisioning failed',
    data: result,
  });
}

export async function retryProvisioningController(
  req: Request,
  res: Response,
): Promise<void> {
  const actorUserId = getOwnerActorId(req);
  const { orderId } = adminProvisioningOrderIdParamSchema.parse(req.params);
  const body = adminProvisioningRetryBodySchema.parse(req.body ?? {});

  const result = await retryOrderProvisioning({
    orderId,
    actorUserId,
    notes: body.notes,
    requestId: req.requestId,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Order re-queued for provisioning retry',
    data: result,
  });
}
