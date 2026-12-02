import type { Request, Response } from 'express';
import {
  getCustomerServerById,
  getCustomerServersSummary,
  listCustomerServers,
} from '../services/customerServer.service.js';
import { AppError } from '../utils/AppError.js';
import {
  customerListServersQuerySchema,
  customerServerIdParamSchema,
} from '../validators/customerServer.validator.js';

function getCustomerUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getCustomerServersController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const query = customerListServersQuerySchema.parse(req.query);
  const result = await listCustomerServers({ userId, ...query });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer VPS inventory retrieved successfully',
    data: result,
  });
}

export async function getCustomerServerDetailController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { serverId } = customerServerIdParamSchema.parse(req.params);
  const server = await getCustomerServerById({ userId, serverId });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer VPS details retrieved successfully',
    data: { server },
  });
}

export async function getCustomerServersSummaryController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const summary = await getCustomerServersSummary(userId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer VPS summary retrieved successfully',
    data: { summary },
  });
}
