import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { Prisma, UserRole, UserStatus } from '@prisma/client';

interface PromptReader {
  askVisible: (label: string) => Promise<string>;
  askHidden: (label: string) => Promise<string>;
  close: () => void;
}

function configureTargetDatabaseFromArgs(): boolean {
  const useTestDb = process.argv.slice(2).includes('--test-db');
  if (!useTestDb) {
    return false;
  }

  const testUrl = process.env.TEST_DATABASE_URL?.trim();
  if (!testUrl) {
    throw new Error(
      'TEST_DATABASE_URL must be configured before running createOwner.ts --test-db.',
    );
  }

  const parsed = new URL(testUrl);
  if (parsed.pathname !== '/rajbull_vps_test') {
    throw new Error(
      `Safety guard blocked execution: TEST_DATABASE_URL must target /rajbull_vps_test (got "${parsed.pathname}").`,
    );
  }

  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = testUrl;
  return true;
}

/**
 * Line-oriented readline prompt supporting both interactive TTYs and non-TTY streams
 * without buffering all of stdin up front (which hangs waiting for EOF before prompting).
 */
function createPromptReader(): PromptReader {
  const isInteractiveTty = Boolean(process.stdin.isTTY && process.stdout.isTTY);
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
    terminal: isInteractiveTty,
    historySize: 0,
  });

  const abortController = new AbortController();
  rl.on('SIGINT', () => {
    muted = false;
    process.stdout.write('\n');
    abortController.abort(new Error('Cancelled by operator'));
  });

  const writeLabel = (label: string): void => {
    process.stdout.write(isInteractiveTty ? label : `${label}\n`);
  };

  return {
    async askVisible(label: string): Promise<string> {
      muted = false;
      writeLabel(label);
      const answer = await rl.question('', { signal: abortController.signal });
      return answer.trim();
    },
    async askHidden(label: string): Promise<string> {
      writeLabel(label);
      muted = true;
      try {
        return await rl.question('', { signal: abortController.signal });
      } finally {
        muted = false;
        if (isInteractiveTty) {
          process.stdout.write('\n');
        }
      }
    },
    close() {
      muted = false;
      rl.close();
    },
  };
}

async function main(): Promise<void> {
  const requireTestDb = configureTargetDatabaseFromArgs();

  const { disconnectPrisma, getPrismaClient } = await import('../lib/prisma.js');
  const { recordAuditEvent } = await import('../services/audit.service.js');
  const { hashPassword, validatePasswordStrength } = await import('../utils/password.js');

  const prisma = getPrismaClient();
  let prompt: PromptReader | null = null;

  try {
    const dbRows = await prisma.$queryRaw<Array<{ db: string }>>`
      SELECT current_database() AS db
    `;
    const activeDb = dbRows[0]?.db;

    if ((requireTestDb || process.env.NODE_ENV === 'test') && activeDb !== 'rajbull_vps_test') {
      console.error(
        `Safety guard aborted: connected database is "${activeDb}", expected "rajbull_vps_test".`,
      );
      process.exitCode = 1;
      return;
    }

    console.log(`Target PostgreSQL database: ${activeDb}`);

    const existingOwner = await prisma.user.findFirst({
      where: { role: UserRole.OWNER, deletedAt: null },
      select: { id: true },
    });

    if (existingOwner) {
      console.error(
        `An active OWNER account already exists in "${activeDb}". Only one owner is permitted.`,
      );
      process.exitCode = 1;
      return;
    }

    prompt = createPromptReader();

    const fullName = await prompt.askVisible('Owner Full Name: ');
    if (fullName.length < 2 || fullName.length > 100) {
      console.error('Owner full name must be between 2 and 100 characters.');
      process.exitCode = 1;
      return;
    }

    const rawEmail = await prompt.askVisible('Owner Email: ');
    const email = rawEmail.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      console.error('Invalid email address.');
      process.exitCode = 1;
      return;
    }

    const password = await prompt.askHidden('Owner Password (min 12 chars): ');
    const confirmPassword = await prompt.askHidden('Confirm Owner Password: ');

    if (password !== confirmPassword) {
      console.error('Passwords do not match.');
      process.exitCode = 1;
      return;
    }

    const strengthError = validatePasswordStrength(password, { email, fullName });
    if (strengthError) {
      console.error(strengthError);
      process.exitCode = 1;
      return;
    }

    const passwordHash = await hashPassword(password);

    const owner = await prisma.user.create({
      data: {
        fullName,
        email,
        passwordHash,
        role: UserRole.OWNER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
      select: { id: true, email: true, role: true },
    });

    await recordAuditEvent({
      actorUserId: owner.id,
      action: 'OWNER_ACCOUNT_CREATED',
      resourceType: 'User',
      resourceId: owner.id,
    });

    console.log(`Owner account created successfully for ${owner.email} (id: ${owner.id}).`);
    console.log('Next step: Sign in at /admin/login to complete required TOTP MFA enrollment.');
  } catch (error: unknown) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      console.error('Cannot create owner: an active OWNER or matching email already exists.');
      process.exitCode = 1;
      return;
    }
    console.error(
      'Owner creation failed:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    process.exitCode = 1;
  } finally {
    prompt?.close();
    await disconnectPrisma();
  }
}

void main();
