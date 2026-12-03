import { MfaChallengePurpose, UserRole, UserStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { getPrismaClient } from '../lib/prisma.js';
import type { MfaChallengeContext, SafeUserProfile } from '../types/index.js';
import { AppError } from '../utils/AppError.js';
import {
  hashPassword,
  validatePasswordStrength,
  verifyPassword,
  verifyPasswordTimingSafe,
} from '../utils/password.js';
import { generateOpaqueToken, hashToken } from '../utils/token.js';
import { recordAuditEvent } from './audit.service.js';
import {
  sendPasswordResetEmail,
  sendSecurityNotificationEmail,
  sendVerificationEmail,
} from './email.service.js';
import {
  confirmOwnerMfaEnrollment,
  startOwnerMfaEnrollment,
  verifyOwnerMfaCodeOrRecovery,
  verifyOwnerTotpStrict,
} from './mfa.service.js';
import {
  createSession,
  revokeAllUserSessions,
  type CreatedSession,
} from './session.service.js';

const MAX_MFA_CHALLENGE_ATTEMPTS = 5;

export function toSafeUser(user: {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  emailVerifiedAt: Date | null;
}): SafeUserProfile {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
  };
}

export async function registerCustomer(params: {
  fullName: string;
  email: string;
  password: string;
  ipAddress?: string | null;
}): Promise<{ message: string }> {
  const prisma = getPrismaClient();
  const normalizedEmail = params.email.trim().toLowerCase();

  const strengthError = validatePasswordStrength(params.password, {
    email: normalizedEmail,
    fullName: params.fullName,
  });
  if (strengthError) {
    throw new AppError(strengthError, 400, 'WEAK_PASSWORD');
  }

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  const genericMessage =
    'Registration submitted. Please check your email for verification instructions.';

  if (existing) {
    // Avoid disclosing account existence; preserve existing account untouched.
    await recordAuditEvent({
      actorUserId: null,
      action: 'CUSTOMER_REGISTRATION_DUPLICATE_IGNORED',
      resourceType: 'User',
      resourceId: existing.id,
      ipAddress: params.ipAddress,
    });
    return { message: genericMessage };
  }

  const passwordHash = await hashPassword(params.password);
  const rawVerificationToken = generateOpaqueToken(32);
  const verificationTokenHash = hashToken(rawVerificationToken);
  const expiresAt = new Date(Date.now() + env.EMAIL_VERIFICATION_TTL_MS);

  const createdUser = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName: params.fullName.trim(),
        email: normalizedEmail,
        passwordHash,
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
      },
      select: { id: true, fullName: true, email: true },
    });

    await tx.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: verificationTokenHash,
        expiresAt,
      },
    });

    try {
      const delivered = await sendVerificationEmail(
        user.email,
        user.fullName,
        rawVerificationToken,
      );
      if (!delivered) {
        throw new AppError(
          'Email delivery is currently unavailable. Please try again once the mail server is configured.',
          503,
          'EMAIL_DELIVERY_FAILED',
        );
      }
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      throw new AppError(
        'Unable to send verification email right now. Please ensure the mail server is running and try again.',
        503,
        'EMAIL_DELIVERY_FAILED',
      );
    }

    return user;
  });

  await recordAuditEvent({
    actorUserId: createdUser.id,
    action: 'CUSTOMER_REGISTERED',
    resourceType: 'User',
    resourceId: createdUser.id,
    ipAddress: params.ipAddress,
  });

  return { message: genericMessage };
}

