import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { env } from '../config/env.js';
import { disconnectPrisma } from '../lib/prisma.js';
import {
  OWNER_MFA_RESET_CONFIRMATION_PHRASE,
  resetOwnerMfaAtomically,
  verifyOwnerCredentialsForMfaReset,
} from '../services/mfa.service.js';

async function askVisible(label: string): Promise<string> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });
  try {
    const answer = await rl.question(label);
    return answer.trim();
  } finally {
    rl.close();
  }
}

/**
 * Reads a hidden password directly from the TTY in raw mode so pasted secrets
 * (including bracketed-paste ANSI wrappers), backspaces, and line endings
 * behave reliably across macOS Terminal, iTerm2, and IDE terminals.
 */
async function askHidden(label: string): Promise<string> {
  process.stdout.write(label);

  return new Promise<string>((resolve, reject) => {
    const stdin = process.stdin;
    const wasRaw = Boolean(stdin.isRaw);
    let value = '';
    let settled = false;

    const cleanup = () => {
      stdin.off('data', onData);
      if (stdin.isTTY) {
        stdin.setRawMode(wasRaw);
      }
      stdin.pause();
    };

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      process.stdout.write('\n');
      if (err) {
        reject(err);
      } else {
        resolve(value);
      }
    };

    const stripTerminalEscapes = (raw: string): string => {
      let out = '';
      let i = 0;
      while (i < raw.length) {
        if (raw.charCodeAt(i) === 27 && raw[i + 1] === '[') {
          i += 2;
          while (i < raw.length) {
            const code = raw.charCodeAt(i);
            i += 1;
            if ((code >= 64 && code <= 90) || (code >= 97 && code <= 122) || code === 126) {
              break;
            }
          }
          continue;
        }
        out += raw[i];
        i += 1;
      }
      return out;
    };

    const onData = (chunk: Buffer | string) => {
      const str = stripTerminalEscapes(
        Buffer.isBuffer(chunk) ? chunk.toString('utf8') : chunk,
      );

      for (const ch of str) {
        if (ch === '\u0003') {
          // Ctrl+C
          finish(new Error('Cancelled by operator'));
          return;
        }
        if (ch === '\r' || ch === '\n') {
          finish();
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
          }
          continue;
        }
        if (ch === '\u0015') {
          // Ctrl+U clears current line
          value = '';
          continue;
        }
        if (ch.charCodeAt(0) >= 32) {
          value += ch;
        }
      }
    };

    if (stdin.isTTY) {
      stdin.setRawMode(true);
    }
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function main(): Promise<void> {
  // Reject any command-line arguments to prevent password leakage via shell history / ps.
  if (process.argv.slice(2).length > 0) {
    console.error(
      'Command-line arguments are not accepted. Run `npm run reset:owner-mfa` interactively without arguments.',
    );
    process.exitCode = 1;
    return;
  }

  // Restrict CLI reset to development environments by default.
  if (env.NODE_ENV !== 'development') {
    console.error(
      `Refusing to run reset:owner-mfa when NODE_ENV="${env.NODE_ENV}". This CLI is restricted to development environments; see backend/README.md for the controlled production recovery procedure.`,
    );
    process.exitCode = 1;
    return;
  }

  // Require a live interactive terminal (prevent non-interactive stdin piping).
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(
      'Interactive terminal (TTY) is required to run reset:owner-mfa securely.',
    );
    process.exitCode = 1;
    return;
  }

  try {
    console.log('\n=== RAJBULL VPS — Administrative Owner MFA Reset (Development Only) ===\n');

    const rawEmail = await askVisible('Owner Email: ');
    const email = rawEmail.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      console.error('Invalid email address format.');
      process.exitCode = 1;
      return;
    }

    const password = await askHidden('Current Owner Password: ');
    if (!password) {
      console.error('Password is required.');
      process.exitCode = 1;
      return;
    }

    // Verify owner role, active status, and Argon2id password using shared auth helper.
    await verifyOwnerCredentialsForMfaReset({ email, password });

    console.log('\nWARNING: Resetting owner MFA will immediately perform the following actions:');
    console.log('  - Delete the existing encrypted TOTP MFA configuration (never decrypted or shown).');
    console.log('  - Delete all previously generated single-use MFA recovery codes.');
    console.log('  - Revoke all active owner sessions across every browser/client.');
    console.log('  - Invalidate any pending owner MFA login/enrollment challenges.');
    console.log('  - Require fresh TOTP MFA enrollment on the very next owner login.');
    console.log('  - Preserve the owner account, password, role, verification status, and all business data.\n');

    const confirmation = await askVisible(
      `Type "${OWNER_MFA_RESET_CONFIRMATION_PHRASE}" to confirm: `,
    );

    if (confirmation !== OWNER_MFA_RESET_CONFIRMATION_PHRASE) {
      console.error('Confirmation phrase did not match. Owner MFA reset aborted.');
      process.exitCode = 1;
      return;
    }

    const result = await resetOwnerMfaAtomically({
      email,
      password,
      confirmationPhrase: confirmation,
    });

    console.log(`\nOwner MFA reset completed for ${result.email}.`);
    console.log(`  - MFA record removed: ${result.mfaRecordRemoved}`);
    console.log(`  - Recovery codes invalidated: ${result.purgedRecoveryCodes}`);
    console.log(`  - Active sessions revoked: ${result.revokedSessions}`);
    console.log(`  - Pending challenges invalidated: ${result.consumedChallenges}`);
    console.log('Next step: Sign in via POST /api/admin/auth/login (or /admin/login) to complete mandatory fresh TOTP MFA enrollment.');
  } catch (error: unknown) {
    console.error(
      'Owner MFA reset failed:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    process.exitCode = 1;
  } finally {
    await disconnectPrisma();
  }
}

void main();
