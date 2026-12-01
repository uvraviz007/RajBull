import type { Request, Response } from 'express';
import {
  getAdminPaymentById,
  getAdminPaymentSummary,
  listAdminPayments,
} from '../services/payment.service.js';
import {
  adminListPaymentsQuerySchema,
  adminPaymentSummaryQuerySchema,
  paymentIdParamSchema,
} from '../validators/payment.validator.js';

export async function getAdminPayments(req: Request, res: Response): Promise<void> {
  const query = adminListPaymentsQuerySchema.parse(req.query);
  const result = await listAdminPayments(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin payments retrieved successfully',
    data: result,
  });
}

export async function getAdminPaymentDetail(req: Request, res: Response): Promise<void> {
  const { paymentId } = paymentIdParamSchema.parse(req.params);
  const payment = await getAdminPaymentById(paymentId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin payment details retrieved successfully',
    data: { payment },
  });
}

export async function getAdminPaymentsSummary(req: Request, res: Response): Promise<void> {
  const query = adminPaymentSummaryQuerySchema.parse(req.query);
  const summary = await getAdminPaymentSummary(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Payment summary retrieved successfully',
    data: { summary },
  });
}