export async function verifyCustomerEmail(
  rawToken: string,
  ipAddress?: string | null,
): Promise<{ email: string }> {
  const prisma = getPrismaClient();
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const record = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          deletedAt: true,
          emailVerifiedAt: true,
        },
      },
    },
  });

  if (
    !record ||
    record.user.deletedAt !== null ||
    record.user.status !== UserStatus.ACTIVE
  ) {
    throw new AppError(
      'Verification link is invalid. Check your email or request a new verification link below.',
      400,
      'INVALID_VERIFICATION_TOKEN',
    );
  }

  if (record.usedAt !== null) {
    if (record.user.emailVerifiedAt !== null) {
      throw new AppError(
        'This email address has already been verified. You may now sign in.',
        400,
        'EMAIL_ALREADY_VERIFIED',
      );
    }
    throw new AppError(
      'This verification link has already been used or was replaced by a newer email. Please open the newest link or request a new one below.',
      400,
      'VERIFICATION_TOKEN_SUPERSEDED',
    );
  }

  if (record.expiresAt <= now) {
    throw new AppError(
      'This verification link has expired. Please request a fresh verification email below.',
      400,
      'VERIFICATION_TOKEN_EXPIRED',
    );
  }

  await prisma.$transaction(async (tx) => {
    const consumed = await tx.emailVerificationToken.updateMany({
      where: {
        id: record.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (consumed.count === 0) {
      throw new AppError(
        'Verification token has already been used.',
        400,
        'EMAIL_ALREADY_VERIFIED',
      );
    }

    await tx.emailVerificationToken.updateMany({
      where: {
        userId: record.userId,
        usedAt: null,
      },
      data: { usedAt: now },
    });

    if (!record.user.emailVerifiedAt) {
      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: now },
      });
    }
  });

  await recordAuditEvent({
    actorUserId: record.userId,
    action: 'EMAIL_VERIFIED',
    resourceType: 'User',
    resourceId: record.userId,
    ipAddress,
  });

  return { email: record.user.email };
}

export async function resendCustomerVerification(
  email: string,
  ipAddress?: string | null,
): Promise<{ message: string }> {
  const prisma = getPrismaClient();
  const normalizedEmail = email.trim().toLowerCase();
  const genericMessage =
    'If an unverified customer account exists for that email, a fresh verification link has been sent.';

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      status: true,
      deletedAt: true,
      emailVerifiedAt: true,
    },
  });

  if (
    !user ||
    user.role !== UserRole.CUSTOMER ||
    user.deletedAt !== null ||
    user.status !== UserStatus.ACTIVE ||
    user.emailVerifiedAt !== null
  ) {
    return { message: genericMessage };
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.EMAIL_VERIFICATION_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: now },
    });
    await tx.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    try {
      const delivered = await sendVerificationEmail(user.email, user.fullName, rawToken);
      if (!delivered) {
        throw new AppError(
          'Email delivery is currently unavailable. Please try again later.',
          503,
          'EMAIL_DELIVERY_FAILED',
        );
      }
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      throw new AppError(
        'Unable to send verification email right now. Please verify the mail server is running.',
        503,
        'EMAIL_DELIVERY_FAILED',
      );
    }
  });

  await recordAuditEvent({
    actorUserId: user.id,
    action: 'VERIFICATION_EMAIL_RESENT',
    resourceType: 'User',
    resourceId: user.id,
    ipAddress,
  });

  return { message: genericMessage };
}

