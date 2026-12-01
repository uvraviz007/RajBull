import type { Request, Response } from 'express';
import { getAdminDashboardSummary } from '../services/adminDashboard.service.js';
import { adminDashboardSummaryQuerySchema } from '../validators/adminDashboard.validator.js';

export async function getDashboardSummary(req: Request, res: Response): Promise<void> {
  const query = adminDashboardSummaryQuerySchema.parse(req.query);
  const summary = await getAdminDashboardSummary(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin dashboard summary retrieved successfully',
    data: { summary },
  });
}
