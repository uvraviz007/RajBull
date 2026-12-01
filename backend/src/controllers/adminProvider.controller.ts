import type { Request, Response } from 'express';
import {
  createAdminProvider,
  getAdminProviderById,
  listAdminProviders,
  updateAdminProvider,
  updateAdminProviderStatus,
} from '../services/adminProvider.service.js';
import { AppError } from '../utils/AppError.js';
import {
  adminCreateProviderSchema,
  adminListProvidersQuerySchema,
  adminProviderIdParamSchema,
  adminUpdateProviderSchema,
  adminUpdateProviderStatusSchema,
} from '../validators/adminProvider.validator.js';

function getActorUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getAdminProviders(req: Request, res: Response): Promise<void> {
  const query = adminListProvidersQuerySchema.parse(req.query);
  const result = await listAdminProviders(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Infrastructure providers retrieved successfully',
    data: result,
  });
}

export async function getAdminProviderDetail(req: Request, res: Response): Promise<void> {
  const { providerId } = adminProviderIdParamSchema.parse(req.params);
  const provider = await getAdminProviderById(providerId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Infrastructure provider details retrieved successfully',
    data: { provider },
  });
}

export async function createAdminProviderController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = adminCreateProviderSchema.parse(req.body);
  const provider = await createAdminProvider({
    ...input,
    actorUserId: getActorUserId(req),
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(201).json({
    success: true,
    message: 'Infrastructure provider created successfully',
    data: { provider },
  });
}

export async function updateAdminProviderController(
  req: Request,
  res: Response,
): Promise<void> {
  const { providerId } = adminProviderIdParamSchema.parse(req.params);
  const data = adminUpdateProviderSchema.parse(req.body);
  const provider = await updateAdminProvider({
    providerId,
    data,
    actorUserId: getActorUserId(req),
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Infrastructure provider updated successfully',
    data: { provider },
  });
}

export async function patchAdminProviderStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  const { providerId } = adminProviderIdParamSchema.parse(req.params);
  const body = adminUpdateProviderStatusSchema.parse(req.body);
  const provider = await updateAdminProviderStatus({
    providerId,
    isActive: body.isActive,
    reason: body.reason,
    actorUserId: getActorUserId(req),
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Infrastructure provider status updated successfully',
    data: { provider },
  });
}
