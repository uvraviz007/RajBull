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
  max: number;
  keyGenerator: (req: Request) => string;
  message?: string;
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
    const key = options.keyGenerator(req);
    const existing = store.get(key);

    if (!existing || existing.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.max) {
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

    if (entry && entry.resetAt > now && entry.count >= options.max) {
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
