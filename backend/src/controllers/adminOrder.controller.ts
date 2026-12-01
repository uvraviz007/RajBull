import type { Request, Response } from 'express';
import {
  getAdminOrderById,
  getAdminOrdersSummary,
  listAdminOrders,
  listAwaitingProvisioningOrders,
} from '../services/adminOrder.service.js';
import {
  adminAwaitingProvisioningQuerySchema,
  adminListOrdersQuerySchema,
  adminOrderIdParamSchema,
  adminOrdersSummaryQuerySchema,
} from '../validators/adminOrder.validator.js';

export async function getAdminOrders(req: Request, res: Response): Promise<void> {
  const query = adminListOrdersQuerySchema.parse(req.query);
  const result = await listAdminOrders(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin orders retrieved successfully',
    data: result,
  });
}

export async function getAdminOrderDetail(req: Request, res: Response): Promise<void> {
  const { orderId } = adminOrderIdParamSchema.parse(req.params);
  const order = await getAdminOrderById(orderId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin order details retrieved successfully',
    data: { order },
  });
}

export async function getAdminOrdersSummaryController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminOrdersSummaryQuerySchema.parse(req.query);
  const summary = await getAdminOrdersSummary(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Order summary retrieved successfully',
    data: { summary },
  });
}

export async function getAdminOrdersAwaitingProvisioning(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminAwaitingProvisioningQuerySchema.parse(req.query);
  const result = await listAwaitingProvisioningOrders(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Orders awaiting provisioning retrieved successfully',
    data: result,
  });
}
