import type { Request, Response } from 'express';
import {
  getAdminActivityLogById,
  listAdminActivityLogs,
} from '../services/adminAuditLog.service.js';
import {
  adminActivityLogIdParamSchema,
  adminListActivityLogsQuerySchema,
} from '../validators/adminAuditLog.validator.js';

export async function getAdminActivityLogs(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminListActivityLogsQuerySchema.parse(req.query);
  const result = await listAdminActivityLogs(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Administrative activity logs retrieved successfully',
    data: result,
  });
}

export async function getAdminActivityLogDetail(
  req: Request,
  res: Response,
): Promise<void> {
  const { logId } = adminActivityLogIdParamSchema.parse(req.params);
  const log = await getAdminActivityLogById(logId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Activity log details retrieved successfully',
    data: { log },
  });
}
