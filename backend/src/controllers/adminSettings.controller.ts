import type { Request, Response } from 'express';
import {
  getAdminSettings,
  updateAdminSettings,
} from '../services/adminSettings.service.js';
import { AppError } from '../utils/AppError.js';
import { adminUpdateSettingsSchema } from '../validators/adminSettings.validator.js';

function getActorUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getAdminSettingsController(
  _req: Request,
  res: Response,
): Promise<void> {
  const settings = await getAdminSettings();

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin settings retrieved successfully',
    data: { settings },
  });
}

export async function patchAdminSettingsController(
  req: Request,
  res: Response,
): Promise<void> {
  const data = adminUpdateSettingsSchema.parse(req.body);
  const settings = await updateAdminSettings({
    data,
    actorUserId: getActorUserId(req),
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin settings updated successfully',
    data: { settings },
  });
}
