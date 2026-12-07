import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import {
  BillingCycle,
  ConnectionProtocol,
  InvoiceStatus,
  MonitoringStatus,
  OrderStatus,
  OsFamily,
  PlanAvailabilityStatus,
  ProductType,
  ServerStatus,
  StorageType,
  SubscriptionStatus,
  UserRole,
  UserStatus,
  VpsAuthenticationMethod,
} from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

const testDbUrl = process.env.TEST_DATABASE_URL?.trim();
if (!testDbUrl) {
  throw new Error('TEST_DATABASE_URL must be configured before running Phase 15 tests.');
}
const parsedTestUrl = new URL(testDbUrl);
if (parsedTestUrl.pathname !== '/rajbull_vps_test') {
  throw new Error(
    `Safety guard blocked test run against non-test database "${parsedTestUrl.pathname}".`,
  );
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testDbUrl;
process.env.VPS_CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString('hex');
process.env.VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION = '1';

const { createApp } = await import('../src/app.js');
const { env } = await import('../src/config/env.js');
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const {
  clearRateLimitersForTest,
  createRateLimiter,
} = await import('../src/middleware/rateLimit.middleware.js');
const { decryptSensitiveValue, encryptSensitiveValue } = await import('../src/utils/encryption.js');
const { hashPassword } = await import('../src/utils/password.js');
const { encryptVpsCredential } = await import('../src/utils/vpsCredentialCrypto.js');

const app = createApp();
const prisma = getPrismaClient();

async function cleanTestDb(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "bandwidth_usages", "server_monitoring_alerts", "server_metric_aggregates", "monitoring_credentials", "monitoring_configurations", "background_job_leases", "server_status_history", "provisioning_idempotency_records", "provisioning_attempts", "server_metrics", "server_credentials", "servers", "subscriptions", "providers", "platform_settings", "refunds", "payments", "payment_webhook_events", "invoices", "order_items", "orders", "plan_operating_systems", "plan_prices", "plans", "operating_systems", "mfa_challenges", "mfa_recovery_codes", "user_mfa", "password_reset_tokens", "email_verification_tokens", "sessions" RESTART IDENTITY CASCADE',
  );
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_immutable_trigger"; TRUNCATE TABLE "audit_logs", "users" RESTART IDENTITY CASCADE; ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_immutable_trigger";',
  );
  clearRateLimitersForTest();
}

