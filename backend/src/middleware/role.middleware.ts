import type { NextFunction, Request, Response } from 'express';
import { UserRole } from '@prisma/client';
import { env } from '../config/env.js';
import { recordAuditEvent } from '../services/audit.service.js';
import type { AuthContext } from '../types/index.js';
import { AppError } from '../utils/AppError.js';

export function requireCustomer(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.auth) {
    next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    return;
  }

  if (req.auth.role !== UserRole.CUSTOMER) {
    next(new AppError('Customer account required', 403, 'FORBIDDEN'));
    return;
  }

  next();
}

export async function requireOwner(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.auth) {
    next(new AppError('Owner authentication required', 401, 'UNAUTHORIZED'));
    return;
  }

  if (req.auth.role !== UserRole.OWNER) {
    await recordAuditEvent({
      actorUserId: req.auth.userId,
      action: 'UNAUTHORIZED_ADMIN_ACCESS_ATTEMPT',
      resourceType: 'AdminRoute',
      resourceId: req.originalUrl,
      ipAddress: req.ip,
    });
    next(new AppError('Insufficient permissions', 403, 'FORBIDDEN'));
    return;
  }

  next();
}

export function requireVerifiedEmail(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.auth) {
    next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    return;
  }

  if (!req.auth.emailVerified) {
    next(
      new AppError(
        'Email verification is required to perform this action',
        403,
        'EMAIL_NOT_VERIFIED',
      ),
    );
    return;
  }

  next();
}

export function requireMfa(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.auth) {
    next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    return;
  }

  if (!req.auth.mfaVerified) {
    next(new AppError('Multi-factor authentication required', 403, 'MFA_REQUIRED'));
    return;
  }

  next();
}

export function requireRecentAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.auth) {
    next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    return;
  }

  if (Date.now() - req.auth.lastAuthAt.getTime() > env.RECENT_AUTH_WINDOW_MS) {
    next(
      new AppError(
        'Recent authentication required for this sensitive operation',
        403,
        'RECENT_AUTH_REQUIRED',
      ),
    );
    return;
  }

  next();
}

/**
 * Reusable resource ownership assertion helper for Phase 5+ APIs to prevent IDOR/BOLA.
 */
export function assertResourceOwner(
  resourceOwnerUserId: string,
  auth: AuthContext,
): void {
  if (auth.role === UserRole.OWNER) {
    return;
  }
  if (resourceOwnerUserId !== auth.userId) {
    throw new AppError('Access to requested resource is denied', 403, 'FORBIDDEN');
  }
}
