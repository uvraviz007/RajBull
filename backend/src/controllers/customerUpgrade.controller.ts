import type { Request, Response } from 'express';
import {
  getCustomerServerUpgradeOptions,
  getCustomerServerUpgradeQuote,
} from '../services/customerUpgrade.service.js';
import { AppError } from '../utils/AppError.js';
import { customerServerIdParamSchema } from '../validators/customerServer.validator.js';
import { customerUpgradeQuoteSchema } from '../validators/customerUpgrade.validator.js';

function getCustomerUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getCustomerServerUpgradeOptionsController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { serverId } = customerServerIdParamSchema.parse(req.params);
  const upgrade = await getCustomerServerUpgradeOptions({ userId, serverId });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server upgrade eligibility retrieved successfully',
    data: { upgrade },
  });
}

export async function getCustomerServerUpgradeQuoteController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { serverId } = customerServerIdParamSchema.parse(req.params);
  const body = customerUpgradeQuoteSchema.parse(req.body);
  const quote = await getCustomerServerUpgradeQuote({
    userId,
    serverId,
    targetPlanId: body.targetPlanId,
    targetPlanSlug: body.targetPlanSlug,
    billingCycle: body.billingCycle,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server upgrade quotation calculated successfully',
    data: { quote },
  });
}
