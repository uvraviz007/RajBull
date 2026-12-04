import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

export interface EncryptedPayload {
  ciphertext: string;
  nonce: string;
  authTag: string;
  keyVersion: number;
}

function decodeMfaKey(raw: string, label: string): Buffer {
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

  throw new Error(`${label} must represent 32 bytes (64 hex chars or 32-byte base64).`);
}

function getActiveMfaEncryptionKey(): { key: Buffer; version: number } {
  const raw = process.env.MFA_ENCRYPTION_KEY?.trim() || env.MFA_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error('MFA_ENCRYPTION_KEY is not configured.');
  }

  const versionRaw =
    process.env.MFA_ENCRYPTION_KEY_VERSION ?? String(env.MFA_ENCRYPTION_KEY_VERSION);
  const version = Number.parseInt(versionRaw, 10);
  if (!Number.isInteger(version) || version < 1) {
    throw new Error('MFA_ENCRYPTION_KEY_VERSION must be a positive integer.');
  }

  return {
    key: decodeMfaKey(raw, 'MFA_ENCRYPTION_KEY'),
    version,
  };
}

function getMfaEncryptionKeyForVersion(keyVersion?: number): Buffer {
  const active = getActiveMfaEncryptionKey();
  if (keyVersion === undefined || keyVersion === active.version) {
    return active.key;
  }

  const versionedRaw = process.env[`MFA_ENCRYPTION_KEY_V${keyVersion}`]?.trim();
  if (!versionedRaw) {
    throw new Error(`No MFA decryption key is available for key version ${keyVersion}.`);
  }

  return decodeMfaKey(versionedRaw, `MFA_ENCRYPTION_KEY_V${keyVersion}`);
}

/**
 * Encrypts sensitive secrets (e.g., TOTP seed) with AES-256-GCM and a fresh 96-bit nonce.
 */
export function encryptSensitiveValue(plaintext: string): EncryptedPayload {
  const { key, version } = getActiveMfaEncryptionKey();
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString('base64'),
    nonce: nonce.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion: version,
  };
}

/**
 * Decrypts AES-256-GCM payloads, verifying integrity via the authentication tag
 * and selecting the matching key version when rotated.
 */
export function decryptSensitiveValue(payload: {
  encryptedSecret: string;
  encryptionNonce: string;
  authenticationTag: string;
  encryptionKeyVersion?: number;
}): string {
  const key = getMfaEncryptionKeyForVersion(payload.encryptionKeyVersion);
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(payload.encryptionNonce, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(payload.authenticationTag, 'base64'));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.encryptedSecret, 'base64')),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}
