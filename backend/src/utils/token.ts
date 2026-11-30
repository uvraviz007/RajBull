import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

function getSigningSecret(): string {
  if (!env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET is not configured.');
  }
  return env.SESSION_SECRET;
}

/**
 * Generates a cryptographically secure opaque token with >= 256 bits of entropy.
 */
export function generateOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('base64url');
}

/**
 * Hashes opaque session/reset/verification/recovery tokens using HMAC-SHA-256
 * so plaintext tokens are never persisted in PostgreSQL.
 */
export function hashToken(rawToken: string): string {
  return createHmac('sha256', getSigningSecret()).update(rawToken).digest('hex');
}

/**
 * Generates a context-bound CSRF token tied to the browser seed cookie and session context.
 */
export function createCsrfToken(seed: string, authContext: string): string {
  const nonce = randomBytes(16).toString('base64url');
  const signature = createHmac('sha256', getSigningSecret())
    .update(`${seed}:${authContext}:${nonce}`)
    .digest('base64url');
  return `${nonce}.${signature}`;
}

/**
 * Verifies a submitted CSRF token in constant time against expected context.
 */
export function verifyCsrfToken(
  token: string,
  seed: string,
  authContext: string,
): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [nonce, providedSig] = parts;
  if (!nonce || !providedSig) return false;

  const expectedSig = createHmac('sha256', getSigningSecret())
    .update(`${seed}:${authContext}:${nonce}`)
    .digest('base64url');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Generates human-readable single-use recovery codes (e.g., XXXX-XXXX-XXXX).
 */
export function generateRecoveryCodes(count = 10): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes: string[] = [];

  for (let i = 0; i < count; i++) {
    const bytes = randomBytes(12);
    let chars = '';
    for (let j = 0; j < 12; j++) {
      chars += alphabet[(bytes[j] ?? 0) % alphabet.length];
    }
    codes.push(`${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`);
  }

  return codes;
}

export function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}
