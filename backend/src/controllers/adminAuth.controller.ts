import type { Request, Response } from 'express';
import {
  buildClearCookieOptions,
  buildCsrfSeedCookieOptions,
  buildSessionCookieOptions,
  COOKIE_NAMES,
} from '../config/security.js';
import { issueCsrfTokenForContext } from '../middleware/csrf.middleware.js';
import { ownerLoginFailureLimiter } from '../middleware/rateLimit.middleware.js';
import { recordAuditEvent } from '../services/audit.service.js';
import {
  changeOwnerPassword,
  confirmOwnerEnrollmentFromChallenge,
  loginOwnerStepOne,
  startOwnerEnrollmentFromChallenge,
  verifyOwnerLoginFromChallenge,
} from '../services/auth.service.js';
import { regenerateOwnerRecoveryCodes } from '../services/mfa.service.js';
import { revokeSessionByRawToken } from '../services/session.service.js';
import { generateOpaqueToken, hashToken } from '../utils/token.js';
import {
  loginSchema,
  mfaCodeSchema,
  mfaTotpOnlySchema,
  ownerChangePasswordSchema,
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

export async function adminLogin(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.parse(req.body);

  try {
    const challenge = await loginOwnerStepOne({
      email: parsed.email,
      password: parsed.password,
      ipAddress: req.ip,
    });

    ownerLoginFailureLimiter.reset(req);

    // Clear any prior/stale owner session cookie so subsequent challenge-scoped
    // CSRF checks and MFA verification operate solely on the new challenge context.
    res.clearCookie(COOKIE_NAMES.OWNER_SESSION, buildClearCookieOptions('/'));
    res.cookie(
      COOKIE_NAMES.OWNER_MFA_CHALLENGE,
      challenge.rawChallengeToken,
      buildSessionCookieOptions(challenge.maxAgeMs, '/api/admin/auth'),
    );

    const seed = ensureCsrfSeed(req, res);
    const csrfToken = issueCsrfTokenForContext(
      seed,
      `challenge:${hashToken(challenge.rawChallengeToken).slice(0, 24)}`,
    );

    res.status(200).json({
      success: true,
      message: challenge.enrollmentRequired
        ? 'MFA enrollment is required before accessing the owner portal.'
        : 'Enter your authenticator TOTP code or a single-use recovery code.',
      data: {
        mfaRequired: true,
        enrollmentRequired: challenge.enrollmentRequired,
        csrfToken,
      },
    });
  } catch (error) {
    ownerLoginFailureLimiter.recordFailure(req);
    throw error;
  }
}

export async function startMfaEnrollment(req: Request, res: Response): Promise<void> {
  const challenge = req.mfaChallenge!;
  const enrollment = await startOwnerEnrollmentFromChallenge(challenge);

  res.status(200).json({
    success: true,
    message: 'Scan the QR code or enter the setup key in your authenticator app.',
    data: {
      otpauthUri: enrollment.otpauthUri,
      manualEntryKey: enrollment.manualEntryKey,
    },
  });
}

export async function confirmMfaEnrollment(req: Request, res: Response): Promise<void> {
  const challenge = req.mfaChallenge!;
  const parsed = mfaTotpOnlySchema.parse(req.body);

  const { session, user, recoveryCodes } = await confirmOwnerEnrollmentFromChallenge({
    challenge,
    code: parsed.code,
    ipAddress: req.ip,
  });

  res.clearCookie(
    COOKIE_NAMES.OWNER_MFA_CHALLENGE,
    buildClearCookieOptions('/api/admin/auth'),
  );
  res.cookie(
    COOKIE_NAMES.OWNER_SESSION,
    session.rawToken,
    buildSessionCookieOptions(session.maxAgeMs, '/'),
  );

  const seed = ensureCsrfSeed(req, res);
  const csrfToken = issueCsrfTokenForContext(
    seed,
    `owner:${hashToken(session.rawToken).slice(0, 24)}`,
  );

  res.status(200).json({
    success: true,
    message: 'Owner MFA enrolled and authenticated. Store your recovery codes securely—they will not be shown again.',
    data: {
      user,
      recoveryCodes,
      csrfToken,
    },
  });
}

export async function verifyMfaChallenge(req: Request, res: Response): Promise<void> {
  const challenge = req.mfaChallenge!;
  const parsed = mfaCodeSchema.parse(req.body);

  const { session, user, method } = await verifyOwnerLoginFromChallenge({
    challenge,
    code: parsed.code,
    ipAddress: req.ip,
  });

  res.clearCookie(
    COOKIE_NAMES.OWNER_MFA_CHALLENGE,
    buildClearCookieOptions('/api/admin/auth'),
  );
  res.cookie(
    COOKIE_NAMES.OWNER_SESSION,
    session.rawToken,
    buildSessionCookieOptions(session.maxAgeMs, '/'),
  );

  const seed = ensureCsrfSeed(req, res);
  const csrfToken = issueCsrfTokenForContext(
    seed,
    `owner:${hashToken(session.rawToken).slice(0, 24)}`,
  );

  res.status(200).json({
    success: true,
    message: 'Owner authenticated successfully.',
    data: {
      user,
      mfaMethod: method,
      csrfToken,
    },
  });
}

export function getAdminMe(req: Request, res: Response): void {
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
      mfaVerified: auth.mfaVerified,
      lastAuthAt: auth.lastAuthAt.toISOString(),
    },
  });
}