export async function loginCustomer(params: {
  email: string;
  password: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{ session: CreatedSession; user: SafeUserProfile }> {
  const prisma = getPrismaClient();
  const normalizedEmail = params.email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      fullName: true,
      email: true,
      passwordHash: true,
      role: true,
      status: true,
      emailVerifiedAt: true,
      deletedAt: true,
    },
  });

  if (!user) {
    await verifyPasswordTimingSafe(params.password);
    await recordAuditEvent({
      actorUserId: null,
      action: 'CUSTOMER_LOGIN_FAILED',
      resourceType: 'Auth',
      resourceId: 'unknown',
      metadata: { reason: 'user_not_found' },
      ipAddress: params.ipAddress,
    });
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const passwordValid = await verifyPassword(user.passwordHash, params.password);
  if (!passwordValid) {
    await recordAuditEvent({
      actorUserId: user.id,
      action: 'CUSTOMER_LOGIN_FAILED',
      resourceType: 'User',
      resourceId: user.id,
      metadata: { reason: 'invalid_password' },
      ipAddress: params.ipAddress,
    });
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  // Prevent owner accounts from bypassing the owner MFA login route.
  if (user.role !== UserRole.CUSTOMER) {
    await recordAuditEvent({
      actorUserId: user.id,
      action: 'OWNER_LOGIN_BYPASS_ATTEMPT',
      resourceType: 'User',
      resourceId: user.id,
      ipAddress: params.ipAddress,
    });
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (user.deletedAt !== null || user.status !== UserStatus.ACTIVE) {
    await recordAuditEvent({
      actorUserId: user.id,
      action: 'CUSTOMER_LOGIN_BLOCKED_STATUS',
      resourceType: 'User',
      resourceId: user.id,
      metadata: { status: user.status },
      ipAddress: params.ipAddress,
    });
    throw new AppError(
      'Your account is currently unavailable. Please contact the administrator.',
      403,
      'ACCOUNT_UNAVAILABLE',
    );
  }

  if (!user.emailVerifiedAt) {
    await recordAuditEvent({
      actorUserId: user.id,
      action: 'CUSTOMER_LOGIN_UNVERIFIED',
      resourceType: 'User',
      resourceId: user.id,
      ipAddress: params.ipAddress,
    });
    throw new AppError(
      'Please verify your email address before signing in.',
      403,
      'EMAIL_NOT_VERIFIED',
    );
  }

  const session = await createSession({
    userId: user.id,
    role: UserRole.CUSTOMER,
    mfaVerified: false,
    userAgent: params.userAgent,
    ipAddress: params.ipAddress,
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  await recordAuditEvent({
    actorUserId: user.id,
    action: 'CUSTOMER_LOGIN_SUCCESS',
    resourceType: 'Session',
    resourceId: session.sessionId,
    ipAddress: params.ipAddress,
  });

  return { session, user: toSafeUser(user) };
}

export async function forgotCustomerPassword(
  email: string,
  ipAddress?: string | null,
): Promise<{ message: string }> {
  const prisma = getPrismaClient();
  const normalizedEmail = email.trim().toLowerCase();
  const genericMessage =
    'If an eligible customer account exists for that email, password reset instructions have been sent.';

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      status: true,
      deletedAt: true,
    },
  });

  if (
    !user ||
    user.role !== UserRole.CUSTOMER ||
    user.deletedAt !== null ||
    user.status !== UserStatus.ACTIVE
  ) {
    return { message: genericMessage };
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.PASSWORD_RESET_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: now },
    });
    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });
  });

  await sendPasswordResetEmail(user.email, user.fullName, rawToken);

  await recordAuditEvent({
    actorUserId: user.id,
    action: 'PASSWORD_RESET_REQUESTED',
    resourceType: 'User',
    resourceId: user.id,
    ipAddress,
  });

  return { message: genericMessage };
}

export async function resetCustomerPassword(params: {
  token: string;
  password: string;
  ipAddress?: string | null;
}): Promise<void> {
  const prisma = getPrismaClient();
  const tokenHash = hashToken(params.token);
  const now = new Date();

  const resetRecord = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  if (
    !resetRecord ||
    resetRecord.usedAt !== null ||
    resetRecord.expiresAt <= now ||
    resetRecord.user.role !== UserRole.CUSTOMER ||
    resetRecord.user.deletedAt !== null ||
    resetRecord.user.status !== UserStatus.ACTIVE
  ) {
    throw new AppError(
      'Password reset token is invalid or has expired.',
      400,
      'INVALID_RESET_TOKEN',
    );
  }

  const strengthError = validatePasswordStrength(params.password, {
    email: resetRecord.user.email,
    fullName: resetRecord.user.fullName,
  });
  if (strengthError) {
    throw new AppError(strengthError, 400, 'WEAK_PASSWORD');
  }

  const newPasswordHash = await hashPassword(params.password);

  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        id: resetRecord.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (consumed.count === 0) {
      throw new AppError(
        'Password reset token has already been used.',
        400,
        'INVALID_RESET_TOKEN',
      );
    }

    await tx.passwordResetToken.updateMany({
      where: { userId: resetRecord.userId, usedAt: null },
      data: { usedAt: now },
    });

    await tx.user.update({
      where: { id: resetRecord.userId },
      data: { passwordHash: newPasswordHash },
    });

    await tx.session.updateMany({
      where: { userId: resetRecord.userId, revokedAt: null },
      data: { revokedAt: now },
    });
  });

  await sendSecurityNotificationEmail(
    resetRecord.user.email,
    resetRecord.user.fullName,
    'Your Password Was Reset',
    'Your RAJBULL VPS account password was successfully reset. Please sign in again with your new password.',
  );

  await recordAuditEvent({
    actorUserId: resetRecord.userId,
    action: 'PASSWORD_RESET_COMPLETED',
    resourceType: 'User',
    resourceId: resetRecord.userId,
    ipAddress: params.ipAddress,
  });
}

