export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Very weak" | "Weak" | "Fair" | "Good" | "Strong";
  checks: {
    minLength: boolean;
    maxLength: boolean;
    hasVariety: boolean;
  };
}

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Basic client-side email format validation for form usability.
 */
export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

/**
 * Evaluates password strength for 12-128 character passwords and passphrases
 * without forcing arbitrary character-class combinations.
 */
export function evaluatePasswordStrength(password: string): PasswordStrength {
  const checks = {
    minLength: password.length >= PASSWORD_MIN_LENGTH,
    maxLength: password.length <= PASSWORD_MAX_LENGTH,
    hasVariety: new Set(password).size >= 6,
  };

  if (password.length === 0) {
    return { score: 0, label: "Very weak", checks };
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    return { score: 1, label: "Weak", checks };
  }

  if (!checks.hasVariety) {
    return { score: 1, label: "Weak", checks };
  }

  if (password.length >= 20) {
    return { score: 4, label: "Strong", checks };
  }

  if (password.length >= 16) {
    return { score: 3, label: "Good", checks };
  }

  return { score: 2, label: "Fair", checks };
}

/**
 * Sanitizes internal redirect paths to prevent open-redirect vulnerabilities.
 */
export function sanitizeInternalRedirect(
  target: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!target) return fallback;
  const trimmed = target.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  return trimmed;
}