export async function adminLogout(req: Request, res: Response): Promise<void> {
  const cookies = (req.cookies as Record<string, string | undefined> | undefined) ?? {};
  const rawToken = cookies[COOKIE_NAMES.OWNER_SESSION];
  const userId = await revokeSessionByRawToken(rawToken);

  if (userId) {
    await recordAuditEvent({
      actorUserId: userId,
      action: 'OWNER_LOGOUT',
      resourceType: 'Session',
      resourceId: userId,
      ipAddress: req.ip,
    });
  }

  res.clearCookie(COOKIE_NAMES.OWNER_SESSION, buildClearCookieOptions('/'));
  res.clearCookie(
    COOKIE_NAMES.OWNER_MFA_CHALLENGE,
    buildClearCookieOptions('/api/admin/auth'),
  );

  const seed = ensureCsrfSeed(req, res);
  const csrfToken = issueCsrfTokenForContext(seed, 'anon');

  res.status(200).json({
    success: true,
    message: 'Owner logged out successfully',
    data: { csrfToken },
  });
}

export async function regenerateRecoveryCodes(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  const parsed = mfaTotpOnlySchema.parse(req.body);
  const recoveryCodes = await regenerateOwnerRecoveryCodes(
    auth.userId,
    auth.email,
    parsed.code,
  );

  await recordAuditEvent({
    actorUserId: auth.userId,
    action: 'OWNER_RECOVERY_CODES_REGENERATED',
    resourceType: 'MfaRecoveryCode',
    resourceId: auth.userId,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'New recovery codes generated. Store them securely—previous unused codes are now invalid.',
    data: { recoveryCodes },
  });
}

export async function adminChangePassword(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  const parsed = ownerChangePasswordSchema.parse(req.body);

  await changeOwnerPassword({
    userId: auth.userId,
    currentPassword: parsed.currentPassword,
    newPassword: parsed.newPassword,
    mfaCode: parsed.mfaCode,
    ipAddress: req.ip,
  });

  res.clearCookie(COOKIE_NAMES.OWNER_SESSION, buildClearCookieOptions('/'));
  const seed = ensureCsrfSeed(req, res);
  const csrfToken = issueCsrfTokenForContext(seed, 'anon');

  res.status(200).json({
    success: true,
    message: 'Owner password updated. Please sign in again with MFA.',
    data: { csrfToken },
  });
}
