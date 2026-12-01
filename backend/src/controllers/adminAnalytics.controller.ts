import type { Request, Response } from 'express';
import {
  getCustomerAnalytics,
  getOrderAnalytics,
  getPaymentAnalytics,
  getPlanAnalytics,
  getRevenueAnalytics,
} from '../services/adminAnalytics.service.js';
import {
  adminAnalyticsRangeQuerySchema,
  adminPlanAnalyticsQuerySchema,
} from '../validators/adminAnalytics.validator.js';

export async function getAdminRevenueAnalytics(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminAnalyticsRangeQuerySchema.parse(req.query);
  const analytics = await getRevenueAnalytics(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Revenue analytics retrieved successfully',
    data: { analytics },
  });
}

export async function getAdminCustomerAnalytics(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminAnalyticsRangeQuerySchema.parse(req.query);
  const analytics = await getCustomerAnalytics(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer analytics retrieved successfully',
    data: { analytics },
  });
}

export async function getAdminOrderAnalytics(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminAnalyticsRangeQuerySchema.parse(req.query);
  const analytics = await getOrderAnalytics(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Order analytics retrieved successfully',
    data: { analytics },
  });
}

export async function getAdminPlanAnalytics(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminPlanAnalyticsQuerySchema.parse(req.query);
  const analytics = await getPlanAnalytics(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Plan analytics retrieved successfully',
    data: { analytics },
  });
}

export async function getAdminPaymentAnalytics(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminAnalyticsRangeQuerySchema.parse(req.query);
  const analytics = await getPaymentAnalytics(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Payment analytics retrieved successfully',
    data: { analytics },
  });
}