export async function changeCustomerPassword(params: {
  userId: string;
  currentPassword: string;
  newPassword: string;
  ipAddress?: string | null;
}): Promise<void> {
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      passwordHash: true,
      role: true,
      status: true,
      deletedAt: true,
    },
  });

  if (!user || user.role !== UserRole.CUSTOMER || user.deletedAt !== null || user.status !== UserStatus.ACTIVE) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }

  const valid = await verifyPassword(user.passwordHash, params.currentPassword);
  if (!valid) {
    throw new AppError('Current password is incorrect', 401, 'INVALID_CREDENTIALS');
  }

  if (params.currentPassword === params.newPassword) {
    throw new AppError(
      'New password must be different from your current password',
      400,
      'PASSWORD_REUSE',
    );
  }

  const strengthError = validatePasswordStrength(params.newPassword, {
    email: user.email,
    fullName: user.fullName,
  });
  if (strengthError) {
    throw new AppError(strengthError, 400, 'WEAK_PASSWORD');
  }

  const newHash = await hashPassword(params.newPassword);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });
    await tx.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });
  });

  await sendSecurityNotificationEmail(
    user.email,
    user.fullName,
    'Your Password Was Changed',
    'Your RAJBULL VPS account password was changed. You must sign in again.',
  );

  await recordAuditEvent({
    actorUserId: user.id,
    action: 'PASSWORD_CHANGED',
    resourceType: 'User',
    resourceId: user.id,
    ipAddress: params.ipAddress,
  });
}

/**
 * Verifies an active, non-deleted OWNER account's email and Argon2id password hash.
 * Shared by both API owner login (Step 1) and administrative owner MFA reset.
 */
export async function verifyActiveOwnerCredentials(params: {
  email: string;
  password: string;
  auditFailures?: boolean;
  ipAddress?: string | null;
}): Promise<{
  id: string;
  email: string;
  mfaEnabled: boolean;
}> {
  const prisma = getPrismaClient();
  const normalizedEmail = params.email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: { mfa: { select: { isEnabled: true } } },
  });

  if (!user) {
    await verifyPasswordTimingSafe(params.password);
    if (params.auditFailures) {
      await recordAuditEvent({
        actorUserId: null,
        action: 'OWNER_LOGIN_FAILED',
        resourceType: 'AdminAuth',
        resourceId: 'unknown',
        metadata: { reason: 'user_not_found' },
        ipAddress: params.ipAddress,
      });
    }
    throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  const passwordValid = await verifyPassword(user.passwordHash, params.password);
  if (
    !passwordValid ||
    user.role !== UserRole.OWNER ||
    user.deletedAt !== null ||
    user.status !== UserStatus.ACTIVE
  ) {
    if (params.auditFailures) {
      await recordAuditEvent({
        actorUserId: user.id,
        action: 'OWNER_LOGIN_FAILED',
        resourceType: 'User',
        resourceId: user.id,
        metadata: {
          reason:
            user.role !== UserRole.OWNER
              ? 'non_owner_rejected'
              : 'invalid_credentials_or_status',
        },
        ipAddress: params.ipAddress,
      });
    }
    throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  return {
    id: user.id,
    email: user.email,
    mfaEnabled: Boolean(user.mfa?.isEnabled),
  };
}

/**
 * Owner Login Step 1: Validates owner password & status, never creates a session,
 * and issues a short-lived MFA challenge (ENROLLMENT or LOGIN_CHALLENGE).
 */
export async function loginOwnerStepOne(params: {
  email: string;
  password: string;
  ipAddress?: string | null;
}): Promise<{
  rawChallengeToken: string;
  maxAgeMs: number;
  enrollmentRequired: boolean;
}> {
  const prisma = getPrismaClient();
  const user = await verifyActiveOwnerCredentials({
    email: params.email,
    password: params.password,
    auditFailures: true,
    ipAddress: params.ipAddress,
  });

  const enrollmentRequired = !user.mfaEnabled;
  const purpose = enrollmentRequired
    ? MfaChallengePurpose.ENROLLMENT
    : MfaChallengePurpose.LOGIN_CHALLENGE;

  const rawChallengeToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawChallengeToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.MFA_CHALLENGE_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.mfaChallenge.updateMany({
      where: { userId: user.id, consumedAt: null },
      data: { consumedAt: now },
    });

    await tx.mfaChallenge.create({
      data: {
        userId: user.id,
        tokenHash,
        purpose,
        expiresAt,
      },
    });
  });

  return {
    rawChallengeToken,
    maxAgeMs: env.MFA_CHALLENGE_TTL_MS,
    enrollmentRequired,
  };
}

