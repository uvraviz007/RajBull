const SENSITIVE_KEY_PATTERN =
  /password|passphrase|hash|token|secret|recovery|credential|cookie|authorization|smtp|key|signature|card|cvv|pin|vpa|upi|account_number|bank_account/i;

/**
 * Recursively redacts sensitive fields from objects before writing audit logs or diagnostics.
 */
export function sanitizeMetadata(value: unknown, depth = 0): unknown {
  if (depth > 4) {
    return '[TRUNCATED]';
  }

  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeMetadata(item, depth + 1));
  }

  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = sanitizeMetadata(entry, depth + 1);
      }
    }
    return result;
  }

  return '[UNSUPPORTED]';
}
