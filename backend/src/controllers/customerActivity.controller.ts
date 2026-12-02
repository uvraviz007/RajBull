import type { Request, Response } from 'express';
import { listCustomerActivity } from '../services/customerActivity.service.js';
import { AppError } from '../utils/AppError.js';
import { customerListActivityQuerySchema } from '../validators/customerActivity.validator.js';

function getCustomerUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getCustomerActivityController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const query = customerListActivityQuerySchema.parse(req.query);
  const result = await listCustomerActivity({ userId, ...query });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer activity history retrieved successfully',
    data: result,
  });
}
