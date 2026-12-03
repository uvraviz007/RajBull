import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { getAllowedOrigins } from './config/security.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import { attachRequestId } from './middleware/requestId.middleware.js';
import apiRouter from './routes/index.js';
import monitoringRoutes from './routes/monitoring.routes.js';
import webhookRoutes from './routes/webhook.routes.js';

/**
 * Creates and configures the Express application instance with security middleware.
 */
export function createApp(): express.Application {
  const app = express();

  if (env.TRUST_PROXY) {
    app.set('trust proxy', 1);
  }

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(attachRequestId);

  const allowedOrigins = getAllowedOrigins();
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
    }),
  );

  app.use(cookieParser());
  // Webhook routes MUST precede global express.json() so raw request body bytes remain intact for HMAC verification.
  app.use('/api/webhooks', webhookRoutes);
  // Prevent intermediate/browser caching of authentication, customer, admin, and monitoring endpoints.
  app.use(['/api/auth', '/api/customer', '/api/admin', '/api/monitoring'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });
  // Agent monitoring ingestion mounts before global JSON parser so MONITORING_MAX_PAYLOAD_BYTES applies strictly.
  app.use('/api/monitoring', monitoringRoutes);
  app.use(express.json({ limit: '16kb' }));
  app.use(express.urlencoded({ extended: true, limit: '16kb' }));

  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
