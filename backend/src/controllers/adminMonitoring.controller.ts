import type { Request, Response } from 'express';
import { acknowledgeMonitoringAlert } from '../services/monitoring/monitoringAlerts.service.js';
import {
  disableServerMonitoring,
  enableServerMonitoring,
  getAdminServerMonitoringConfig,
  rotateServerMonitoringToken,
} from '../services/monitoring/monitoringConfig.service.js';
import {
  getAdminFleetMonitoringList,
  getAdminMonitoringAlerts,
  getAdminMonitoringOverview,
  getAdminProviderMonitoringSummary,
  getAdminServerBandwidth,
  getAdminServerMetricsHistory,
  getAdminServerMonitoringDetail,
} from '../services/monitoring/monitoringQuery.service.js';
import { AppError } from '../utils/AppError.js';
import {
  acknowledgeAlertBodySchema,
  adminFleetMonitoringQuerySchema,
  adminOverviewAlertsQuerySchema,
  alertIdParamSchema,
  disableMonitoringBodySchema,
  enableMonitoringBodySchema,
  metricHistoryQuerySchema,
  rotateMonitoringTokenBodySchema,
  serverIdParamSchema,
} from '../validators/monitoring.validator.js';

function getOwnerActorId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth.userId;
}

export async function postAdminEnableServerMonitoring(
  req: Request,
  res: Response,
): Promise<void> {
  const { serverId } = serverIdParamSchema.parse(req.params);
  const body = enableMonitoringBodySchema.parse(req.body ?? {});
  const actorUserId = getOwnerActorId(req);

  const result = await enableServerMonitoring({
    serverId,
    actorUserId,
    source: body.source,
    reportingIntervalSeconds: body.reportingIntervalSeconds,
    staleThresholdSeconds: body.staleThresholdSeconds,
    unreachableThresholdSeconds: body.unreachableThresholdSeconds,
    bandwidthLimitGB: body.bandwidthLimitGB,
    expiresInDays: body.expiresInDays,
    requestId: req.requestId,
    ipAddress: req.ip ?? null,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server monitoring enabled and credential issued',
    data: result,
  });
}

export async function getAdminServerMonitoringConfigController(
  req: Request,
  res: Response,
): Promise<void> {
  const { serverId } = serverIdParamSchema.parse(req.params);
  const config = await getAdminServerMonitoringConfig(serverId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server monitoring configuration retrieved successfully',
    data: { config },
  });
}

export async function postAdminRotateMonitoringTokenController(
  req: Request,
  res: Response,
): Promise<void> {
  const { serverId } = serverIdParamSchema.parse(req.params);
  const body = rotateMonitoringTokenBodySchema.parse(req.body ?? {});
  const actorUserId = getOwnerActorId(req);

  const result = await rotateServerMonitoringToken({
    serverId,
    actorUserId,
    reason: body.reason,
    expiresInDays: body.expiresInDays,
    requestId: req.requestId,
    ipAddress: req.ip ?? null,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Monitoring token rotated successfully',
    data: result,
  });
}

export async function postAdminDisableMonitoringController(
  req: Request,
  res: Response,
): Promise<void> {
  const { serverId } = serverIdParamSchema.parse(req.params);
  const body = disableMonitoringBodySchema.parse(req.body ?? {});
  const actorUserId = getOwnerActorId(req);

  const config = await disableServerMonitoring({
    serverId,
    actorUserId,
    reason: body.reason,
    requestId: req.requestId,
    ipAddress: req.ip ?? null,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server monitoring disabled',
    data: { config },
  });
}

export async function getAdminMonitoringOverviewController(
  _req: Request,
  res: Response,
): Promise<void> {
  const overview = await getAdminMonitoringOverview();

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Infrastructure monitoring overview retrieved successfully',
    data: { overview },
  });
}

export async function getAdminFleetMonitoringController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminFleetMonitoringQuerySchema.parse(req.query);
  const result = await getAdminFleetMonitoringList(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Fleet monitoring status retrieved successfully',
    data: result,
  });
}

export async function getAdminServerMonitoringDetailController(
  req: Request,
  res: Response,
): Promise<void> {
  const { serverId } = serverIdParamSchema.parse(req.params);
  const detail = await getAdminServerMonitoringDetail(serverId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server monitoring detail retrieved successfully',
    data: detail,
  });
}

export async function getAdminServerMetricsHistoryController(
  req: Request,
  res: Response,
): Promise<void> {
  const { serverId } = serverIdParamSchema.parse(req.params);
  const query = metricHistoryQuerySchema.parse(req.query);
  const history = await getAdminServerMetricsHistory(serverId, query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server metric history retrieved successfully',
    data: history,
  });
}

export async function getAdminServerBandwidthController(
  req: Request,
  res: Response,
): Promise<void> {
  const { serverId } = serverIdParamSchema.parse(req.params);
  const bandwidth = await getAdminServerBandwidth(serverId);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Server bandwidth usage retrieved successfully',
    data: { bandwidth },
  });
}

export async function getAdminMonitoringAlertsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminOverviewAlertsQuerySchema.parse(req.query);
  const result = await getAdminMonitoringAlerts(query);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Monitoring alerts retrieved successfully',
    data: result,
  });
}

export async function postAdminAcknowledgeAlertController(
  req: Request,
  res: Response,
): Promise<void> {
  const { alertId } = alertIdParamSchema.parse(req.params);
  const body = acknowledgeAlertBodySchema.parse(req.body ?? {});
  const actorUserId = getOwnerActorId(req);

  const alert = await acknowledgeMonitoringAlert({
    alertId,
    actorUserId,
    note: body.note,
    requestId: req.requestId,
    ipAddress: req.ip ?? null,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Monitoring alert acknowledged',
    data: { alert },
  });
}

export async function getAdminProviderMonitoringSummaryController(
  _req: Request,
  res: Response,
): Promise<void> {
  const summary = await getAdminProviderMonitoringSummary();

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Provider monitoring summary retrieved successfully',
    data: { summary },
  });
}
