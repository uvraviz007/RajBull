import type { Request, Response } from 'express';
import {
  buildClearCookieOptions,
  buildCsrfSeedCookieOptions,
  buildSessionCookieOptions,
  COOKIE_NAMES,
} from '../config/security.js';
import {
  customerLoginFailureLimiter,
} from '../middleware/rateLimit.middleware.js';
import { issueCsrfTokenForContext, resolveCsrfAuthContext } from '../middleware/csrf.middleware.js';
import { recordAuditEvent } from '../services/audit.service.js';
import {
  changeCustomerPassword,
  forgotCustomerPassword,
  loginCustomer,
  registerCustomer,
  resendCustomerVerification,
  resetCustomerPassword,
  revokeAllSessionsWithAudit,
  verifyCustomerEmail,
} from '../services/auth.service.js';
import { revokeSessionByRawToken } from '../services/session.service.js';
import { generateOpaqueToken, hashToken } from '../utils/token.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '../validators/auth.validator.js';

function ensureCsrfSeed(req: Request, res: Response): string {
  const cookies = (req.cookies as Record<string, string | undefined> | undefined) ?? {};
  const existing = cookies[COOKIE_NAMES.CSRF_SEED];
  if (existing && existing.length >= 32) {
    return existing;
  }
  const freshSeed = generateOpaqueToken(32);
  res.cookie(COOKIE_NAMES.CSRF_SEED, freshSeed, buildCsrfSeedCookieOptions());
  return freshSeed;
}

export function getCsrfToken(req: Request, res: Response): void {
  const seed = ensureCsrfSeed(req, res);
  const authContext = resolveCsrfAuthContext(req);
  const csrfToken = issueCsrfTokenForContext(seed, authContext);

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.status(200).json({
    success: true,
    message: 'CSRF token issued',
    data: { csrfToken },
  });
}

export async function register(req: Request, res: Response): Promise<void> {
  const parsed = registerSchema.parse(req.body);
  const result = await registerCustomer({
    fullName: parsed.fullName,
    email: parsed.email,
    password: parsed.password,
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: result.message,
    data: {},
  });
}

export async function verifyEmail(req: Request, res: Response): Promise<void> {
  const parsed = verifyEmailSchema.parse(req.body);
  const result = await verifyCustomerEmail(parsed.token, req.ip);

  res.status(200).json({
    success: true,
    message: 'Email address verified successfully. You may now log in.',
    data: { email: result.email },
  });
}

export async function resendVerification(req: Request, res: Response): Promise<void> {
  const parsed = resendVerificationSchema.parse(req.body);
  const result = await resendCustomerVerification(parsed.email, req.ip);

  res.status(200).json({
    success: true,
    message: result.message,
    data: {},
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.parse(req.body);

  try {
    const { session, user } = await loginCustomer({
      email: parsed.email,
      password: parsed.password,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    customerLoginFailureLimiter.reset(req);

    res.cookie(
      COOKIE_NAMES.CUSTOMER_SESSION,
      session.rawToken,
      buildSessionCookieOptions(session.maxAgeMs, '/'),
    );

    const seed = ensureCsrfSeed(req, res);
    const nextAuthContext = `customer:${hashToken(session.rawToken).slice(0, 24)}`;
    const csrfToken = issueCsrfTokenForContext(seed, nextAuthContext);

    res.status(200).json({
      success: true,
      message: 'Signed in successfully',
      data: { user, csrfToken },
    });
  } catch (error) {
    customerLoginFailureLimiter.recordFailure(req);
    throw error;
  }
}

export function getMe(req: Request, res: Response): void {
  const auth = req.auth!;
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');

  res.status(200).json({
    success: true,
    user: {
      id: auth.userId,
      fullName: auth.fullName,
      email: auth.email,
      role: auth.role,
      emailVerified: auth.emailVerified,
    },
  });
}

export async function logout(req: Request, res: Response): Promise<void> {
  const cookies = (req.cookies as Record<string, string | undefined> | undefined) ?? {};
  const rawToken = cookies[COOKIE_NAMES.CUSTOMER_SESSION];
  const userId = await revokeSessionByRawToken(rawToken);

  if (userId) {
    await recordAuditEvent({
      actorUserId: userId,
      action: 'CUSTOMER_LOGOUT',
      resourceType: 'Session',
      resourceId: userId,
      ipAddress: req.ip,
    });
  }

  res.clearCookie(COOKIE_NAMES.CUSTOMER_SESSION, buildClearCookieOptions('/'));
  const seed = ensureCsrfSeed(req, res);
  const csrfToken = issueCsrfTokenForContext(seed, 'anon');

  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
    data: { csrfToken },
  });
}

export async function logoutAll(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  await revokeAllSessionsWithAudit(auth.userId, 'CUSTOMER_LOGOUT_ALL', req.ip);

  res.clearCookie(COOKIE_NAMES.CUSTOMER_SESSION, buildClearCookieOptions('/'));
  const seed = ensureCsrfSeed(req, res);
  const csrfToken = issueCsrfTokenForContext(seed, 'anon');

  res.status(200).json({
    success: true,
    message: 'All sessions have been revoked',
    data: { csrfToken },
  });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const parsed = forgotPasswordSchema.parse(req.body);
  const result = await forgotCustomerPassword(parsed.email, req.ip);

  res.status(200).json({
    success: true,
    message: result.message,
    data: {},
  });
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const parsed = resetPasswordSchema.parse(req.body);
  await resetCustomerPassword({
    token: parsed.token,
    password: parsed.password,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'Password reset successfully. Please sign in with your new password.',
    data: {},
  });
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  const parsed = changePasswordSchema.parse(req.body);

  await changeCustomerPassword({
    userId: auth.userId,
    currentPassword: parsed.currentPassword,
    newPassword: parsed.newPassword,
    ipAddress: req.ip,
  });

  res.clearCookie(COOKIE_NAMES.CUSTOMER_SESSION, buildClearCookieOptions('/'));
  const seed = ensureCsrfSeed(req, res);
  const csrfToken = issueCsrfTokenForContext(seed, 'anon');

  res.status(200).json({
    success: true,
    message: 'Password updated successfully. Please sign in again.',
    data: { csrfToken },
  });
}
