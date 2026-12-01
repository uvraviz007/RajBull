import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import 'dotenv/config';
import {
  BillingCycle,
  OrderStatus,
  OsFamily,
  PlanAvailabilityStatus,
  ProductType,
  StorageType,
  UserRole,
  UserStatus,
} from '@prisma/client';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
if (!process.env.DATABASE_URL?.endsWith('/rajbull_vps_test')) {
  throw new Error(
    'Safety guard: integration tests must only run against rajbull_vps_test (set TEST_DATABASE_URL).',
  );
}

const execFileAsync = promisify(execFile);

const { createApp } = await import('../src/app.js');
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { clearRateLimitersForTest } = await import(
  '../src/middleware/rateLimit.middleware.js'
);
const { resetOwnerMfaAtomically } = await import('../src/services/mfa.service.js');
const { hashPassword } = await import('../src/utils/password.js');

const app = createApp();
const prisma = getPrismaClient();

async function cleanTestDb(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "refunds", "payments", "payment_webhook_events", "invoices", "order_items", "orders", "plan_operating_systems", "plan_prices", "plans", "operating_systems", "mfa_challenges", "mfa_recovery_codes", "user_mfa", "password_reset_tokens", "email_verification_tokens", "sessions" RESTART IDENTITY CASCADE',
  );
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_immutable_trigger"; TRUNCATE TABLE "audit_logs", "users" RESTART IDENTITY CASCADE; ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_immutable_trigger";',
  );
  clearRateLimitersForTest();
}

