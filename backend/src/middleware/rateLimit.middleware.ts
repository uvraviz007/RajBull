import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  name: string;
  windowMs: number;
  max: number | (() => number);
  keyGenerator: (req: Request) => string;
  message?: string;
}

function resolveMaxLimit(max: number | (() => number)): number {
  return typeof max === 'function' ? max() : max;
}

const stores = new Map<string, Map<string, RateLimitEntry>>();

function getStore(name: string): Map<string, RateLimitEntry> {
  let store = stores.get(name);
  if (!store) {
    store = new Map<string, RateLimitEntry>();
    stores.set(name, store);
  }
  return store;
}

function pruneExpiredEntries(store: Map<string, RateLimitEntry>, now: number): void {
  if (store.size <= 1000) return;
  for (const [entryKey, entry] of store.entries()) {
    if (entry.resetAt <= now) {
      store.delete(entryKey);
    }
  }
}

function getNormalizedEmailFromBody(req: Request): string {
  const body = req.body as Record<string, unknown> | undefined;
  if (body && typeof body.email === 'string') {
    return body.email.trim().toLowerCase().slice(0, 254);
  }
  return 'unknown';
}

export function createRateLimiter(options: RateLimiterOptions) {
  const store = getStore(options.name);

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    pruneExpiredEntries(store, now);
    const key = options.keyGenerator(req);
    const existing = store.get(key);
    const maxRequests = resolveMaxLimit(options.max);

    if (!existing || existing.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      next(
        new AppError(
          options.message ?? 'Too many requests. Please try again later.',
          429,
          'RATE_LIMITED',
        ),
      );
      return;
    }

    existing.count += 1;
    next();
  };
}

/**
 * Tracks failed-only attempts (e.g. failed logins per IP + email) so legitimate
 * users are not blocked on valid authentication and attackers cannot brute-force.
 */
