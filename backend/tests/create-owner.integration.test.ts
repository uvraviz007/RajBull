import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import 'dotenv/config';
import { UserRole, UserStatus } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
if (!process.env.DATABASE_URL?.endsWith('/rajbull_vps_test')) {
  throw new Error(
    'Safety guard: create-owner integration test must only run against rajbull_vps_test (set TEST_DATABASE_URL).',
  );
}

const execFileAsync = promisify(execFile);

const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { verifyPassword } = await import('../src/utils/password.js');

const prisma = getPrismaClient();
const TEST_EMAIL_PREFIX = 'owner-cli-test-';

/**
 * Removes only owner accounts & audit entries created by this test file so
 * seeded provisioning fixtures in rajbull_vps_test remain untouched.
 */
async function cleanupTestCreatedOwners(): Promise<void> {
  const testOwners = await prisma.user.findMany({
    where: {
      email: { startsWith: TEST_EMAIL_PREFIX },
    },
    select: { id: true },
  });

  if (testOwners.length === 0) {
    return;
  }

  const ownerIds = testOwners.map((u) => u.id);

  await prisma.$executeRawUnsafe(
    'ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_immutable_trigger"',
  );
  try {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: ownerIds } },
          { resourceId: { in: ownerIds } },
        ],
      },
    });
  } finally {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_immutable_trigger"',
    );
  }

  await prisma.user.deleteMany({
    where: { id: { in: ownerIds } },
  });
}

describe('Create Owner CLI (createOwner.ts) Focused Suite', () => {
  beforeEach(async () => {
    await cleanupTestCreatedOwners();
  });

  afterAll(async () => {
    await cleanupTestCreatedOwners();
    await disconnectPrisma();
  });

  it('prompts immediately in an interactive PTY targeting rajbull_vps_test, masks password, and creates owner without touching fixtures', async () => {
    const ordersBefore = await prisma.order.count();
    const testEmail = `${TEST_EMAIL_PREFIX}pty@rajbull.test`;
    const testPassword = 'RajbullSecretPhrase#9182!Zx';

    const ptyDriver = `
import os, pty, select, sys, time

full_name, email, password = sys.argv[1:4]
pid, fd = pty.fork()
if pid == 0:
    os.execvp("npx", ["npx", "tsx", "src/scripts/createOwner.ts", "--test-db"])
else:
    out = bytearray()
    def read_until(marker, timeout=10.0):
        deadline = time.time() + timeout
        while marker not in out:
            remaining = deadline - time.time()
            if remaining <= 0:
                raise TimeoutError(f"Timed out waiting for {marker!r}; got: {bytes(out)!r}")
            r, _, _ = select.select([fd], [], [], remaining)
            if fd in r:
                chunk = os.read(fd, 4096)
                if not chunk:
                    raise EOFError(f"EOF waiting for {marker!r}; got: {bytes(out)!r}")
                out.extend(chunk)

    read_until(b"Owner Full Name:")
    os.write(fd, (full_name + "\\r").encode("utf8"))
    read_until(b"Owner Email:")
    os.write(fd, (email + "\\r").encode("utf8"))
    read_until(b"Owner Password (min 12 chars):")
    os.write(fd, (password + "\\r").encode("utf8"))
    read_until(b"Confirm Owner Password:")
    os.write(fd, (password + "\\r").encode("utf8"))

    deadline = time.time() + 10.0
    while time.time() < deadline:
        r, _, _ = select.select([fd], [], [], 0.5)
        if fd in r:
            try:
                chunk = os.read(fd, 4096)
                if not chunk:
                    break
                out.extend(chunk)
            except OSError:
                break
        else:
            done_pid, status = os.waitpid(pid, os.WNOHANG)
            if done_pid == pid:
                sys.stdout.write(out.decode("utf8", "replace"))
                sys.exit(os.waitstatus_to_exitcode(status))
    os.close(fd)
    _, status = os.waitpid(pid, 0)
    sys.stdout.write(out.decode("utf8", "replace"))
    sys.exit(os.waitstatus_to_exitcode(status))
`;

    const { stdout } = await execFileAsync(
      'python3',
      ['-c', ptyDriver, 'Test Phase9 Owner', testEmail, testPassword],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'test',
          DATABASE_URL: process.env.TEST_DATABASE_URL,
        },
      },
    );

    expect(stdout).toContain('Target PostgreSQL database: rajbull_vps_test');
    expect(stdout).toContain('Owner Full Name:');
    expect(stdout).toContain(`Owner account created successfully for ${testEmail}`);
    expect(stdout).not.toContain(testPassword);

    const created = await prisma.user.findUniqueOrThrow({
      where: { email: testEmail },
    });
    expect(created.role).toBe(UserRole.OWNER);
    expect(created.status).toBe(UserStatus.ACTIVE);
    expect(created.emailVerifiedAt).not.toBeNull();
    expect(await verifyPassword(created.passwordHash, testPassword)).toBe(true);

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { actorUserId: created.id, action: 'OWNER_ACCOUNT_CREATED' },
    });
    expect(audit.resourceId).toBe(created.id);

    // Seeded fixtures remain completely intact
    expect(await prisma.order.count()).toBe(ordersBefore);
  });

  it('prompts immediately line-by-line even when stdin is non-TTY without hanging for EOF', async () => {
    const testEmail = `${TEST_EMAIL_PREFIX}nontty@rajbull.test`;
    const testPassword = 'RajbullPipeSecret#7361!Qp';

    const child = spawn(
      'npx',
      ['tsx', 'src/scripts/createOwner.ts', '--test-db'],
      {
        cwd: process.cwd(),
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          NODE_ENV: 'test',
          DATABASE_URL: process.env.TEST_DATABASE_URL,
        },
      },
    );

    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
    });

    const waitForPrompt = async (marker: string, timeoutMs = 8000): Promise<void> => {
      const start = Date.now();
      while (!output.includes(marker)) {
        if (Date.now() - start > timeoutMs) {
          child.kill('SIGTERM');
          throw new Error(`Timed out waiting for "${marker}"; output so far:\n${output}`);
        }
        await new Promise((r) => setTimeout(r, 50));
      }
    };

    try {
      await waitForPrompt('Owner Full Name:');
      child.stdin.write('NonTTY Test Owner\n');

      await waitForPrompt('Owner Email:');
      child.stdin.write(`${testEmail}\n`);

      await waitForPrompt('Owner Password (min 12 chars):');
      child.stdin.write(`${testPassword}\n`);

      await waitForPrompt('Confirm Owner Password:');
      child.stdin.write(`${testPassword}\n`);

      await waitForPrompt('Owner account created successfully');

      const exitCode = await new Promise<number | null>((resolve) => {
        if (child.exitCode !== null) {
          resolve(child.exitCode);
        } else {
          child.once('exit', resolve);
        }
      });

      expect(exitCode).toBe(0);
      expect(output).toContain('Target PostgreSQL database: rajbull_vps_test');
      expect(output).not.toContain(testPassword);

      const created = await prisma.user.findUniqueOrThrow({
        where: { email: testEmail },
      });
      expect(created.role).toBe(UserRole.OWNER);
    } finally {
      if (child.exitCode === null) {
        child.kill('SIGTERM');
      }
    }
  });
});
