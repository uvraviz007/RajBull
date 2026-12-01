import type { Request, Response } from 'express';
import {
  getAdminServerById,
  getAdminServersSummary,
  listAdminServers,
} from '../services/adminServer.service.js';
import {
  adminListServersQuerySchema,
  adminServerIdParamSchema,
} from '../validators/adminServer.validator.js';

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