export function createFailureRateLimiter(options: RateLimiterOptions) {
  const store = getStore(options.name);

  const check = (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = options.keyGenerator(req);
    const entry = store.get(key);
    const maxRequests = resolveMaxLimit(options.max);

    if (entry && entry.resetAt > now && entry.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      next(
        new AppError(
          options.message ?? 'Too many failed attempts. Please try again later.',
          429,
          'RATE_LIMITED',
        ),
      );
      return;
    }

    if (entry && entry.resetAt <= now) {
      store.delete(key);
    }

    next();
  };

  const recordFailure = (req: Request): void => {
    const now = Date.now();
    const key = options.keyGenerator(req);
    const entry = store.get(key);
    if (!entry || entry.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
    } else {
      entry.count += 1;
    }
  };

  const reset = (req: Request): void => {
    store.delete(options.keyGenerator(req));
  };

  return { check, recordFailure, reset };
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

export const registerRateLimiter = createRateLimiter({
  name: 'register_ip',
  windowMs: ONE_HOUR,
  max: 5,
  keyGenerator: (req) => req.ip || 'unknown',
  message: 'Too many registration attempts from this IP. Please try again later.',
});

export const customerLoginIpRateLimiter = createRateLimiter({
  name: 'customer_login_ip',
  windowMs: FIFTEEN_MINUTES,
  max: 25,
  keyGenerator: (req) => req.ip || 'unknown',
});

export const customerLoginFailureLimiter = createFailureRateLimiter({
  name: 'customer_login_fail_account_ip',
  windowMs: FIFTEEN_MINUTES,
  max: 5,
  keyGenerator: (req) => `${req.ip || 'unknown'}:${getNormalizedEmailFromBody(req)}`,
});

export const forgotPasswordAccountRateLimiter = createRateLimiter({
  name: 'forgot_password_account',
  windowMs: ONE_HOUR,
  max: 3,
  keyGenerator: (req) => getNormalizedEmailFromBody(req),
});

export const forgotPasswordIpRateLimiter = createRateLimiter({
  name: 'forgot_password_ip',
  windowMs: ONE_HOUR,
  max: 15,
  keyGenerator: (req) => req.ip || 'unknown',
});

export const resendVerificationRateLimiter = createRateLimiter({
  name: 'resend_verification',
  windowMs: ONE_HOUR,
  max: 3,
  keyGenerator: (req) => `${req.ip || 'unknown'}:${getNormalizedEmailFromBody(req)}`,
});

export const resendVerificationIpRateLimiter = createRateLimiter({
  name: 'resend_verification_ip',
  windowMs: ONE_HOUR,
  max: 10,
  keyGenerator: (req) => req.ip || 'unknown',
  message: 'Too many verification email requests from this IP. Please try again later.',
});

export const resendVerificationAccountRateLimiter = createRateLimiter({
  name: 'resend_verification_account',
  windowMs: ONE_HOUR,
  max: 5,
  keyGenerator: (req) => getNormalizedEmailFromBody(req),
  message: 'Too many verification email requests for this email address. Please try again later.',
});

export const verifyEmailRateLimiter = createRateLimiter({
  name: 'verify_email_ip',
  windowMs: FIFTEEN_MINUTES,
  max: 15,
  keyGenerator: (req) => req.ip || 'unknown',
  message: 'Too many email verification attempts. Please try again later.',
});

export const ownerLoginIpRateLimiter = createRateLimiter({
  name: 'owner_login_ip',
  windowMs: FIFTEEN_MINUTES,
  max: 10,
  keyGenerator: (req) => req.ip || 'unknown',
});

export const ownerLoginFailureLimiter = createFailureRateLimiter({
  name: 'owner_login_fail_account_ip',
  windowMs: FIFTEEN_MINUTES,
  max: 3,
  keyGenerator: (req) => `${req.ip || 'unknown'}:${getNormalizedEmailFromBody(req)}`,
});

export const mfaVerifyRateLimiter = createRateLimiter({
  name: 'owner_mfa_verify',
  windowMs: FIFTEEN_MINUTES,
  max: 8,
  keyGenerator: (req) => req.ip || 'unknown',
  message: 'Too many MFA verification attempts. Please wait before trying again.',
});

export const orderCreateRateLimiter = createRateLimiter({
  name: 'order_create',
  windowMs: FIFTEEN_MINUTES,
  max: 20,
  keyGenerator: (req) =>
    req.auth?.userId ? `user:${req.auth.userId}` : req.ip || 'unknown',
  message: 'Too many order requests. Please wait before placing another order.',
});

export const paymentCreateRateLimiter = createRateLimiter({
  name: 'payment_create',
  windowMs: FIFTEEN_MINUTES,
  max: 20,
  keyGenerator: (req) =>
    req.auth?.userId ? `user:${req.auth.userId}` : req.ip || 'unknown',
  message: 'Too many payment initiation attempts. Please wait before trying again.',
});

export const paymentVerifyRateLimiter = createRateLimiter({
  name: 'payment_verify',
  windowMs: FIFTEEN_MINUTES,
  max: 30,
  keyGenerator: (req) =>
    req.auth?.userId ? `user:${req.auth.userId}` : req.ip || 'unknown',
  message: 'Too many payment verification attempts. Please wait before trying again.',
});

const ONE_MINUTE = 60 * 1000;

export const adminReadRateLimiter = createRateLimiter({
  name: 'admin_read',
  windowMs: ONE_MINUTE,
  max: 120,
  keyGenerator: (req) =>
    req.auth?.userId ? `owner:${req.auth.userId}` : req.ip || 'unknown',
  message: 'Too many administrative read requests. Please slow down.',
});

export const adminMutationRateLimiter = createRateLimiter({
  name: 'admin_mutation',
  windowMs: ONE_MINUTE,
  max: 60,
  keyGenerator: (req) =>
    req.auth?.userId ? `owner:${req.auth.userId}` : req.ip || 'unknown',
  message: 'Too many administrative update requests. Please wait before trying again.',
});

export const customerReadRateLimiter = createRateLimiter({
  name: 'customer_read',
  windowMs: ONE_MINUTE,
  max: 120,
  keyGenerator: (req) =>
    req.auth?.userId ? `customer:${req.auth.userId}` : req.ip || 'unknown',
  message: 'Too many dashboard requests. Please slow down.',
});

export const customerMutationRateLimiter = createRateLimiter({
  name: 'customer_mutation',
  windowMs: ONE_MINUTE,
  max: 40,
  keyGenerator: (req) =>
    req.auth?.userId ? `customer:${req.auth.userId}` : req.ip || 'unknown',
  message: 'Too many update requests. Please wait before trying again.',
});

export const customerCredentialRevealRateLimiter = createRateLimiter({
  name: 'customer_credential_reveal',
  windowMs: FIFTEEN_MINUTES,
  max: 5,
  keyGenerator: (req) => {
    const userPart = req.auth?.userId ? `customer:${req.auth.userId}` : req.ip || 'unknown';
    const serverId = typeof req.params?.serverId === 'string' ? req.params.serverId : 'unknown';
    return `${userPart}:server:${serverId}`;
  },
  message: 'Too many credential reveal attempts for this server. Please try again later.',
});

export const adminProvisioningRateLimiter = createRateLimiter({
  name: 'admin_provisioning',
  windowMs: ONE_MINUTE,
  max: 30,
  keyGenerator: (req) =>
    req.auth?.userId ? `owner:${req.auth.userId}` : req.ip || 'unknown',
  message: 'Too many provisioning requests. Please slow down.',
});

function extractMonitoringCredentialKey(req: Request): string {
  const authHeader = req.header('authorization');
  const altHeader = req.header('x-monitoring-token');
  let raw: string | undefined;

  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    raw = authHeader.replace(/^Bearer\s+/i, '').trim();
  } else if (altHeader) {
    raw = altHeader.trim();
  }

  if (raw) {
    const dotIndex = raw.indexOf('.');
    const idPrefix = (dotIndex > 0 ? raw.slice(0, dotIndex) : raw).slice(0, 64);
    if (/^[A-Za-z0-9_-]{8,64}$/.test(idPrefix)) {
      return `cred:${idPrefix}`;
    }
  }

  return `ip:${req.ip || 'unknown'}`;
}

export const monitoringIngestIpLimiter = createRateLimiter({
  name: 'monitoring_ingest_ip',
  windowMs: ONE_MINUTE,
  max: () => env.MONITORING_INGEST_IP_RATE_LIMIT_PER_MINUTE,
  keyGenerator: (req) => `ip:${req.ip || 'unknown'}`,
  message: 'Too many monitoring ingestion requests from this IP address.',
});

export const monitoringIngestCredentialLimiter = createRateLimiter({
  name: 'monitoring_ingest_credential',
  windowMs: ONE_MINUTE,
  max: () => env.MONITORING_INGEST_CREDENTIAL_RATE_LIMIT_PER_MINUTE,
  keyGenerator: extractMonitoringCredentialKey,
  message: 'Monitoring credential ingestion rate limit exceeded. Respect reporting interval.',
});

/**
 * Resets in-memory rate-limit counters strictly in test environment.
 */
export function clearRateLimitersForTest(): void {
  if (env.NODE_ENV !== 'test') {
    return;
  }
  for (const store of stores.values()) {
    store.clear();
  }
}
