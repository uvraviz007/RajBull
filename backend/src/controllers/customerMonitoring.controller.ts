import type { Request, Response } from 'express';
import {
  getCustomerMonitoringSummary,
  getCustomerServerAlerts,
  getCustomerServerBandwidth,
  getCustomerServerLatestMetrics,
  getCustomerServerMetricsHistory,
  getCustomerServerMonitoringStatus,
} from '../services/monitoring/monitoringQuery.service.js';
import { AppError } from '../utils/AppError.js';
import {
  alertsQuerySchema,
  metricHistoryQuerySchema,
  serverIdParamSchema,
} from '../validators/monitoring.validator.js';

function getCustomerUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function getCustomerServerMonitoringStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { serverId } = serverIdParamSchema.parse(req.params);
  const monitoring = await getCustomerServerMonitoringStatus(userId, serverId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server monitoring status retrieved successfully',
    data: { monitoring },
  });
}

export async function getCustomerServerLatestMetricsController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { serverId } = serverIdParamSchema.parse(req.params);
  const latest = await getCustomerServerLatestMetrics(userId, serverId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server latest monitoring telemetry retrieved successfully',
    data: latest,
  });
}

export async function getCustomerServerMetricsHistoryController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { serverId } = serverIdParamSchema.parse(req.params);
  const query = metricHistoryQuerySchema.parse(req.query);
  const history = await getCustomerServerMetricsHistory(userId, serverId, query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server metric history retrieved successfully',
    data: history,
  });
}

export async function getCustomerServerBandwidthController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { serverId } = serverIdParamSchema.parse(req.params);
  const bandwidth = await getCustomerServerBandwidth(userId, serverId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server bandwidth usage retrieved successfully',
    data: { bandwidth },
  });
}

export async function getCustomerServerAlertsController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const { serverId } = serverIdParamSchema.parse(req.params);
  const query = alertsQuerySchema.parse(req.query);
  const result = await getCustomerServerAlerts(userId, serverId, query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server monitoring alerts retrieved successfully',
    data: result,
  });
}

export async function getCustomerMonitoringSummaryController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getCustomerUserId(req);
  const summary = await getCustomerMonitoringSummary(userId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Customer monitoring summary retrieved successfully',
    data: { summary },
  });
}
