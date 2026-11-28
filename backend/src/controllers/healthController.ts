import type { Request, Response } from 'express';
import { env } from '../config/env.js';

/**
 * Returns service health metadata for monitoring and readiness checks.
 */
export function getHealthStatus(_req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'rajbull-vps-backend',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
}