export async function validateOwnerMfaChallenge(
  rawChallengeToken: string | undefined,
  expectedPurpose: MfaChallengePurpose,
): Promise<MfaChallengeContext> {
  if (!rawChallengeToken) {
    throw new AppError('MFA challenge missing or expired', 401, 'MFA_CHALLENGE_REQUIRED');
  }

  const prisma = getPrismaClient();
  const tokenHash = hashToken(rawChallengeToken);
  const now = new Date();

  const challenge = await prisma.mfaChallenge.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  if (
    !challenge ||
    challenge.consumedAt !== null ||
    challenge.expiresAt <= now ||
    challenge.failedAttempts >= MAX_MFA_CHALLENGE_ATTEMPTS ||
    challenge.purpose !== expectedPurpose ||
    challenge.user.role !== UserRole.OWNER ||
    challenge.user.deletedAt !== null ||
    challenge.user.status !== UserStatus.ACTIVE
  ) {
    throw new AppError('MFA challenge is invalid or expired', 401, 'MFA_CHALLENGE_INVALID');
  }

  return {
    challengeId: challenge.id,
    userId: challenge.user.id,
    email: challenge.user.email,
    fullName: challenge.user.fullName,
    purpose: challenge.purpose,
  };
}

export async function startOwnerEnrollmentFromChallenge(
  challenge: MfaChallengeContext,
): Promise<{ otpauthUri: string; manualEntryKey: string }> {
  return startOwnerMfaEnrollment(challenge.userId, challenge.email);
}

export async function confirmOwnerEnrollmentFromChallenge(params: {
  challenge: MfaChallengeContext;
  code: string;
  ipAddress?: string | null;
}): Promise<{
  session: CreatedSession;
  user: SafeUserProfile;
  recoveryCodes: string[];
}> {
  const prisma = getPrismaClient();
  const now = new Date();

  let recoveryCodes: string[];
  try {
    const result = await confirmOwnerMfaEnrollment(
      params.challenge.userId,
      params.challenge.email,
      params.code,
    );
    recoveryCodes = result.recoveryCodes;
  } catch (error) {
    await incrementChallengeAttempt(params.challenge.challengeId);
    await recordAuditEvent({
      actorUserId: params.challenge.userId,
      action: 'OWNER_MFA_VERIFICATION_FAILED',
      resourceType: 'MfaChallenge',
      resourceId: params.challenge.challengeId,
      metadata: { purpose: 'ENROLLMENT' },
      ipAddress: params.ipAddress,
    });
    throw error;
  }

  const consumed = await prisma.mfaChallenge.updateMany({
    where: {
      id: params.challenge.challengeId,
      consumedAt: null,
    },
    data: { consumedAt: now },
  });

  if (consumed.count === 0) {
    throw new AppError('MFA challenge already consumed', 401, 'MFA_CHALLENGE_INVALID');
  }

  const user = await prisma.user.update({
    where: { id: params.challenge.userId },
    data: { lastLoginAt: now },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      emailVerifiedAt: true,
    },
  });

  const session = await createSession({
    userId: user.id,
    role: UserRole.OWNER,
    mfaVerified: true,
  });

  await recordAuditEvent({
    actorUserId: user.id,
    action: 'OWNER_MFA_ENROLLED',
    resourceType: 'UserMfa',
    resourceId: user.id,
    ipAddress: params.ipAddress,
  });

  await recordAuditEvent({
    actorUserId: user.id,
    action: 'OWNER_LOGIN_SUCCESS',
    resourceType: 'Session',
    resourceId: session.sessionId,
    ipAddress: params.ipAddress,
  });

  return { session, user: toSafeUser(user), recoveryCodes };
}

