import type { CookieOptions } from 'express';
import { env } from './env.js';

export const COOKIE_NAMES = {
  CUSTOMER_SESSION: 'rb_customer_session',
  OWNER_SESSION: 'rb_owner_session',
  OWNER_MFA_CHALLENGE: 'rb_owner_mfa_challenge',
  CSRF_SEED: 'rb_csrf_seed',
} as const;

/**
 * Computes explicit CORS origin allowlist from environment configuration.
 * Wildcards and arbitrary third-party tunnel origins are rejected.
 */
export function getAllowedOrigins(): string[] {
  const rawList = env.CORS_ALLOWED_ORIGINS
    ? env.CORS_ALLOWED_ORIGINS.split(',').map((origin) => origin.trim())
    : [env.FRONTEND_URL];

  const uniqueOrigins = new Set<string>();
  for (const candidate of rawList) {
    if (!candidate || candidate === '*') continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        uniqueOrigins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origins rather than widening trust.
    }
  }

  return Array.from(uniqueOrigins);
}

export function buildSessionCookieOptions(maxAgeMs: number, path = '/'): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path,
    maxAge: maxAgeMs,
  };
}

export function buildClearCookieOptions(path = '/'): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path,
  };
}

export function buildCsrfSeedCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}
