import type { Request, Response } from 'express';
import { ingestAgentMetrics } from '../services/monitoring/monitoringIngest.service.js';
import { AppError } from '../utils/AppError.js';
import { ingestMetricsBodySchema } from '../validators/monitoring.validator.js';

export async function postMonitoringMetricsController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.monitoringAuth) {
    throw new AppError('Monitoring authentication context missing', 401, 'MONITORING_AUTH_REQUIRED');
  }

  const parsedPayload = ingestMetricsBodySchema.parse(req.body);
  const result = await ingestAgentMetrics({
    serverId: req.monitoringAuth.serverId,
    credentialId: req.monitoringAuth.credentialId,
    source: req.monitoringAuth.source,
    ipAddress: req.ip ?? null,
    payload: parsedPayload,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(result.deduplicated ? 200 : 202).json({
    success: true,
    message: result.deduplicated
      ? 'Telemetry report already processed (idempotent replay)'
      : 'Telemetry report accepted',
    data: result,
  });
}