async function setupEnrolledOwnerWithSessionAndBusinessData() {
  const ownerPassword = 'OwnerSuperSecurePassphrase!2026';
  const ownerEmail = 'owner-mfa-reset@rajbull.in';

  const owner = await prisma.user.create({
    data: {
      fullName: 'RAJBULL Owner',
      email: ownerEmail,
      passwordHash: await hashPassword(ownerPassword),
      role: UserRole.OWNER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });

  // Also create a customer, plan, and order to prove business data preservation
  const customer = await prisma.user.create({
    data: {
      fullName: 'Existing Customer',
      email: 'cust-preserve@example.com',
      passwordHash: await hashPassword('CustomerSecurePass!2026'),
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });

  const os = await prisma.operatingSystem.create({
    data: {
      name: 'Ubuntu',
      slug: 'ubuntu-24-preserve',
      version: '24.04 LTS',
      family: OsFamily.LINUX,
      architecture: 'x86_64',
      requiresLicense: false,
      priceModifierPaise: 0,
      isActive: true,
    },
  });

  const plan = await prisma.plan.create({
    data: {
      name: 'RB Preserve Plan',
      slug: 'rb-preserve-plan',
      productType: ProductType.LINUX,
      cpuCores: 2,
      ramMB: 4096,
      storageGB: 60,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 2000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      features: ['NVMe'],
      isActive: true,
      availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
      prices: {
        create: [
          {
            billingCycle: BillingCycle.MONTHLY,
            amountPaise: 99900,
            discountPaise: 0,
            currency: 'INR',
            isActive: true,
          },
        ],
      },
      operatingSystems: { create: [{ operatingSystemId: os.id }] },
    },
  });

  const order = await prisma.order.create({
    data: {
      orderNumber: 'RB-PRESERVE-0001',
      userId: customer.id,
      status: OrderStatus.AWAITING_PROVISIONING,
      subtotalPaise: 99900,
      taxPaise: 0,
      taxRateBps: 0,
      discountPaise: 0,
      totalPaise: 99900,
      currency: 'INR',
      items: {
        create: [
          {
            planId: plan.id,
            operatingSystemId: os.id,
            billingCycle: BillingCycle.MONTHLY,
            quantity: 1,
            unitPricePaise: 99900,
            osPricePaise: 0,
            discountPaise: 0,
            totalPricePaise: 99900,
            planSnapshot: { name: 'RB Preserve Plan' },
            operatingSystemSnapshot: { name: 'Ubuntu' },
          },
        ],
      },
    },
  });

  // Enroll owner in MFA and produce active owner session + recovery codes
  const ownerAgent = request.agent(app);
  let csrf = (await ownerAgent.get('/api/admin/auth/csrf')).body.data.csrfToken as string;
  const step1 = await ownerAgent
    .post('/api/admin/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ email: ownerEmail, password: ownerPassword });
  expect(step1.status).toBe(200);
  expect(step1.body.data.enrollmentRequired).toBe(true);
  csrf = step1.body.data.csrfToken as string;

  const enrollStart = await ownerAgent
    .post('/api/admin/auth/mfa/enroll/start')
    .set('X-CSRF-Token', csrf);
  expect(enrollStart.status).toBe(200);
  const oldSecret = enrollStart.body.data.manualEntryKey as string;

  const totp = new OTPAuth.TOTP({
    issuer: 'RAJBULL VPS',
    label: ownerEmail,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(oldSecret),
  });
  const confirm = await ownerAgent
    .post('/api/admin/auth/mfa/enroll/confirm')
    .set('X-CSRF-Token', csrf)
    .send({ code: totp.generate() });
  expect(confirm.status).toBe(200);
  const oldRecoveryCodes = confirm.body.data.recoveryCodes as string[];

  // Create a second concurrent pending MFA challenge agent to prove outstanding challenges are invalidated
  const challengeAgent = request.agent(app);
  const chCsrf = (await challengeAgent.get('/api/admin/auth/csrf')).body.data
    .csrfToken as string;
  const chStep1 = await challengeAgent
    .post('/api/admin/auth/login')
    .set('X-CSRF-Token', chCsrf)
    .send({ email: ownerEmail, password: ownerPassword });
  expect(chStep1.status).toBe(200);
  expect(chStep1.body.data.enrollmentRequired).toBe(false);

  return {
    owner,
    ownerEmail,
    ownerPassword,
    customer,
    plan,
    order,
    ownerAgent,
    challengeAgent,
    challengeCsrf: chStep1.body.data.csrfToken as string,
    oldRecoveryCodes,
  };
}

describe('Administrative Owner MFA Reset Suite', () => {
  beforeAll(async () => {
    await cleanTestDb();
  });

  beforeEach(async () => {
    await cleanTestDb();
  });

  afterAll(async () => {
    await cleanTestDb();
    await disconnectPrisma();
  });

  it('rejects CLI arguments, non-development environments, and non-TTY invocation', async () => {
    await expect(
      execFileAsync('npx', ['tsx', 'src/scripts/resetOwnerMfa.ts', '--password=bad'], {
        cwd: process.cwd(),
        env: { ...process.env, NODE_ENV: 'development' },
      }),
    ).rejects.toMatchObject({ code: 1 });

    await expect(
      execFileAsync('npx', ['tsx', 'src/scripts/resetOwnerMfa.ts'], {
        cwd: process.cwd(),
        env: { ...process.env, NODE_ENV: 'production' },
      }),
    ).rejects.toMatchObject({ code: 1 });

    await expect(
      execFileAsync('npx', ['tsx', 'src/scripts/resetOwnerMfa.ts'], {
        cwd: process.cwd(),
        env: { ...process.env, NODE_ENV: 'development' },
      }),
    ).rejects.toMatchObject({ code: 1 });
  });

  it('rejects wrong password, invalid email, non-owner customer account, and bad confirmation phrase without mutating MFA state', async () => {
    const ctx = await setupEnrolledOwnerWithSessionAndBusinessData();

    // 1. Wrong password
    await expect(
      resetOwnerMfaAtomically({
        email: ctx.ownerEmail,
        password: 'WrongOwnerPassword!2026',
        confirmationPhrase: 'RESET OWNER MFA',
      }),
    ).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS' });

    // 2. Invalid/non-existent email
    await expect(
      resetOwnerMfaAtomically({
        email: 'missing-owner@rajbull.in',
        password: ctx.ownerPassword,
        confirmationPhrase: 'RESET OWNER MFA',
      }),
    ).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS' });

    // 3. Non-owner customer account rejected
    await expect(
      resetOwnerMfaAtomically({
        email: ctx.customer.email,
        password: 'CustomerSecurePass!2026',
        confirmationPhrase: 'RESET OWNER MFA',
      }),
    ).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS' });

    // 4. Missing or incorrect confirmation phrase
    await expect(
      resetOwnerMfaAtomically({
        email: ctx.ownerEmail,
        password: ctx.ownerPassword,
        confirmationPhrase: 'reset owner mfa',
      }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'CONFIRMATION_REQUIRED' });

    // Existing MFA, recovery codes, and session remain untouched
    expect(await prisma.userMfa.count({ where: { userId: ctx.owner.id } })).toBe(1);
    expect(await prisma.mfaRecoveryCode.count({ where: { userId: ctx.owner.id } })).toBe(10);
    expect((await ctx.ownerAgent.get('/api/admin/auth/me')).status).toBe(200);
  });

  it('rolls back entire reset transaction if audit persistence fails', async () => {
    const ctx = await setupEnrolledOwnerWithSessionAndBusinessData();

    await expect(
      resetOwnerMfaAtomically({
        email: ctx.ownerEmail,
        password: ctx.ownerPassword,
        confirmationPhrase: 'RESET OWNER MFA',
        beforeAuditCommitForTest: async () => {
          throw new Error('Simulated audit persistence failure');
        },
      }),
    ).rejects.toThrow('Simulated audit persistence failure');

    // Everything rolled back cleanly
    expect(await prisma.userMfa.count({ where: { userId: ctx.owner.id } })).toBe(1);
    expect(await prisma.mfaRecoveryCode.count({ where: { userId: ctx.owner.id } })).toBe(10);
    expect(await prisma.session.count({ where: { userId: ctx.owner.id, revokedAt: null } })).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { actorUserId: ctx.owner.id, action: 'OWNER_MFA_RESET_VIA_CLI' },
      }),
    ).toBe(0);
  });

  it('atomically resets MFA, invalidates sessions/challenges/recovery codes, logs audit event, enforces fresh enrollment, and preserves business data', async () => {
    const ctx = await setupEnrolledOwnerWithSessionAndBusinessData();

    const result = await resetOwnerMfaAtomically({
      email: ctx.ownerEmail,
      password: ctx.ownerPassword,
      confirmationPhrase: 'RESET OWNER MFA',
    });

    expect(result.mfaRecordRemoved).toBe(true);
    expect(result.purgedRecoveryCodes).toBe(10);
    expect(result.revokedSessions).toBe(1);
    expect(result.consumedChallenges).toBeGreaterThanOrEqual(1);

    // DB assertions: UserMfa & recovery codes deleted, audit event persisted atomically
    expect(await prisma.userMfa.count({ where: { userId: ctx.owner.id } })).toBe(0);
    expect(await prisma.mfaRecoveryCode.count({ where: { userId: ctx.owner.id } })).toBe(0);
    const auditEntry = await prisma.auditLog.findFirst({
      where: { actorUserId: ctx.owner.id, action: 'OWNER_MFA_RESET_VIA_CLI' },
    });
    expect(auditEntry).toBeTruthy();

    // Existing owner session is immediately revoked & cannot access protected endpoints
    expect((await ctx.ownerAgent.get('/api/admin/auth/me')).status).toBe(401);
    expect((await ctx.ownerAgent.get('/api/admin/payments/summary')).status).toBe(401);

    // Pre-existing pending MFA challenge is invalidated & old recovery code fails
    const oldChRes = await ctx.challengeAgent
      .post('/api/admin/auth/mfa/verify')
      .set('X-CSRF-Token', ctx.challengeCsrf)
      .send({ code: ctx.oldRecoveryCodes[0] });
    expect(oldChRes.status).toBe(401);

    // Fresh login requires mandatory MFA enrollment (mfaRequired=true, enrollmentRequired=true)
    const freshAgent = request.agent(app);
    let freshCsrf = (await freshAgent.get('/api/admin/auth/csrf')).body.data.csrfToken as string;
    const step1 = await freshAgent
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', freshCsrf)
      .send({ email: ctx.ownerEmail, password: ctx.ownerPassword });
    expect(step1.status).toBe(200);
    expect(step1.body.data.mfaRequired).toBe(true);
    expect(step1.body.data.enrollmentRequired).toBe(true);
    freshCsrf = step1.body.data.csrfToken as string;

    // Protected owner APIs remain inaccessible until fresh enrollment finishes
    expect((await freshAgent.get('/api/admin/auth/me')).status).toBe(401);
    expect((await freshAgent.get('/api/admin/plans')).status).toBe(401);
    expect((await freshAgent.get('/api/admin/payments/summary')).status).toBe(401);

    // Complete fresh MFA enrollment
    const newEnrollStart = await freshAgent
      .post('/api/admin/auth/mfa/enroll/start')
      .set('X-CSRF-Token', freshCsrf);
    expect(newEnrollStart.status).toBe(200);
    const newSecret = newEnrollStart.body.data.manualEntryKey as string;
    const newTotp = new OTPAuth.TOTP({
      issuer: 'RAJBULL VPS',
      label: ctx.ownerEmail,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(newSecret),
    });
    const newConfirm = await freshAgent
      .post('/api/admin/auth/mfa/enroll/confirm')
      .set('X-CSRF-Token', freshCsrf)
      .send({ code: newTotp.generate() });
    expect(newConfirm.status).toBe(200);
    expect(newConfirm.body.data.recoveryCodes).toHaveLength(10);

    // Protected owner APIs work again after completing fresh enrollment
    expect((await freshAgent.get('/api/admin/auth/me')).status).toBe(200);
    expect((await freshAgent.get('/api/admin/payments/summary')).status).toBe(200);

    // Previous recovery code no longer works against the newly enrolled MFA
    const verifyAgent = request.agent(app);
    const vCsrf1 = (await verifyAgent.get('/api/admin/auth/csrf')).body.data.csrfToken as string;
    const vStep1 = await verifyAgent
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', vCsrf1)
      .send({ email: ctx.ownerEmail, password: ctx.ownerPassword });
    expect(vStep1.body.data.enrollmentRequired).toBe(false);
    const oldRecoveryAttempt = await verifyAgent
      .post('/api/admin/auth/mfa/verify')
      .set('X-CSRF-Token', vStep1.body.data.csrfToken as string)
      .send({ code: ctx.oldRecoveryCodes[0] });
    expect(oldRecoveryAttempt.status).toBe(401);

    // Owner account, role, email verification, password, and business data are completely preserved
    const preservedOwner = await prisma.user.findUniqueOrThrow({ where: { id: ctx.owner.id } });
    expect(preservedOwner.role).toBe(UserRole.OWNER);
    expect(preservedOwner.status).toBe(UserStatus.ACTIVE);
    expect(preservedOwner.emailVerifiedAt).not.toBeNull();
    expect(await prisma.user.count({ where: { id: ctx.customer.id } })).toBe(1);
    expect(await prisma.plan.count({ where: { id: ctx.plan.id } })).toBe(1);
    expect(await prisma.order.count({ where: { id: ctx.order.id } })).toBe(1);
  });
});