describe('Phase 15 Security Hardening & Regression Suite', () => {
  beforeEach(async () => {
    await cleanTestDb();
  });

  afterAll(async () => {
    await cleanTestDb();
    await disconnectPrisma();
  });

  it('supports versioned MFA secret encryption key rotation and rejects tampering', () => {
    const origKey = process.env.MFA_ENCRYPTION_KEY;
    const origVer = process.env.MFA_ENCRYPTION_KEY_VERSION;
    const origV1 = process.env.MFA_ENCRYPTION_KEY_V1;

    try {
      const keyV1 = randomBytes(32).toString('hex');
      const keyV2 = randomBytes(32).toString('hex');
      process.env.MFA_ENCRYPTION_KEY = keyV1;
      process.env.MFA_ENCRYPTION_KEY_VERSION = '1';

      const secret1 = 'JBSWY3DPEHPK3PXP';
      const encryptedV1 = encryptSensitiveValue(secret1);
      expect(encryptedV1.keyVersion).toBe(1);

      // Rotate active MFA key to version 2 while retaining version 1 for legacy records
      process.env.MFA_ENCRYPTION_KEY_V1 = keyV1;
      process.env.MFA_ENCRYPTION_KEY = keyV2;
      process.env.MFA_ENCRYPTION_KEY_VERSION = '2';

      const secret2 = 'NB2W45DFOIZA====';
      const encryptedV2 = encryptSensitiveValue(secret2);
      expect(encryptedV2.keyVersion).toBe(2);

      expect(
        decryptSensitiveValue({
          encryptedSecret: encryptedV1.ciphertext,
          encryptionNonce: encryptedV1.nonce,
          authenticationTag: encryptedV1.authTag,
          encryptionKeyVersion: encryptedV1.keyVersion,
        }),
      ).toBe(secret1);

      expect(
        decryptSensitiveValue({
          encryptedSecret: encryptedV2.ciphertext,
          encryptionNonce: encryptedV2.nonce,
          authenticationTag: encryptedV2.authTag,
          encryptionKeyVersion: encryptedV2.keyVersion,
        }),
      ).toBe(secret2);

      expect(() =>
        decryptSensitiveValue({
          encryptedSecret: encryptedV1.ciphertext,
          encryptionNonce: encryptedV1.nonce,
          authenticationTag: Buffer.from(randomBytes(16)).toString('base64'),
          encryptionKeyVersion: 1,
        }),
      ).toThrow();

      expect(() =>
        decryptSensitiveValue({
          encryptedSecret: encryptedV1.ciphertext,
          encryptionNonce: encryptedV1.nonce,
          authenticationTag: encryptedV1.authTag,
          encryptionKeyVersion: 99,
        }),
      ).toThrow(/version 99/i);
    } finally {
      process.env.MFA_ENCRYPTION_KEY = origKey;
      process.env.MFA_ENCRYPTION_KEY_VERSION = origVer;
      if (origV1 === undefined) {
        delete process.env.MFA_ENCRYPTION_KEY_V1;
      } else {
        process.env.MFA_ENCRYPTION_KEY_V1 = origV1;
      }
    }
  });

  it('prunes expired rate-limiter keys and sets Retry-After cleanly on 429', () => {
    const limiter = createRateLimiter({
      name: 'phase15_eviction_check',
      windowMs: 1,
      max: 1,
      keyGenerator: (req) => String(req.headers['x-test-key'] ?? 'default'),
    });

    const invoke = (testKey: string) => {
      let capturedStatus = 200;
      const headers: Record<string, string> = {};
      let capturedError: unknown = null;
      const req = { headers: { 'x-test-key': testKey } } as never;
      const res = {
        setHeader(k: string, v: string) {
          headers[k.toLowerCase()] = v;
        },
      } as never;
      limiter(req, res, (err?: unknown) => {
        if (err) {
          capturedError = err;
          capturedStatus = (err as { statusCode?: number }).statusCode ?? 500;
        }
      });
      return { capturedStatus, headers, capturedError };
    };

    for (let i = 0; i < 1050; i++) {
      expect(invoke(`k-${i}`).capturedStatus).toBe(200);
    }

    const persistentLimiter = createRateLimiter({
      name: 'phase15_retry_after_check',
      windowMs: 60_000,
      max: 2,
      keyGenerator: (req) => String(req.headers['x-test-key'] ?? 'fixed'),
    });
    const invokePersistent = () => {
      const headers: Record<string, string> = {};
      let errObj: { statusCode?: number; code?: string } | undefined;
      persistentLimiter(
        { headers: { 'x-test-key': 'same-client' } } as never,
        {
          setHeader(k: string, v: string) {
            headers[k.toLowerCase()] = v;
          },
        } as never,
        (err?: unknown) => {
          errObj = err as { statusCode?: number; code?: string } | undefined;
        },
      );
      return { headers, errObj };
    };

    expect(invokePersistent().errObj).toBeUndefined();
    expect(invokePersistent().errObj).toBeUndefined();
    const blocked = invokePersistent();
    expect(blocked.errObj?.statusCode).toBe(429);
    expect(blocked.errObj?.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThanOrEqual(1);
  });

  it('hardens production HTTP error handling, JSON limits, security headers, and registration mass-assignment', async () => {
    const origNodeEnv = env.NODE_ENV;
    (env as { NODE_ENV: string }).NODE_ENV = 'production';
    try {
      const badJson = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{bad-json');
      expect(badJson.status).toBe(400);
      expect(badJson.body.code).toBe('INVALID_JSON');
      expect(badJson.body.stack).toBeUndefined();

      const oversized = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send({ email: 'a@b.com', padding: 'x'.repeat(20_000) });
      expect(oversized.status).toBe(413);
      expect(oversized.body.code).toBe('PAYLOAD_TOO_LARGE');
      expect(oversized.body.stack).toBeUndefined();

      const missing = await request(app).get('/api/does-not-exist-phase15');
      expect(missing.status).toBe(404);
      expect(missing.headers['x-powered-by']).toBeUndefined();
      expect(missing.headers['x-content-type-options']).toBe('nosniff');
      expect(missing.body.stack).toBeUndefined();
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = origNodeEnv;
    }

    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/auth/csrf');
    const csrf = csrfRes.body.data.csrfToken as string;

    const regRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Role Tamper Tester',
        email: 'tamper-role@example.com',
        password: 'StrongPassword!2026',
        confirmPassword: 'StrongPassword!2026',
        role: 'OWNER',
      });
    expect([201, 400]).toContain(regRes.status);

    const createdUser = await prisma.user.findUnique({
      where: { email: 'tamper-role@example.com' },
    });
    if (createdUser) {
      expect(createdUser.role).toBe(UserRole.CUSTOMER);
    }
  });

  it('enforces cross-customer IDOR isolation, cross-context CSRF separation, and concurrent safety', async () => {
    const [custA, custB, provider, ubuntu, plan] = await Promise.all([
      prisma.user.create({
        data: {
          fullName: 'Customer Alpha',
          email: 'alpha@rajbull.test',
          passwordHash: await hashPassword('AlphaPass!2026'),
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          fullName: 'Customer Beta',
          email: 'beta@rajbull.test',
          passwordHash: await hashPassword('BetaPass!2026'),
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
      }),
      prisma.provider.create({
        data: {
          name: 'Phase15 Provider',
          providerType: 'CLOUD_IAAS',
          availableRegions: ['in-mumbai-1'],
          supportedProductTypes: [ProductType.LINUX],
          isActive: true,
        },
      }),
      prisma.operatingSystem.create({
        data: {
          name: 'Ubuntu 24.04 P15',
          slug: 'ubuntu-24-p15',
          version: '24.04',
          family: OsFamily.LINUX,
          architecture: 'x86_64',
          isActive: true,
        },
      }),
      prisma.plan.create({
        data: {
          name: 'Phase15 Starter Linux',
          slug: 'p15-starter-linux',
          productType: ProductType.LINUX,
          cpuCores: 2,
          ramMB: 4096,
          storageGB: 80,
          storageType: StorageType.NVME,
          bandwidthLimitGB: 1000,
          networkSpeedMbps: 1000,
          availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
          prices: {
            create: {
              billingCycle: BillingCycle.MONTHLY,
              amountPaise: 99900,
              currency: 'INR',
              isActive: true,
            },
          },
          operatingSystems: {
            create: [],
          },
        },
      }),
    ]);

    await prisma.planOperatingSystem.create({
      data: { planId: plan.id, operatingSystemId: ubuntu.id },
    });

    const betaOrder = await prisma.order.create({
      data: {
        orderNumber: 'RB-P15-BETA-001',
        userId: custB.id,
        status: OrderStatus.ACTIVE,
        subtotalPaise: 99900,
        taxPaise: 0,
        discountPaise: 0,
        totalPaise: 99900,
        currency: 'INR',
        items: {
          create: {
            planId: plan.id,
            operatingSystemId: ubuntu.id,
            billingCycle: BillingCycle.MONTHLY,
            hostname: 'beta-box.rajbull.test',
            quantity: 1,
            unitPricePaise: 99900,
            totalPricePaise: 99900,
            planSnapshot: { name: plan.name, slug: plan.slug },
            operatingSystemSnapshot: { name: ubuntu.name, slug: ubuntu.slug },
          },
        },
      },
      include: { items: true },
    });

    const betaInvoice = await prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-P15-BETA-001',
        userId: custB.id,
        orderId: betaOrder.id,
        subtotalPaise: 99900,
        taxPaise: 0,
        discountPaise: 0,
        totalPaise: 99900,
        currency: 'INR',
        status: InvoiceStatus.ISSUED,
        issuedAt: new Date(),
      },
    });

    const now = new Date();
    const betaSub = await prisma.subscription.create({
      data: {
        userId: custB.id,
        orderItemId: betaOrder.items[0]!.id,
        unitIndex: 1,
        planId: plan.id,
        billingCycle: BillingCycle.MONTHLY,
        renewalPricePaise: 99900,
        currency: 'INR',
        status: SubscriptionStatus.ACTIVE,
        startDate: now,
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + 30 * 86400_000),
      },
    });

    const betaServer = await prisma.server.create({
      data: {
        userId: custB.id,
        subscriptionId: betaSub.id,
        providerId: provider.id,
        operatingSystemId: ubuntu.id,
        displayName: 'Beta Confidential Server',
        hostname: 'beta-box.rajbull.test',
        region: 'in-mumbai-1',
        providerServerId: 'prov-beta-p15',
        ipv4Address: '198.51.100.221',
        connectionPort: 22,
        connectionProtocol: ConnectionProtocol.SSH,
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        cpuCores: 2,
        ramMB: 4096,
        storageGB: 80,
        storageType: StorageType.NVME,
        bandwidthLimitGB: 1000,
        networkSpeedMbps: 1000,
        status: ServerStatus.ACTIVE,
        monitoringStatus: MonitoringStatus.NOT_CONFIGURED,
        provisionedAt: now,
      },
    });

    // Provision an active server for Customer A with encrypted one-time credential
    const alphaOrder = await prisma.order.create({
      data: {
        orderNumber: 'RB-P15-ALPHA-001',
        userId: custA.id,
        status: OrderStatus.ACTIVE,
        subtotalPaise: 99900,
        taxPaise: 0,
        discountPaise: 0,
        totalPaise: 99900,
        currency: 'INR',
        items: {
          create: {
            planId: plan.id,
            operatingSystemId: ubuntu.id,
            billingCycle: BillingCycle.MONTHLY,
            hostname: 'alpha-box.rajbull.test',
            quantity: 1,
            unitPricePaise: 99900,
            totalPricePaise: 99900,
            planSnapshot: { name: plan.name, slug: plan.slug },
            operatingSystemSnapshot: { name: ubuntu.name, slug: ubuntu.slug },
          },
        },
      },
      include: { items: true },
    });

    const alphaSub = await prisma.subscription.create({
      data: {
        userId: custA.id,
        orderItemId: alphaOrder.items[0]!.id,
        unitIndex: 1,
        planId: plan.id,
        billingCycle: BillingCycle.MONTHLY,
        renewalPricePaise: 99900,
        currency: 'INR',
        status: SubscriptionStatus.ACTIVE,
        startDate: now,
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + 30 * 86400_000),
      },
    });

    const alphaServer = await prisma.server.create({
      data: {
        userId: custA.id,
        subscriptionId: alphaSub.id,
        providerId: provider.id,
        operatingSystemId: ubuntu.id,
        displayName: 'Alpha Server',
        hostname: 'alpha-box.rajbull.test',
        region: 'in-mumbai-1',
        providerServerId: 'prov-alpha-p15',
        ipv4Address: '198.51.100.220',
        connectionPort: 22,
        connectionProtocol: ConnectionProtocol.SSH,
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        cpuCores: 2,
        ramMB: 4096,
        storageGB: 80,
        storageType: StorageType.NVME,
        bandwidthLimitGB: 1000,
        networkSpeedMbps: 1000,
        status: ServerStatus.ACTIVE,
        monitoringStatus: MonitoringStatus.NOT_CONFIGURED,
        provisionedAt: now,
      },
    });

    const credSecret = 'AlphaSecretVps!2026#9';
    const enc = encryptVpsCredential({ serverId: alphaServer.id, plaintext: credSecret });
    await prisma.serverCredential.create({
      data: {
        serverId: alphaServer.id,
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        encryptedCredential: enc.encryptedCredential,
        encryptionNonce: enc.encryptionNonce,
        authenticationTag: enc.authenticationTag,
        encryptionKeyVersion: enc.encryptionKeyVersion,
        isOneTime: true,
        expiresAt: new Date(now.getTime() + 3600_000),
      },
    });

    const alphaAgent = request.agent(app);
    let alphaCsrf = (await alphaAgent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const alphaLogin = await alphaAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', alphaCsrf)
      .send({ email: 'alpha@rajbull.test', password: 'AlphaPass!2026' });
    expect(alphaLogin.status).toBe(200);
    expect(alphaLogin.body.data.sessionToken).toBeUndefined();
    alphaCsrf = alphaLogin.body.data.csrfToken as string;

    // Cross-customer IDOR isolation checks
    const [resOrder, resInv, resPdf, resServer, resSub, resMon] = await Promise.all([
      alphaAgent.get(`/api/orders/${betaOrder.id}`),
      alphaAgent.get(`/api/customer/invoices/${betaInvoice.id}`),
      alphaAgent.get(`/api/customer/invoices/${betaInvoice.id}/download`),
      alphaAgent.get(`/api/customer/servers/${betaServer.id}`),
      alphaAgent.get(`/api/customer/subscriptions/${betaSub.id}`),
      alphaAgent.get(`/api/customer/servers/${betaServer.id}/monitoring`),
    ]);
    for (const r of [resOrder, resInv, resPdf, resServer, resSub, resMon]) {
      expect([403, 404]).toContain(r.status);
      expect(JSON.stringify(r.body ?? {})).not.toContain('beta-box');
      expect(JSON.stringify(r.body ?? {})).not.toContain('INV-P15-BETA-001');
      expect(JSON.stringify(r.body ?? {})).not.toContain('RB-P15-BETA-001');
    }

    // SQLi-like search/filter payloads must be safely validated/parameterized (never 500)
    const sqliOrders = await alphaAgent.get("/api/orders?status=' OR 1=1--");
    expect(sqliOrders.status).toBe(400);
    expect(sqliOrders.body.code).toBe('VALIDATION_ERROR');

    // Cross-scope customer -> admin denial & CSRF isolation
    const adminBypass = await alphaAgent.get('/api/admin/customers');
    expect(adminBypass.status).toBe(401);

    const crossCsrfAdmin = await alphaAgent
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', alphaCsrf)
      .send({ email: 'alpha@rajbull.test', password: 'AlphaPass!2026' });
    expect(crossCsrfAdmin.status).toBe(403);
    expect(crossCsrfAdmin.body.code).toBe('CSRF_INVALID');

    // Concurrent one-time credential reveal -> strictly 1 wins with plaintext, 1 rejected
    const [revealA, revealB] = await Promise.all([
      alphaAgent
        .post(`/api/customer/servers/${alphaServer.id}/credentials/reveal`)
        .set('X-CSRF-Token', alphaCsrf)
        .send({ password: 'AlphaPass!2026' }),
      alphaAgent
        .post(`/api/customer/servers/${alphaServer.id}/credentials/reveal`)
        .set('X-CSRF-Token', alphaCsrf)
        .send({ password: 'AlphaPass!2026' }),
    ]);
    const revealStatuses = [revealA.status, revealB.status].sort((a, b) => a - b);
    expect(revealStatuses).toEqual([200, 409]);
    const winnerReveal = revealA.status === 200 ? revealA : revealB;
    const loserReveal = revealA.status === 409 ? revealA : revealB;
    expect(winnerReveal.body.data.credential.initialPassword).toBe(credSecret);
    expect(winnerReveal.headers['cache-control']).toContain('no-store');
    expect(loserReveal.body.code).toBe('CREDENTIAL_ALREADY_REVEALED');

    // Concurrent identical idempotency order creation -> strictly 1 DB order created
    const idempKey = 'p15-concurrent-order-key-001';
    const orderPayload = {
      planSlug: plan.slug,
      operatingSystemId: ubuntu.id,
      billingCycle: BillingCycle.MONTHLY,
      quantity: 1,
      hostname: 'concurrent-p15.rajbull.test',
    };
    const [ord1, ord2] = await Promise.all([
      alphaAgent
        .post('/api/orders')
        .set('X-CSRF-Token', alphaCsrf)
        .set('Idempotency-Key', idempKey)
        .send(orderPayload),
      alphaAgent
        .post('/api/orders')
        .set('X-CSRF-Token', alphaCsrf)
        .set('Idempotency-Key', idempKey)
        .send(orderPayload),
    ]);
    expect([200, 201]).toContain(ord1.status);
    expect([200, 201]).toContain(ord2.status);
    expect(ord1.body.data.order.id).toBe(ord2.body.data.order.id);
    const createdOrders = await prisma.order.count({
      where: { userId: custA.id, idempotencyKey: idempKey },
    });
    expect(createdOrders).toBe(1);
  });
});
