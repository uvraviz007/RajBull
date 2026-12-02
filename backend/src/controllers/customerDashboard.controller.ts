import type { Request, Response } from 'express';
import { getCustomerDashboardSummary } from '../services/customerDashboard.service.js';
import { AppError } from '../utils/AppError.js';

function getCustomerUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getCustomerDashboardSummaryController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const summary = await getCustomerDashboardSummary(userId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer dashboard summary retrieved successfully',
    data: { summary },
  });
}
