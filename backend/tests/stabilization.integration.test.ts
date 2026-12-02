import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import {
  BillingCycle,
  ConnectionProtocol,
  OrderStatus,
  OsFamily,
  PaymentProvider,
  PaymentStatus,
  PlanAvailabilityStatus,
  Prisma,
  ProductType,
  StorageType,
  UserRole,
  UserStatus,
  VpsAuthenticationMethod,
} from '@prisma/client';
import express from 'express';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
if (!process.env.DATABASE_URL?.endsWith('/rajbull_vps_test')) {
  throw new Error(
    'Safety guard: tests must only run against rajbull_vps_test (set TEST_DATABASE_URL).',
  );
}
process.env.VPS_CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString('hex');
process.env.VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION = '1';

const { createApp } = await import('../src/app.js');
const { env } = await import('../src/config/env.js');
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { errorHandler } = await import('../src/middleware/errorHandler.js');
const { clearRateLimitersForTest } = await import(
  '../src/middleware/rateLimit.middleware.js'
);
const { AppError } = await import('../src/utils/AppError.js');
const { hashPassword } = await import('../src/utils/password.js');

const app = createApp();
const prisma = getPrismaClient();

async function cleanTestDb(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "server_status_history", "provisioning_idempotency_records", "provisioning_attempts", "server_metrics", "server_credentials", "servers", "subscriptions", "providers", "platform_settings", "refunds", "payments", "payment_webhook_events", "invoices", "order_items", "orders", "plan_operating_systems", "plan_prices", "plans", "operating_systems", "mfa_challenges", "mfa_recovery_codes", "user_mfa", "password_reset_tokens", "email_verification_tokens", "sessions" RESTART IDENTITY CASCADE',
  );
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_immutable_trigger"; TRUNCATE TABLE "audit_logs", "users" RESTART IDENTITY CASCADE; ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_immutable_trigger";',
  );
  clearRateLimitersForTest();
}

