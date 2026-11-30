import * as OTPAuth from 'otpauth';
import { getPrismaClient } from '../lib/prisma.js';
import { AppError } from '../utils/AppError.js';
import { decryptSensitiveValue, encryptSensitiveValue } from '../utils/encryption.js';
import { generateRecoveryCodes, hashToken, normalizeRecoveryCode } from '../utils/token.js';

const TOTP_ISSUER = 'RAJBULL VPS';
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW = 1;

function createTotpInstance(labelEmail: string, base32Secret: string): OTPAuth.TOTP {
  return new OTPAuth.TOTP({
    issuer: TOTP_ISSUER,
    label: labelEmail,
    algorithm: 'SHA1',
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS,
    secret: OTPAuth.Secret.fromBase32(base32Secret),
  });
}

function computeAcceptedTimeStep(totp: OTPAuth.TOTP, code: string): bigint | null {
  const delta = totp.validate({ token: code.trim(), window: TOTP_WINDOW });
  if (delta === null) {
    return null;
  }
  const currentStep = Math.floor(Date.now() / 1000 / TOTP_PERIOD_SECONDS);
  return BigInt(currentStep + delta);
}

/**
 * Starts TOTP enrollment for the owner, encrypting the generated secret with AES-256-GCM.
 */
export async function startOwnerMfaEnrollment(
  userId: string,
  email: string,
): Promise<{ otpauthUri: string; manualEntryKey: string }> {
  const prisma = getPrismaClient();

  const existing = await prisma.userMfa.findUnique({ where: { userId } });
  if (existing?.isEnabled) {
    throw new AppError('MFA is already enabled for this owner account', 409, 'MFA_ALREADY_ENABLED');
  }

  const secret = new OTPAuth.Secret({ size: 20 });
  const base32Secret = secret.base32;
  const encrypted = encryptSensitiveValue(base32Secret);

  await prisma.userMfa.upsert({
    where: { userId },
    update: {
      encryptedSecret: encrypted.ciphertext,
      encryptionNonce: encrypted.nonce,
      authenticationTag: encrypted.authTag,
      encryptionKeyVersion: encrypted.keyVersion,
      isEnabled: false,
      enrolledAt: null,
      lastAcceptedTimeStep: null,
    },
    create: {
      userId,
      encryptedSecret: encrypted.ciphertext,
      encryptionNonce: encrypted.nonce,
      authenticationTag: encrypted.authTag,
      encryptionKeyVersion: encrypted.keyVersion,
      isEnabled: false,
    },
  });

  const totp = createTotpInstance(email, base32Secret);
  return {
    otpauthUri: totp.toString(),
    manualEntryKey: base32Secret,
  };
}

/**
 * Confirms initial owner TOTP enrollment, prevents replay of the used time step,
 * enables MFA, and generates 10 single-use recovery codes displayed once.
 */
export async function confirmOwnerMfaEnrollment(
  userId: string,
  email: string,
  code: string,
): Promise<{ recoveryCodes: string[] }> {
  const prisma = getPrismaClient();
  const mfaRecord = await prisma.userMfa.findUnique({ where: { userId } });

  if (!mfaRecord) {
    throw new AppError('MFA enrollment has not been started', 400, 'MFA_NOT_STARTED');
  }
  if (mfaRecord.isEnabled) {
    throw new AppError('MFA is already enabled', 409, 'MFA_ALREADY_ENABLED');
  }

  const secretBase32 = decryptSensitiveValue(mfaRecord);
  const totp = createTotpInstance(email, secretBase32);
  const step = computeAcceptedTimeStep(totp, code);

  if (step === null) {
    throw new AppError('Invalid verification code', 401, 'INVALID_MFA_CODE');
  }

  const recoveryCodes = generateRecoveryCodes(10);
  const recoveryRows = recoveryCodes.map((raw) => ({
    userId,
    codeHash: hashToken(normalizeRecoveryCode(raw)),
  }));

  await prisma.$transaction(async (tx) => {
    await tx.userMfa.update({
      where: { userId },
      data: {
        isEnabled: true,
        enrolledAt: new Date(),
        lastAcceptedTimeStep: step,
      },
    });
    await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await tx.mfaRecoveryCode.createMany({ data: recoveryRows });
  });

  return { recoveryCodes };
}

