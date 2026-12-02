import type { NextFunction, Request, Response } from 'express';
import { COOKIE_NAMES, getAllowedOrigins } from '../config/security.js';
import { AppError } from '../utils/AppError.js';
import { createCsrfToken, hashToken, verifyCsrfToken } from '../utils/token.js';

/**
 * Computes the CSRF context identifier from the active session or challenge cookie
 * for the current route scope, binding tokens to authentication state.
 */
export function resolveCsrfAuthContext(req: Request): string {
  const cookies = (req.cookies as Record<string, string | undefined> | undefined) ?? {};
  const isAdminScope = req.originalUrl.startsWith('/api/admin');

  if (isAdminScope) {
    const challengeCookie = cookies[COOKIE_NAMES.OWNER_MFA_CHALLENGE];
    if (req.originalUrl.startsWith('/api/admin/auth/mfa/') && challengeCookie) {
      return `challenge:${hashToken(challengeCookie).slice(0, 24)}`;
    }
    const ownerCookie = cookies[COOKIE_NAMES.OWNER_SESSION];
    if (ownerCookie) {
      return `owner:${hashToken(ownerCookie).slice(0, 24)}`;
    }
    if (challengeCookie) {
      return `challenge:${hashToken(challengeCookie).slice(0, 24)}`;
    }
    return 'anon';
  }

  const customerCookie = cookies[COOKIE_NAMES.CUSTOMER_SESSION];
  if (customerCookie) {
    return `customer:${hashToken(customerCookie).slice(0, 24)}`;
  }

  return 'anon';
}

export function issueCsrfTokenForContext(seed: string, authContext: string): string {
  return createCsrfToken(seed, authContext);
}

/**
 * Enforces Origin/Referer allowlist (when present) and context-bound signed
 * double-submit CSRF token validation on state-changing requests.
 */
export function requireCsrf(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');
  const allowedOrigins = getAllowedOrigins();

  if (originHeader) {
    if (!allowedOrigins.includes(originHeader)) {
      next(new AppError('Untrusted request origin', 403, 'UNTRUSTED_ORIGIN'));
      return;
    }
  } else if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin;
      if (!allowedOrigins.includes(refOrigin)) {
        next(new AppError('Untrusted request referer', 403, 'UNTRUSTED_ORIGIN'));
        return;
      }
    } catch {
      next(new AppError('Invalid request referer', 403, 'UNTRUSTED_ORIGIN'));
      return;
    }
  }

  const cookies = (req.cookies as Record<string, string | undefined> | undefined) ?? {};
  const seed = cookies[COOKIE_NAMES.CSRF_SEED];
  const headerToken = req.get('x-csrf-token');

  if (!seed || !headerToken) {
    next(new AppError('Missing CSRF token', 403, 'CSRF_INVALID'));
    return;
  }

  const authContext = resolveCsrfAuthContext(req);
  if (!verifyCsrfToken(headerToken, seed, authContext)) {
    next(new AppError('Invalid CSRF token', 403, 'CSRF_INVALID'));
    return;
  }

  next();
}
