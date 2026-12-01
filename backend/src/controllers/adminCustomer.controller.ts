import type { Request, Response } from 'express';
import {
  getAdminCustomerById,
  listAdminCustomerOrders,
  listAdminCustomerPayments,
  listAdminCustomers,
  listAdminCustomerServers,
  updateAdminCustomerStatus,
} from '../services/adminCustomer.service.js';
import { AppError } from '../utils/AppError.js';
import {
  adminCustomerOrdersQuerySchema,
  adminCustomerPaymentsQuerySchema,
  adminCustomerServersQuerySchema,
  adminListCustomersQuerySchema,
  adminUpdateCustomerStatusSchema,
  customerIdParamSchema,
} from '../validators/adminCustomer.validator.js';

function getActorUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getAdminCustomers(req: Request, res: Response): Promise<void> {
  const query = adminListCustomersQuerySchema.parse(req.query);
  const result = await listAdminCustomers(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customers retrieved successfully',
    data: result,
  });
}

export async function getAdminCustomerDetail(req: Request, res: Response): Promise<void> {
  const { customerId } = customerIdParamSchema.parse(req.params);
  const customer = await getAdminCustomerById(customerId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer details retrieved successfully',
    data: { customer },
  });
}

export async function getAdminCustomerOrders(req: Request, res: Response): Promise<void> {
  const { customerId } = customerIdParamSchema.parse(req.params);
  const query = adminCustomerOrdersQuerySchema.parse(req.query);
  const result = await listAdminCustomerOrders({ customerId, ...query });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer orders retrieved successfully',
    data: result,
  });
}

export async function getAdminCustomerPayments(req: Request, res: Response): Promise<void> {
  const { customerId } = customerIdParamSchema.parse(req.params);
  const query = adminCustomerPaymentsQuerySchema.parse(req.query);
  const result = await listAdminCustomerPayments({ customerId, ...query });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer payments retrieved successfully',
    data: result,
  });
}

export async function getAdminCustomerServers(req: Request, res: Response): Promise<void> {
  const { customerId } = customerIdParamSchema.parse(req.params);
  const query = adminCustomerServersQuerySchema.parse(req.query);
  const result = await listAdminCustomerServers({ customerId, ...query });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer VPS inventory retrieved successfully',
    data: result,
  });
}

export async function patchAdminCustomerStatus(req: Request, res: Response): Promise<void> {
  const { customerId } = customerIdParamSchema.parse(req.params);
  const body = adminUpdateCustomerStatusSchema.parse(req.body);
  const result = await updateAdminCustomerStatus({
    customerId,
    status: body.status,
    reason: body.reason,
    actorUserId: getActorUserId(req),
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer status updated successfully',
    data: result,
  });
}
