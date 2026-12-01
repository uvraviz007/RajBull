import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { runWithRequestContext } from '../lib/requestContext.js';

const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * Attaches a validated or freshly generated correlation ID to each request
 * and propagates it through AsyncLocalStorage for audit logging.
 */
export function attachRequestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.get('x-request-id')?.trim();
  const requestId =
    incoming && SAFE_REQUEST_ID_REGEX.test(incoming) ? incoming : randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  runWithRequestContext({ requestId }, () => {
    next();
  });
}