/**
 * Verifies an owner MFA challenge using either a fresh non-replayed TOTP code
 * or a single-use recovery code consumed atomically.
 */
export async function verifyOwnerMfaCodeOrRecovery(
  userId: string,
  email: string,
  rawCode: string,
): Promise<{ method: 'totp' | 'recovery_code' }> {
  const prisma = getPrismaClient();
  const mfaRecord = await prisma.userMfa.findUnique({ where: { userId } });

  if (!mfaRecord || !mfaRecord.isEnabled) {
    throw new AppError('MFA is not configured for this owner account', 403, 'MFA_NOT_CONFIGURED');
  }

  const trimmed = rawCode.trim();
  if (/^\d{6}$/.test(trimmed)) {
    const secretBase32 = decryptSensitiveValue(mfaRecord);
    const totp = createTotpInstance(email, secretBase32);
    const step = computeAcceptedTimeStep(totp, trimmed);

    if (step === null) {
      throw new AppError('Invalid verification code', 401, 'INVALID_MFA_CODE');
    }

    // Atomic anti-replay update: ensure time step strictly advances.
    const updated = await prisma.userMfa.updateMany({
      where: {
        userId,
        isEnabled: true,
        OR: [
          { lastAcceptedTimeStep: null },
          { lastAcceptedTimeStep: { lt: step } },
        ],
      },
      data: { lastAcceptedTimeStep: step },
    });

    if (updated.count === 0) {
      throw new AppError(
        'This verification code has already been used. Wait for the next 30-second code.',
        401,
        'MFA_CODE_REPLAYED',
      );
    }

    return { method: 'totp' };
  }

  const normalizedRecovery = normalizeRecoveryCode(trimmed);
  if (normalizedRecovery.length < 8) {
    throw new AppError('Invalid verification code', 401, 'INVALID_MFA_CODE');
  }

  const codeHash = hashToken(normalizedRecovery);
  const consumed = await prisma.mfaRecoveryCode.updateMany({
    where: {
      userId,
      codeHash,
      usedAt: null,
    },
    data: { usedAt: new Date() },
  });

  if (consumed.count === 0) {
    throw new AppError('Invalid or already used recovery code', 401, 'INVALID_MFA_CODE');
  }

  return { method: 'recovery_code' };
}

/**
 * Strictly verifies a live non-replayed 6-digit TOTP code for sensitive owner actions.
 */
export async function verifyOwnerTotpStrict(
  userId: string,
  email: string,
  totpCode: string,
): Promise<void> {
  const prisma = getPrismaClient();
  const mfaRecord = await prisma.userMfa.findUnique({ where: { userId } });

  if (!mfaRecord || !mfaRecord.isEnabled) {
    throw new AppError('MFA is not enabled', 403, 'MFA_NOT_CONFIGURED');
  }

  const secretBase32 = decryptSensitiveValue(mfaRecord);
  const totp = createTotpInstance(email, secretBase32);
  const step = computeAcceptedTimeStep(totp, totpCode);

  if (step === null) {
    throw new AppError('Invalid MFA verification code', 401, 'INVALID_MFA_CODE');
  }

  const updated = await prisma.userMfa.updateMany({
    where: {
      userId,
      isEnabled: true,
      OR: [
        { lastAcceptedTimeStep: null },
        { lastAcceptedTimeStep: { lt: step } },
      ],
    },
    data: { lastAcceptedTimeStep: step },
  });

  if (updated.count === 0) {
    throw new AppError(
      'This verification code has already been used. Wait for the next code.',
      401,
      'MFA_CODE_REPLAYED',
    );
  }
}

export async function regenerateOwnerRecoveryCodes(
  userId: string,
  email: string,
  totpCode: string,
): Promise<string[]> {
  await verifyOwnerTotpStrict(userId, email, totpCode);

  const prisma = getPrismaClient();
  const recoveryCodes = generateRecoveryCodes(10);
  const rows = recoveryCodes.map((raw) => ({
    userId,
    codeHash: hashToken(normalizeRecoveryCode(raw)),
  }));

  await prisma.$transaction(async (tx) => {
    await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await tx.mfaRecoveryCode.createMany({ data: rows });
  });

  return recoveryCodes;
}