export async function verifyOwnerLoginFromChallenge(params: {
  challenge: MfaChallengeContext;
  code: string;
  ipAddress?: string | null;
}): Promise<{
  session: CreatedSession;
  user: SafeUserProfile;
  method: 'totp' | 'recovery_code';
}> {
  const prisma = getPrismaClient();
  const now = new Date();

  let method: 'totp' | 'recovery_code';
  try {
    const verification = await verifyOwnerMfaCodeOrRecovery(
      params.challenge.userId,
      params.challenge.email,
      params.code,
    );
    method = verification.method;
  } catch (error) {
    await incrementChallengeAttempt(params.challenge.challengeId);
    await recordAuditEvent({
      actorUserId: params.challenge.userId,
      action: 'OWNER_MFA_VERIFICATION_FAILED',
      resourceType: 'MfaChallenge',
      resourceId: params.challenge.challengeId,
      metadata: { purpose: 'LOGIN_CHALLENGE' },
      ipAddress: params.ipAddress,
    });
    throw error;
  }

  const consumed = await prisma.mfaChallenge.updateMany({
    where: {
      id: params.challenge.challengeId,
      consumedAt: null,
    },
    data: { consumedAt: now },
  });

  if (consumed.count === 0) {
    throw new AppError('MFA challenge already consumed', 401, 'MFA_CHALLENGE_INVALID');
  }

  const user = await prisma.user.update({
    where: { id: params.challenge.userId },
    data: { lastLoginAt: now },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      emailVerifiedAt: true,
    },
  });

  const session = await createSession({
    userId: user.id,
    role: UserRole.OWNER,
    mfaVerified: true,
  });

  await recordAuditEvent({
    actorUserId: user.id,
    action: 'OWNER_LOGIN_SUCCESS',
    resourceType: 'Session',
    resourceId: session.sessionId,
    metadata: { mfaMethod: method },
    ipAddress: params.ipAddress,
  });

  return { session, user: toSafeUser(user), method };
}

export async function changeOwnerPassword(params: {
  userId: string;
  currentPassword: string;
  newPassword: string;
  mfaCode: string;
  ipAddress?: string | null;
}): Promise<void> {
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      passwordHash: true,
      role: true,
      status: true,
      deletedAt: true,
    },
  });

  if (!user || user.role !== UserRole.OWNER || user.deletedAt !== null || user.status !== UserStatus.ACTIVE) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }

  const valid = await verifyPassword(user.passwordHash, params.currentPassword);
  if (!valid) {
    throw new AppError('Current password is incorrect', 401, 'INVALID_CREDENTIALS');
  }

  await verifyOwnerTotpStrict(user.id, user.email, params.mfaCode);

  if (params.currentPassword === params.newPassword) {
    throw new AppError(
      'New password must be different from your current password',
      400,
      'PASSWORD_REUSE',
    );
  }

  const strengthError = validatePasswordStrength(params.newPassword, {
    email: user.email,
    fullName: user.fullName,
  });
  if (strengthError) {
    throw new AppError(strengthError, 400, 'WEAK_PASSWORD');
  }

  const newHash = await hashPassword(params.newPassword);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });
    await tx.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });
  });

  await sendSecurityNotificationEmail(
    user.email,
    user.fullName,
    'Owner Password Changed',
    'Your RAJBULL VPS owner password was updated. All existing owner sessions have been revoked.',
  );

  await recordAuditEvent({
    actorUserId: user.id,
    action: 'OWNER_PASSWORD_CHANGED',
    resourceType: 'User',
    resourceId: user.id,
    ipAddress: params.ipAddress,
  });
}

async function incrementChallengeAttempt(challengeId: string): Promise<void> {
  const prisma = getPrismaClient();
  const updated = await prisma.mfaChallenge.update({
    where: { id: challengeId },
    data: { failedAttempts: { increment: 1 } },
    select: { failedAttempts: true },
  });

  if (updated.failedAttempts >= MAX_MFA_CHALLENGE_ATTEMPTS) {
    await prisma.mfaChallenge.updateMany({
      where: { id: challengeId, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  }
}

export async function revokeAllSessionsWithAudit(
  userId: string,
  action: string,
  ipAddress?: string | null,
): Promise<number> {
  const count = await revokeAllUserSessions(userId);
  await recordAuditEvent({
    actorUserId: userId,
    action,
    resourceType: 'Session',
    resourceId: userId,
    metadata: { revokedCount: count },
    ipAddress,
  });
  return count;
}
