import type { Request, Response } from 'express';
import {
  getCustomerSubscriptionById,
  getCustomerSubscriptionsSummary,
  listCustomerSubscriptions,
} from '../services/customerSubscription.service.js';
import { AppError } from '../utils/AppError.js';
import {
  customerListSubscriptionsQuerySchema,
  customerSubscriptionIdParamSchema,
} from '../validators/customerSubscription.validator.js';

function getCustomerUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getCustomerSubscriptionsController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const query = customerListSubscriptionsQuerySchema.parse(req.query);
  const result = await listCustomerSubscriptions({ userId, ...query });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer subscriptions retrieved successfully',
    data: result,
  });
}

export async function getCustomerSubscriptionDetailController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { subscriptionId } = customerSubscriptionIdParamSchema.parse(req.params);
  const subscription = await getCustomerSubscriptionById({ userId, subscriptionId });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer subscription details retrieved successfully',
    data: { subscription },
  });
}

export async function getCustomerSubscriptionsSummaryController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const summary = await getCustomerSubscriptionsSummary(userId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer subscription summary retrieved successfully',
    data: { summary },
  });
}
