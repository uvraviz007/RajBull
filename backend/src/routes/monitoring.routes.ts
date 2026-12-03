import express, { Router } from 'express';
import { env } from '../config/env.js';
import { postMonitoringMetricsController } from '../controllers/monitoringIngest.controller.js';
import { requireMonitoringToken } from '../middleware/monitoringAuth.middleware.js';
import {
  monitoringIngestCredentialLimiter,
  monitoringIngestIpLimiter,
} from '../middleware/rateLimit.middleware.js';

const monitoringRoutes = Router();

/**
 * Agent telemetry ingestion route.
 * Deliberately exempt from browser session/CSRF middleware; authenticates strictly
 * via server-scoped bearer/header credentials, enforces tight payload & rate limits,
 * and rejects oversized payloads with HTTP 413.
 */
monitoringRoutes.post(
  '/metrics',
  monitoringIngestIpLimiter,
  monitoringIngestCredentialLimiter,
  requireMonitoringToken,
  express.json({ limit: env.MONITORING_MAX_PAYLOAD_BYTES }),
  postMonitoringMetricsController,
);

export default monitoringRoutes;
