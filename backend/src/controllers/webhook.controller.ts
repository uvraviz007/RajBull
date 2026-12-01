import type { Request, Response } from 'express';
import { handleRazorpayWebhook } from '../services/webhook.service.js';
import { AppError } from '../utils/AppError.js';

export async function receiveRazorpayWebhook(req: Request, res: Response): Promise<void> {
  if (!Buffer.isBuffer(req.body)) {
    throw new AppError(
      'Webhook route requires raw unparsed JSON body buffer',
      400,
      'INVALID_WEBHOOK_PAYLOAD',
    );
  }

  const result = await handleRazorpayWebhook({
    rawBody: req.body,
    signatureHeader: req.get('X-Razorpay-Signature'),
    eventIdHeader: req.get('X-Razorpay-Event-Id'),
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Webhook processed',
    data: result,
  });
}
