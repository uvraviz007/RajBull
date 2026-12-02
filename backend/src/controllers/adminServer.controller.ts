import type { Request, Response } from 'express';
import {
  getAdminServerById,
  getAdminServersSummary,
  listAdminServers,
  updateAdminServer,
  updateAdminServerStatus,
} from '../services/adminServer.service.js';
import { AppError } from '../utils/AppError.js';
import {
  adminListServersQuerySchema,
  adminPatchServerStatusBodySchema,
  adminServerIdParamSchema,
  adminUpdateServerBodySchema,
} from '../validators/adminServer.validator.js';

function getOwnerActorId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getAdminServers(req: Request, res: Response): Promise<void> {
  const query = adminListServersQuerySchema.parse(req.query);
  const result = await listAdminServers(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin VPS inventory retrieved successfully',
    data: result,
  });
}

export async function getAdminServerDetail(req: Request, res: Response): Promise<void> {
  const { serverId } = adminServerIdParamSchema.parse(req.params);
  const server = await getAdminServerById(serverId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin VPS details retrieved successfully',
    data: { server },
  });
}

export async function getAdminServersSummaryController(
  _req: Request,
  res: Response,
): Promise<void> {
  const summary = await getAdminServersSummary();

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'VPS inventory summary retrieved successfully',
    data: { summary },
  });
}

export async function patchAdminServerController(
  req: Request,
  res: Response,
): Promise<void> {
  const actorUserId = getOwnerActorId(req);
  const { serverId } = adminServerIdParamSchema.parse(req.params);
  const payload = adminUpdateServerBodySchema.parse(req.body);

  const server = await updateAdminServer({
    serverId,
    actorUserId,
    payload,
    requestId: req.requestId,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'VPS inventory record updated successfully',
    data: { server },
  });
}

export async function patchAdminServerStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  const actorUserId = getOwnerActorId(req);
  const { serverId } = adminServerIdParamSchema.parse(req.params);
  const body = adminPatchServerStatusBodySchema.parse(req.body);

  const server = await updateAdminServerStatus({
    serverId,
    actorUserId,
    targetStatus: body.status,
    reason: body.reason,
    infrastructureConfirmed: body.infrastructureConfirmed,
    requestId: req.requestId,
    ipAddress: req.ip,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'VPS server status updated successfully',
    data: { server },
  });
}
