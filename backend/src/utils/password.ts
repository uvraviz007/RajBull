import argon2 from 'argon2';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * Balanced Argon2id parameters for ARM64/x86_64 backend servers:
 * 64 MiB memory, 3 iterations, 1 lane.
 */
const ARGON2_OPTIONS = {
  type: argon2.argon2id as 0 | 1 | 2,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
  raw: false as const,
};

const COMMON_BREACHED_PASSWORDS = new Set([
  'password1234',
  'password12345',
  'password123456',
  '123456789012',
  '1234567890123',
  'qwertyuiop12',
  'qwerty123456',
  'letmein12345',
  'welcome12345',
  'admin1234567',
  'administrator',
  'changeme1234',
  'iloveyou1234',
  'rajbull12345',
  'rajbullvps12',
  'passw0rd1234',
  'abc123456789',
  '000000000000',
  '111111111111',
]);

let cachedDummyHash: string | null = null;

/**
 * Evaluates password policy without arbitrary character-class rules,
 * supporting passphrases up to 128 characters while rejecting weak/breached inputs.
 */
export function validatePasswordStrength(
  password: string,
  context?: { email?: string; fullName?: string },
): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters long`;
  }

  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password must not exceed ${PASSWORD_MAX_LENGTH} characters`;
  }

  const normalized = password.trim().toLowerCase();
  if (COMMON_BREACHED_PASSWORDS.has(normalized)) {
    return 'This password is too common. Choose a less predictable password or passphrase.';
  }

  if (/^(.)\1+$/.test(password)) {
    return 'Password cannot consist of a single repeated character.';
  }

  if (context?.email) {
    const localPart = context.email.split('@')[0]?.toLowerCase() ?? '';
    if (localPart.length >= 4 && normalized.includes(localPart)) {
      return 'Password must not contain your email address.';
    }
  }

  if (context?.fullName) {
    const nameTokens = context.fullName
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 4);
    if (nameTokens.some((token) => normalized.includes(token))) {
      return 'Password must not contain parts of your name.';
    }
  }

  return null;
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

/**
 * Runs a constant-shape Argon2id verification against a dummy hash when an account
 * does not exist, reducing timing differences during authentication.
 */
export async function verifyPasswordTimingSafe(password: string): Promise<void> {
  if (!cachedDummyHash) {
    cachedDummyHash = await argon2.hash(
      'rajbull_timing_mitigation_placeholder_secret',
      ARGON2_OPTIONS,
    );
  }
  await verifyPassword(cachedDummyHash, password);
}
