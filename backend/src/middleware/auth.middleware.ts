import type { NextFunction, Request, Response } from 'express';
import { MfaChallengePurpose, UserRole } from '@prisma/client';
import { COOKIE_NAMES } from '../config/security.js';
import { validateOwnerMfaChallenge } from '../services/auth.service.js';
import { validateSessionToken } from '../services/session.service.js';
import { AppError } from '../utils/AppError.js';

function getCookies(req: Request): Record<string, string | undefined> {
  return (req.cookies as Record<string, string | undefined> | undefined) ?? {};
}

/**
 * Validates the appropriate session cookie against PostgreSQL and attaches
 * sanitized auth context to req.auth. Rejects expired, revoked, or inactive accounts.
 */
export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const cookies = getCookies(req);
    const isAdminScope = req.originalUrl.startsWith('/api/admin');
    const cookieName = isAdminScope
      ? COOKIE_NAMES.OWNER_SESSION
      : COOKIE_NAMES.CUSTOMER_SESSION;
    const expectedRole = isAdminScope ? UserRole.OWNER : UserRole.CUSTOMER;

    const rawToken = cookies[cookieName];
    const authContext = await validateSessionToken(rawToken, expectedRole);

    if (!authContext) {
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }

    req.auth = authContext;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Validates the short-lived HTTP-only owner MFA challenge cookie.
 */
export function requireOwnerChallenge(purpose: MfaChallengePurpose) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const cookies = getCookies(req);
      const rawChallenge = cookies[COOKIE_NAMES.OWNER_MFA_CHALLENGE];
      const challenge = await validateOwnerMfaChallenge(rawChallenge, purpose);
      req.mfaChallenge = challenge;
      next();
    } catch (error) {
      next(error);
    }
  };
}