describe('Phase 1-9 Backend Stabilization Fixes', () => {
  beforeEach(async () => {
    await cleanTestDb();
  });

  afterAll(async () => {
    await cleanTestDb();
    await disconnectPrisma();
  });

  it('exposes active DB operating systems via GET /api/plans/operating-systems and enforces order idempotency payload matching', async () => {
    const cust = await prisma.user.create({
      data: {
        fullName: 'Idempotency Customer',
        email: 'idem-cust@example.com',
        passwordHash: await hashPassword('CustomerPass!2026'),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const ubuntu = await prisma.operatingSystem.create({
      data: {
        name: 'Ubuntu',
        slug: 'ubuntu-24-stab',
        version: '24.04 LTS',
        family: OsFamily.LINUX,
        architecture: 'x86_64',
        requiresLicense: false,
        priceModifierPaise: 0,
        isActive: true,
      },
    });

    const inactiveOs = await prisma.operatingSystem.create({
      data: {
        name: 'Legacy Linux',
        slug: 'legacy-linux-stab',
        version: '1.0',
        family: OsFamily.LINUX,
        architecture: 'x86_64',
        requiresLicense: false,
        priceModifierPaise: 0,
        isActive: false,
      },
    });
    expect(inactiveOs.isActive).toBe(false);

    const plan1 = await prisma.plan.create({
      data: {
        name: 'Stab Linux 1',
        slug: 'stab-linux-1',
        productType: ProductType.LINUX,
        cpuCores: 2,
        ramMB: 4096,
        storageGB: 50,
        storageType: StorageType.NVME,
        bandwidthLimitGB: 1000,
        networkSpeedMbps: 1000,
        ipv4Count: 1,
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
        operatingSystems: { create: [{ operatingSystemId: ubuntu.id }] },
      },
    });

    const plan2 = await prisma.plan.create({
      data: {
        name: 'Stab Linux 2',
        slug: 'stab-linux-2',
        productType: ProductType.LINUX,
        cpuCores: 4,
        ramMB: 8192,
        storageGB: 100,
        storageType: StorageType.NVME,
        bandwidthLimitGB: 2000,
        networkSpeedMbps: 1000,
        ipv4Count: 1,
        isActive: true,
        availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
        prices: {
          create: [
            {
              billingCycle: BillingCycle.MONTHLY,
              amountPaise: 199900,
              discountPaise: 0,
              currency: 'INR',
              isActive: true,
            },
          ],
        },
        operatingSystems: { create: [{ operatingSystemId: ubuntu.id }] },
      },
    });

    const osRes = await request(app).get('/api/plans/operating-systems');
    expect(osRes.status).toBe(200);
    expect(osRes.body.data.operatingSystems).toHaveLength(1);
    expect(osRes.body.data.operatingSystems[0].slug).toBe('ubuntu-24-stab');

    const agent = request.agent(app);
    let csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const login = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: cust.email, password: 'CustomerPass!2026' });
    expect(login.status).toBe(200);
    csrf = login.body.data.csrfToken as string;

    const idemKey = 'stab-order-key-001';
    const order1 = await agent
      .post('/api/orders')
      .set('X-CSRF-Token', csrf)
      .set('Idempotency-Key', idemKey)
      .send({
        planSlug: plan1.slug,
        operatingSystemId: ubuntu.id,
        billingCycle: BillingCycle.MONTHLY,
        quantity: 1,
      });
    expect(order1.status).toBe(201);

    // Same payload replays cleanly
    const order1Replay = await agent
      .post('/api/orders')
      .set('X-CSRF-Token', csrf)
      .set('Idempotency-Key', idemKey)
      .send({
        planSlug: plan1.slug,
        operatingSystemId: ubuntu.id,
        billingCycle: BillingCycle.MONTHLY,
        quantity: 1,
      });
    expect(order1Replay.status).toBe(200);
    expect(order1Replay.body.data.order.id).toBe(order1.body.data.order.id);

    // Different plan with SAME Idempotency-Key rejects 409 conflict
    const mismatchRes = await agent
      .post('/api/orders')
      .set('X-CSRF-Token', csrf)
      .set('Idempotency-Key', idemKey)
      .send({
        planSlug: plan2.slug,
        operatingSystemId: ubuntu.id,
        billingCycle: BillingCycle.MONTHLY,
        quantity: 1,
      });
    expect(mismatchRes.status).toBe(409);
    expect(mismatchRes.body.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
  });

  it('defaults Windows provisioning to RDP 3389 when omitted and rejects mismatched RDP port 22', async () => {
    const ownerPassword = 'OwnerStrongPassword!2026';
    const owner = await prisma.user.create({
      data: {
        fullName: 'Owner Stab',
        email: 'owner-stab@rajbull.in',
        passwordHash: await hashPassword(ownerPassword),
        role: UserRole.OWNER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const cust = await prisma.user.create({
      data: {
        fullName: 'Win Cust',
        email: 'win-cust@example.com',
        passwordHash: await hashPassword('CustomerPass!2026'),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const provider = await prisma.provider.create({
      data: {
        name: 'WinCloud IN',
        providerType: 'CLOUD_IAAS',
        supportedProductTypes: [ProductType.LINUX, ProductType.WINDOWS],
        availableRegions: ['IN-BOM'],
        isActive: true,
      },
    });

    const winOs = await prisma.operatingSystem.create({
      data: {
        name: 'Windows Server',
        slug: 'win-2022-stab',
        version: '2022',
        family: OsFamily.WINDOWS,
        architecture: 'x86_64',
        requiresLicense: true,
        priceModifierPaise: 50000,
        isActive: true,
      },
    });

    const winPlan = await prisma.plan.create({
      data: {
        name: 'Windows Stab',
        slug: 'windows-stab',
        productType: ProductType.WINDOWS,
        cpuCores: 4,
        ramMB: 8192,
        storageGB: 100,
        storageType: StorageType.SSD,
        bandwidthLimitGB: 2000,
        networkSpeedMbps: 1000,
        ipv4Count: 1,
        isActive: true,
        availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
        prices: {
          create: [
            {
              billingCycle: BillingCycle.MONTHLY,
              amountPaise: 249900,
              discountPaise: 0,
              currency: 'INR',
              isActive: true,
            },
          ],
        },
        operatingSystems: { create: [{ operatingSystemId: winOs.id }] },
      },
    });

    const winOrder = await prisma.order.create({
      data: {
        orderNumber: 'RB-STAB-WIN-1',
        userId: cust.id,
        status: OrderStatus.AWAITING_PROVISIONING,
        subtotalPaise: 299900,
        taxPaise: 0,
        taxRateBps: 0,
        discountPaise: 0,
        totalPaise: 299900,
        currency: 'INR',
        items: {
          create: [
            {
              planId: winPlan.id,
              operatingSystemId: winOs.id,
              billingCycle: BillingCycle.MONTHLY,
              quantity: 1,
              unitPricePaise: 249900,
              osPricePaise: 50000,
              discountPaise: 0,
              totalPricePaise: 299900,
              planSnapshot: { name: winPlan.name },
              operatingSystemSnapshot: { name: winOs.name, version: winOs.version },
            },
          ],
        },
        payments: {
          create: [
            {
              userId: cust.id,
              provider: PaymentProvider.RAZORPAY,
              providerOrderId: 'order_stab_win_1',
              providerPaymentId: 'pay_stab_win_1',
              amountPaise: 299900,
              verifiedAmountPaise: 299900,
              currency: 'INR',
              status: PaymentStatus.CAPTURED,
              capturedAt: new Date(),
              paidAt: new Date(),
            },
          ],
        },
      },
    });

    const ownerAgent = request.agent(app);
    let csrf = (await ownerAgent.get('/api/admin/auth/csrf')).body.data.csrfToken as string;
    const step1 = await ownerAgent
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: owner.email, password: ownerPassword });
    csrf = step1.body.data.csrfToken as string;
    const enroll = await ownerAgent
      .post('/api/admin/auth/mfa/enroll/start')
      .set('X-CSRF-Token', csrf);
    const totp = new OTPAuth.TOTP({
      issuer: 'RAJBULL VPS',
      label: owner.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(enroll.body.data.manualEntryKey as string),
    });
    const confirm = await ownerAgent
      .post('/api/admin/auth/mfa/enroll/confirm')
      .set('X-CSRF-Token', csrf)
      .send({ code: totp.generate() });
    csrf = confirm.body.data.csrfToken as string;

    // Reject RDP + port 22 mismatch
    const badRdp = await ownerAgent
      .post(`/api/admin/provisioning/orders/${winOrder.id}/provision`)
      .set('X-CSRF-Token', csrf)
      .set('Idempotency-Key', 'win-bad-port-1')
      .send({
        providerId: provider.id,
        providerServerId: 'vm-win-badport',
        region: 'IN-BOM',
        hostname: 'win-bad.example.com',
        ipv4Address: '203.0.113.80',
        connectionProtocol: ConnectionProtocol.RDP,
        connectionPort: 22,
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'Administrator',
        initialPassword: 'WinStrongPass!2026#9',
      });
    expect(badRdp.status).toBe(400);
    expect(badRdp.body.code).toBe('INVALID_CONNECTION_PORT');

    // Omitting protocol & port cleanly defaults Windows to RDP / 3389
    const defaultWin = await ownerAgent
      .post(`/api/admin/provisioning/orders/${winOrder.id}/provision`)
      .set('X-CSRF-Token', csrf)
      .set('Idempotency-Key', 'win-default-1')
      .send({
        providerId: provider.id,
        providerServerId: 'vm-win-ok',
        region: 'IN-BOM',
        hostname: 'win-ok.example.com',
        ipv4Address: '203.0.113.81',
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'Administrator',
        initialPassword: 'WinStrongPass!2026#9',
      });
    expect(defaultWin.status).toBe(201);
    expect(defaultWin.body.data.provisionedServers[0].connectionProtocol).toBe(
      ConnectionProtocol.RDP,
    );
    expect(defaultWin.body.data.provisionedServers[0].connectionPort).toBe(3389);
  });

  it('sanitizes internal errors, stack traces, and Prisma details in NODE_ENV=production', async () => {
    const origNodeEnv = env.NODE_ENV;
    (env as { NODE_ENV: string }).NODE_ENV = 'production';

    try {
      const miniApp = express();
      miniApp.get('/err-raw', () => {
        throw new Error('ECONNREFUSED /Users/secret/path postgres://user:pass@localhost:5432');
      });
      miniApp.get('/err-prisma', () => {
        throw new Prisma.PrismaClientValidationError('Invalid field users.passwordHash in SQL', {
          clientVersion: '7.10.1',
        });
      });
      miniApp.get('/err-app500', () => {
        throw new AppError('Sensitive internal DB host detail', 500, 'INTERNAL_FAILURE', {
          path: '/Users/secret/file.ts',
        });
      });
      miniApp.use(errorHandler);

      const rawRes = await request(miniApp).get('/err-raw');
      expect(rawRes.status).toBe(500);
      expect(rawRes.body.stack).toBeUndefined();
      expect(rawRes.body.details).toBeUndefined();
      expect(rawRes.body.message).toBe('Internal server error');
      expect(JSON.stringify(rawRes.body)).not.toContain('/Users/');

      const prismaRes = await request(miniApp).get('/err-prisma');
      expect(prismaRes.status).toBe(500);
      expect(prismaRes.body.code).toBe('DATABASE_ERROR');
      expect(prismaRes.body.message).toBe('Internal server error');
      expect(prismaRes.body.stack).toBeUndefined();

      const app500Res = await request(miniApp).get('/err-app500');
      expect(app500Res.status).toBe(500);
      expect(app500Res.body.message).toBe('Internal server error');
      expect(app500Res.body.details).toBeUndefined();
      expect(app500Res.body.stack).toBeUndefined();
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = origNodeEnv;
    }
  });
});
