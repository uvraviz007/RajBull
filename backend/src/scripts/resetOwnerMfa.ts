import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { env } from '../config/env.js';
import { disconnectPrisma } from '../lib/prisma.js';
import {
  OWNER_MFA_RESET_CONFIRMATION_PHRASE,
  resetOwnerMfaAtomically,
  verifyOwnerCredentialsForMfaReset,
} from '../services/mfa.service.js';

interface InteractivePrompt {
  askVisible: (label: string) => Promise<string>;
  askHidden: (label: string) => Promise<string>;
  close: () => void;
}

/**
 * Uses a single terminal-mode readline interface with a muted Writable stream and
 * zero history retention so Node's stateful ANSI/CSI/bracketed-paste parser matches
 * createOwner.ts without echoing passwords or leaking escape fragments.
 */
function createInteractivePrompt(): InteractivePrompt {
  let muted = false;
  const outputStream = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) {
        process.stdout.write(chunk, encoding);
      }
      callback();
    },
  });

  const rl = createInterface({
    input: process.stdin,
    output: outputStream,
    terminal: true,
    historySize: 0,
  });

  const abortController = new AbortController();
  rl.on('SIGINT', () => {
    muted = false;
    process.stdout.write('\n');
    abortController.abort(new Error('Cancelled by operator'));
  });

  return {
    async askVisible(label: string): Promise<string> {
      muted = false;
      process.stdout.write(label);
      const answer = await rl.question('', { signal: abortController.signal });
      return answer.trim();
    },
    async askHidden(label: string): Promise<string> {
      process.stdout.write(label);
      muted = true;
      try {
        return await rl.question('', { signal: abortController.signal });
      } finally {
        muted = false;
        process.stdout.write('\n');
      }
    },
    close() {
      muted = false;
      rl.close();
    },
  };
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

  const prompt = createInteractivePrompt();

  try {
    console.log('\n=== RAJBULL VPS — Administrative Owner MFA Reset (Development Only) ===\n');

    const rawEmail = await prompt.askVisible('Owner Email: ');
    const email = rawEmail.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      console.error('Invalid email address format.');
      process.exitCode = 1;
      return;
    }

    const password = await prompt.askHidden('Current Owner Password: ');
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

    const confirmation = await prompt.askVisible(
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
    prompt.close();
    await disconnectPrisma();
  }
}

void main();
