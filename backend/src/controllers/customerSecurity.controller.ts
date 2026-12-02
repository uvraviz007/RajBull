import type { Request, Response } from 'express';
import {
  listCustomerSessions,
  revokeCustomerSessionById,
} from '../services/customerSecurity.service.js';
import { AppError } from '../utils/AppError.js';
import { customerSessionIdParamSchema } from '../validators/customerSecurity.validator.js';

function getCustomerAuth(req: Request): { userId: string; sessionId: string } {
  if (!req.auth?.userId || !req.auth.sessionId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return { userId: req.auth.userId, sessionId: req.auth.sessionId };
}

export async function getCustomerSessionsController(
  req: Request,
  res: Response,
): Promise<void> {
  const { userId, sessionId } = getCustomerAuth(req);
  const sessions = await listCustomerSessions({
    userId,
    currentSessionId: sessionId,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Active customer sessions retrieved successfully',
    data: { sessions },
  });
}

export async function deleteCustomerSessionController(
  req: Request,
  res: Response,
): Promise<void> {
  const { userId, sessionId: currentSessionId } = getCustomerAuth(req);
  const { sessionId } = customerSessionIdParamSchema.parse(req.params);
  const result = await revokeCustomerSessionById({
    userId,
    currentSessionId,
    sessionId,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer session revoked successfully',
    data: result,
  });
}
