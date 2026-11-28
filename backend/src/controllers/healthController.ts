import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { checkDatabaseReadiness } from '../lib/prisma.js';

/**
 * Returns basic service liveness metadata (Phase 1 compatibility preserved).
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

/**
 * Checks PostgreSQL connectivity for readiness probes without exposing
 * database connection strings or raw driver errors.
 */
export async function getReadinessStatus(_req: Request, res: Response): Promise<void> {
  const dbStatus = await checkDatabaseReadiness();

  if (!dbStatus.configured) {
    res.status(503).json({
      success: false,
      status: 'unconfigured',
      database: 'not_configured',
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (!dbStatus.connected) {
    res.status(503).json({
      success: false,
      status: 'unavailable',
      database: 'unreachable',
      timestamp: new Date().toISOString(),
    });
    return;
  }

  res.status(200).json({
    success: true,
    status: 'ready',
    database: 'connected',
    timestamp: new Date().toISOString(),
  });
}
