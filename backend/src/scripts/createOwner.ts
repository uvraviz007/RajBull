import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { Prisma, UserRole, UserStatus } from '@prisma/client';
import { disconnectPrisma, getPrismaClient } from '../lib/prisma.js';
import { recordAuditEvent } from '../services/audit.service.js';
import { hashPassword, validatePasswordStrength } from '../utils/password.js';

interface PromptReader {
  askVisible: (label: string) => Promise<string>;
  askHidden: (label: string) => Promise<string>;
  close: () => void;
}

function createPromptReader(): PromptReader {
  if (!process.stdin.isTTY) {
    let loaded = false;
    let lines: string[] = [];
    let index = 0;

    const ensureLines = async () => {
      if (loaded) return;
      const chunks: Buffer[] = [];
      for await (const chunk of process.stdin) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      lines = Buffer.concat(chunks).toString('utf8').split(/\r?\n/);
      loaded = true;
    };

    return {
      async askVisible(label: string): Promise<string> {
        await ensureLines();
        process.stdout.write(`${label}\n`);
        return (lines[index++] ?? '').trim();
      },
      async askHidden(label: string): Promise<string> {
        await ensureLines();
        process.stdout.write(`${label}\n`);
        return lines[index++] ?? '';
      },
      close() {},
    };
  }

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
  });

  return {
    async askVisible(label: string): Promise<string> {
      muted = false;
      process.stdout.write(label);
      const answer = await rl.question('');
      return answer.trim();
    },
    async askHidden(label: string): Promise<string> {
      process.stdout.write(label);
      muted = true;
      const answer = await rl.question('');
      muted = false;
      process.stdout.write('\n');
      return answer;
    },
    close() {
      rl.close();
    },
  };
}

async function main(): Promise<void> {
  const prisma = getPrismaClient();
  const prompt = createPromptReader();

  try {
    const existingOwner = await prisma.user.findFirst({
      where: { role: UserRole.OWNER, deletedAt: null },
      select: { id: true },
    });

    if (existingOwner) {
      console.error('An active OWNER account already exists. Only one owner is permitted.');
      process.exitCode = 1;
      return;
    }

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
    prompt.close();
    await disconnectPrisma();
  }
}

void main();
