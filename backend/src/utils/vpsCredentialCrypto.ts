import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

export interface EncryptedVpsCredentialPayload {
  encryptedCredential: string;
  encryptionNonce: string;
  authenticationTag: string;
  encryptionKeyVersion: number;
}

function decodeKeyMaterial(raw: string, label: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }

  const base64Buf = Buffer.from(trimmed, 'base64');
  if (base64Buf.length === 32 && trimmed.length >= 43) {
    return base64Buf;
  }

  const utf8Buf = Buffer.from(trimmed, 'utf8');
  if (utf8Buf.length === 32) {
    return utf8Buf;
  }

  throw new AppError(
    `${label} must represent a 32-byte key (64 hex chars or 32-byte base64).`,
    500,
    'VPS_CREDENTIAL_ENCRYPTION_MISCONFIGURED',
  );
}

function assertDistinctFromOtherSecrets(candidateRaw: string, candidateKey: Buffer): void {
  const forbiddenRawValues = [
    process.env.SESSION_SECRET ?? env.SESSION_SECRET,
    process.env.MFA_ENCRYPTION_KEY ?? env.MFA_ENCRYPTION_KEY,
  ].filter((v): v is string => Boolean(v && v.trim().length > 0));

  for (const forbidden of forbiddenRawValues) {
    if (forbidden.trim() === candidateRaw.trim()) {
      throw new AppError(
        'VPS_CREDENTIAL_ENCRYPTION_KEY must be distinct from SESSION_SECRET and MFA_ENCRYPTION_KEY.',
        500,
        'VPS_CREDENTIAL_ENCRYPTION_MISCONFIGURED',
      );
    }

    try {
      const forbiddenBuf = decodeKeyMaterial(forbidden, 'FORBIDDEN_KEY');
      if (
        forbiddenBuf.length === candidateKey.length &&
        timingSafeEqual(forbiddenBuf, candidateKey)
      ) {
        throw new AppError(
          'VPS_CREDENTIAL_ENCRYPTION_KEY must not reuse SESSION_SECRET or MFA_ENCRYPTION_KEY material.',
          500,
          'VPS_CREDENTIAL_ENCRYPTION_MISCONFIGURED',
        );
      }
    } catch (err) {
      if (err instanceof AppError && err.code === 'VPS_CREDENTIAL_ENCRYPTION_MISCONFIGURED') {
        if (err.message.includes('must not reuse')) {
          throw err;
        }
      }
    }
  }
}

function getActiveVpsCredentialKey(): { key: Buffer; version: number } {
  const raw =
    env.NODE_ENV === 'test'
      ? process.env.VPS_CREDENTIAL_ENCRYPTION_KEY?.trim()
      : process.env.VPS_CREDENTIAL_ENCRYPTION_KEY?.trim() ||
        env.VPS_CREDENTIAL_ENCRYPTION_KEY;
  if (!raw) {
    throw new AppError(
      'VPS_CREDENTIAL_ENCRYPTION_KEY is not configured. Refusing to process VPS credentials without dedicated encryption.',
      500,
      'VPS_CREDENTIAL_ENCRYPTION_UNAVAILABLE',
    );
  }

  const versionRaw =
    process.env.VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION ??
    String(env.VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION);
  const version = Number.parseInt(versionRaw, 10);
  if (!Number.isInteger(version) || version < 1) {
    throw new AppError(
      'VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION must be a positive integer.',
      500,
      'VPS_CREDENTIAL_ENCRYPTION_MISCONFIGURED',
    );
  }

  const key = decodeKeyMaterial(raw, 'VPS_CREDENTIAL_ENCRYPTION_KEY');
  assertDistinctFromOtherSecrets(raw, key);
  return { key, version };
}

function getVpsCredentialKeyForVersion(keyVersion: number): Buffer {
  const active = getActiveVpsCredentialKey();
  if (keyVersion === active.version) {
    return active.key;
  }

  const versionedRaw = process.env[`VPS_CREDENTIAL_ENCRYPTION_KEY_V${keyVersion}`]?.trim();
  if (!versionedRaw) {
    throw new AppError(
      `No VPS credential decryption key is available for key version ${keyVersion}.`,
      500,
      'VPS_CREDENTIAL_ENCRYPTION_UNAVAILABLE',
    );
  }

  const key = decodeKeyMaterial(
    versionedRaw,
    `VPS_CREDENTIAL_ENCRYPTION_KEY_V${keyVersion}`,
  );
  assertDistinctFromOtherSecrets(versionedRaw, key);
  return key;
}

/**
 * Encrypts a VPS credential secret using AES-256-GCM bound to the owning serverId via AAD.
 * Always requires a dedicated VPS_CREDENTIAL_ENCRYPTION_KEY distinct from auth/MFA secrets.
 */
export function encryptVpsCredential(params: {
  serverId: string;
  plaintext: string;
}): EncryptedVpsCredentialPayload {
  if (!params.plaintext || params.plaintext.length === 0) {
    throw new AppError('Credential secret must not be empty', 400, 'VALIDATION_ERROR');
  }

  const { key, version } = getActiveVpsCredentialKey();
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(params.serverId, 'utf8'));

  const encrypted = Buffer.concat([
    cipher.update(params.plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedCredential: encrypted.toString('base64'),
    encryptionNonce: nonce.toString('base64'),
    authenticationTag: authTag.toString('base64'),
    encryptionKeyVersion: version,
  };
}

/**
 * Decrypts a stored VPS credential payload and verifies integrity & serverId AAD binding.
 */
export function decryptVpsCredential(params: {
  serverId: string;
  encryptedCredential: string;
  encryptionNonce: string;
  authenticationTag: string;
  encryptionKeyVersion: number;
}): string {
  const key = getVpsCredentialKeyForVersion(params.encryptionKeyVersion);

  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(params.encryptionNonce, 'base64'),
    );
    decipher.setAAD(Buffer.from(params.serverId, 'utf8'));
    decipher.setAuthTag(Buffer.from(params.authenticationTag, 'base64'));

    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(params.encryptedCredential, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      'Unable to decrypt stored VPS credential safely',
      500,
      'VPS_CREDENTIAL_DECRYPTION_FAILED',
    );
  }
}
