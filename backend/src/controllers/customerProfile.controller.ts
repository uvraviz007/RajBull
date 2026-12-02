import type { Request, Response } from 'express';
import {
  getCustomerProfile,
  updateCustomerProfile,
} from '../services/customerProfile.service.js';
import { AppError } from '../utils/AppError.js';
import { customerUpdateProfileSchema } from '../validators/customerProfile.validator.js';

function getCustomerUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getCustomerProfileController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const profile = await getCustomerProfile(userId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer profile retrieved successfully',
    data: { profile },
  });
}

export async function patchCustomerProfileController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const data = customerUpdateProfileSchema.parse(req.body);
  const profile = await updateCustomerProfile({
    userId,
    data,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer profile updated successfully',
    data: { profile },
  });
}
