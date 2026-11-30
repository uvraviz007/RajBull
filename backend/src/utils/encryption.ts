import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

export interface EncryptedPayload {
  ciphertext: string;
  nonce: string;
  authTag: string;
  keyVersion: number;
}

function getMfaEncryptionKey(): Buffer {
  const raw = env.MFA_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error('MFA_ENCRYPTION_KEY is not configured.');
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }

  const base64Buf = Buffer.from(raw, 'base64');
  if (base64Buf.length === 32) {
    return base64Buf;
  }

  const utf8Buf = Buffer.from(raw, 'utf8');
  if (utf8Buf.length === 32) {
    return utf8Buf;
  }

  throw new Error('MFA_ENCRYPTION_KEY must represent 32 bytes (64 hex chars or 32-byte base64).');
}

/**
 * Encrypts sensitive secrets (e.g., TOTP seed) with AES-256-GCM and a fresh 96-bit nonce.
 */
export function encryptSensitiveValue(plaintext: string): EncryptedPayload {
  const key = getMfaEncryptionKey();
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString('base64'),
    nonce: nonce.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion: env.MFA_ENCRYPTION_KEY_VERSION,
  };
}

/**
 * Decrypts AES-256-GCM payloads, verifying integrity via the authentication tag.
 */
export function decryptSensitiveValue(payload: {
  encryptedSecret: string;
  encryptionNonce: string;
  authenticationTag: string;
}): string {
  const key = getMfaEncryptionKey();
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
