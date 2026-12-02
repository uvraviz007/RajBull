import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import {
  BillingCycle,
  ConnectionProtocol,
  InvoiceStatus,
  OrderStatus,
  OsFamily,
  PaymentProvider,
  PaymentStatus,
  PlanAvailabilityStatus,
  ProductType,
  ProvisioningAttemptOutcome,
  ServerStatus,
  StorageType,
  SubscriptionStatus,
  UserRole,
  UserStatus,
  VpsAuthenticationMethod,
} from '@prisma/client';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Enforce isolated test database & ephemeral distinct test encryption key BEFORE importing app/env
process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
if (!process.env.DATABASE_URL?.endsWith('/rajbull_vps_test')) {
  throw new Error(
    'Safety guard: integration tests must only run against rajbull_vps_test (set TEST_DATABASE_URL).',
  );
}

const TEST_EPHEMERAL_CRED_KEY = randomBytes(32).toString('hex');
process.env.VPS_CREDENTIAL_ENCRYPTION_KEY = TEST_EPHEMERAL_CRED_KEY;
process.env.VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION = '1';

const { createApp } = await import('../src/app.js');
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { clearRateLimitersForTest } = await import(
  '../src/middleware/rateLimit.middleware.js'
);
const { clearTestEmailOutbox, getTestEmailOutbox } = await import(
  '../src/services/email.service.js'
);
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
  clearTestEmailOutbox();
}

async function createOwnerWithMfa() {
  const password = 'OwnerSuperSecurePassphrase!2026';
  const owner = await prisma.user.create({
    data: {
      fullName: 'RAJBULL Owner',
      email: 'owner-prov9@rajbull.in',
      passwordHash: await hashPassword(password),
      role: UserRole.OWNER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });

  const agent = request.agent(app);
  let csrf = (await agent.get('/api/admin/auth/csrf')).body.data.csrfToken as string;

  const step1 = await agent
    .post('/api/admin/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ email: owner.email, password });
  expect(step1.status).toBe(200);
  csrf = step1.body.data.csrfToken as string;

  const enrollStart = await agent
    .post('/api/admin/auth/mfa/enroll/start')
    .set('X-CSRF-Token', csrf);
  expect(enrollStart.status).toBe(200);

  const totp = new OTPAuth.TOTP({
    issuer: 'RAJBULL VPS',
    label: owner.email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(enrollStart.body.data.manualEntryKey as string),
  });

  const confirm = await agent
    .post('/api/admin/auth/mfa/enroll/confirm')
    .set('X-CSRF-Token', csrf)
    .send({ code: totp.generate() });
  expect(confirm.status).toBe(200);
  csrf = confirm.body.data.csrfToken as string;

  return { owner, agent, csrf, password };
}

async function createCustomerWithSession(
  email: string,
  fullName: string,
  verified = true,
) {
  const password = 'CustomerSecurePass!2026';
  const user = await prisma.user.create({
    data: {
      fullName,
      email,
      passwordHash: await hashPassword(password),
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: verified ? new Date() : null,
    },
  });

  if (!verified) {
    return { user, password, agent: request.agent(app), csrf: '' };
  }

  const agent = request.agent(app);
  const csrfRes = await agent.get('/api/auth/csrf');
  expect(csrfRes.status).toBe(200);
  let csrf = csrfRes.body.data.csrfToken as string;

  const loginRes = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ email, password });
  expect(loginRes.status).toBe(200);
  csrf = loginRes.body.data.csrfToken as string;

  return { user, password, agent, csrf };
}

async function seedCatalogAndOrders() {
  const ownerCtx = await createOwnerWithMfa();
  const custA = await createCustomerWithSession('alice-p9@example.com', 'Alice P9');
  const custB = await createCustomerWithSession('bob-p9@example.com', 'Bob P9');

  const linuxProvider = await prisma.provider.create({
    data: {
      name: 'CloudIN Primary',
      providerType: 'CLOUD_IAAS',
      supportedProductTypes: [ProductType.LINUX, ProductType.WINDOWS],
      availableRegions: ['IN-BOM', 'IN-DEL'],
      isActive: true,
    },
  });

  const inactiveProvider = await prisma.provider.create({
    data: {
      name: 'Legacy Inactive DC',
      providerType: 'CLOUD_IAAS',
      supportedProductTypes: [ProductType.LINUX],
      availableRegions: ['IN-BOM'],
      isActive: false,
    },
  });

  const ubuntu = await prisma.operatingSystem.create({
    data: {
      name: 'Ubuntu',
      slug: 'ubuntu-24-04-p9',
      version: '24.04 LTS',
      family: OsFamily.LINUX,
      architecture: 'x86_64',
      requiresLicense: false,
      priceModifierPaise: 0,
      isActive: true,
    },
  });

  const winOs = await prisma.operatingSystem.create({
    data: {
      name: 'Windows Server',
      slug: 'win-2022-p9',
      version: '2022 Datacenter',
      family: OsFamily.WINDOWS,
      architecture: 'x86_64',
      requiresLicense: true,
      priceModifierPaise: 50000,
      isActive: true,
    },
  });

  const linuxBasicPlan = await prisma.plan.create({
    data: {
      name: 'Linux Starter 2C',
      slug: 'linux-starter-p9',
      productType: ProductType.LINUX,
      cpuCores: 2,
      ramMB: 4096,
      storageGB: 60,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 2000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      features: ['NVMe', '24x7 Support'],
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
          {
            billingCycle: BillingCycle.YEARLY,
            amountPaise: 999000,
            discountPaise: 0,
            currency: 'INR',
            isActive: true,
          },
        ],
      },
      operatingSystems: {
        create: [{ operatingSystemId: ubuntu.id }],
      },
    },
  });

  await prisma.plan.create({
    data: {
      name: 'Linux Pro 4C',
      slug: 'linux-pro-p9',
      productType: ProductType.LINUX,
      cpuCores: 4,
      ramMB: 8192,
      storageGB: 120,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 4000,
      networkSpeedMbps: 2000,
      ipv4Count: 1,
      features: ['NVMe Pro'],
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
      operatingSystems: {
        create: [{ operatingSystemId: ubuntu.id }],
      },
    },
  });

  const winPlan = await prisma.plan.create({
    data: {
      name: 'Windows Cloud 4C',
      slug: 'windows-cloud-p9',
      productType: ProductType.WINDOWS,
      cpuCores: 4,
      ramMB: 8192,
      storageGB: 100,
      storageType: StorageType.SSD,
      bandwidthLimitGB: 3000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      features: ['Windows License'],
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
      operatingSystems: {
        create: [{ operatingSystemId: winOs.id }],
      },
    },
  });

  const now = new Date();
  const paidLinuxOrder = await prisma.order.create({
    data: {
      orderNumber: 'RB-P9-LINUX-001',
      userId: custA.user.id,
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
            planId: linuxBasicPlan.id,
            operatingSystemId: ubuntu.id,
            billingCycle: BillingCycle.MONTHLY,
            hostname: 'app1.alice.example.com',
            quantity: 1,
            unitPricePaise: 99900,
            osPricePaise: 0,
            discountPaise: 0,
            totalPricePaise: 99900,
            planSnapshot: { name: linuxBasicPlan.name },
            operatingSystemSnapshot: { name: ubuntu.name, version: ubuntu.version },
          },
        ],
      },
      payments: {
        create: [
          {
            userId: custA.user.id,
            provider: PaymentProvider.RAZORPAY,
            providerOrderId: 'order_p9_linux_001',
            providerPaymentId: 'pay_p9_linux_001',
            amountPaise: 99900,
            verifiedAmountPaise: 99900,
            currency: 'INR',
            status: PaymentStatus.CAPTURED,
            capturedAt: now,
            paidAt: now,
          },
        ],
      },
      invoices: {
        create: [
          {
            invoiceNumber: 'INV-P9-LINUX-001',
            userId: custA.user.id,
            subtotalPaise: 99900,
            taxPaise: 0,
            discountPaise: 0,
            totalPaise: 99900,
            currency: 'INR',
            status: InvoiceStatus.PAID,
            issuedAt: now,
          },
        ],
      },
    },
    include: { items: true },
  });

  const multiUnitOrder = await prisma.order.create({
    data: {
      orderNumber: 'RB-P9-MULTI-002',
      userId: custA.user.id,
      status: OrderStatus.AWAITING_PROVISIONING,
      subtotalPaise: 199800,
      taxPaise: 0,
      taxRateBps: 0,
      discountPaise: 0,
      totalPaise: 199800,
      currency: 'INR',
      items: {
        create: [
          {
            planId: linuxBasicPlan.id,
            operatingSystemId: ubuntu.id,
            billingCycle: BillingCycle.MONTHLY,
            hostname: 'cluster.alice.example.com',
            quantity: 2,
            unitPricePaise: 99900,
            osPricePaise: 0,
            discountPaise: 0,
            totalPricePaise: 199800,
            planSnapshot: { name: linuxBasicPlan.name },
            operatingSystemSnapshot: { name: ubuntu.name, version: ubuntu.version },
          },
        ],
      },
      payments: {
        create: [
          {
            userId: custA.user.id,
            provider: PaymentProvider.RAZORPAY,
            providerOrderId: 'order_p9_multi_002',
            providerPaymentId: 'pay_p9_multi_002',
            amountPaise: 199800,
            verifiedAmountPaise: 199800,
            currency: 'INR',
            status: PaymentStatus.CAPTURED,
            capturedAt: now,
            paidAt: now,
          },
        ],
      },
    },
    include: { items: true },
  });

  const paidWindowsOrder = await prisma.order.create({
    data: {
      orderNumber: 'RB-P9-WIN-003',
      userId: custA.user.id,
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
            hostname: 'win1.alice.example.com',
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
            userId: custA.user.id,
            provider: PaymentProvider.RAZORPAY,
            providerOrderId: 'order_p9_win_003',
            providerPaymentId: 'pay_p9_win_003',
            amountPaise: 299900,
            verifiedAmountPaise: 299900,
            currency: 'INR',
            status: PaymentStatus.CAPTURED,
            capturedAt: now,
            paidAt: now,
          },
        ],
      },
    },
    include: { items: true },
  });

  const unpaidOrder = await prisma.order.create({
    data: {
      orderNumber: 'RB-P9-UNPAID-004',
      userId: custA.user.id,
      status: OrderStatus.PENDING_PAYMENT,
      subtotalPaise: 99900,
      taxPaise: 0,
      taxRateBps: 0,
      discountPaise: 0,
      totalPaise: 99900,
      currency: 'INR',
      items: {
        create: [
          {
            planId: linuxBasicPlan.id,
            operatingSystemId: ubuntu.id,
            billingCycle: BillingCycle.MONTHLY,
            quantity: 1,
            unitPricePaise: 99900,
            osPricePaise: 0,
            discountPaise: 0,
            totalPricePaise: 99900,
            planSnapshot: { name: linuxBasicPlan.name },
            operatingSystemSnapshot: { name: ubuntu.name, version: ubuntu.version },
          },
        ],
      },
    },
  });

  const reconciliationOrder = await prisma.order.create({
    data: {
      orderNumber: 'RB-P9-RECON-005',
      userId: custA.user.id,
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
            planId: linuxBasicPlan.id,
            operatingSystemId: ubuntu.id,
            billingCycle: BillingCycle.MONTHLY,
            quantity: 1,
            unitPricePaise: 99900,
            osPricePaise: 0,
            discountPaise: 0,
            totalPricePaise: 99900,
            planSnapshot: { name: linuxBasicPlan.name },
            operatingSystemSnapshot: { name: ubuntu.name, version: ubuntu.version },
          },
        ],
      },
      payments: {
        create: [
          {
            userId: custA.user.id,
            provider: PaymentProvider.RAZORPAY,
            providerOrderId: 'order_p9_recon_005',
            providerPaymentId: 'pay_p9_recon_005',
            amountPaise: 99900,
            verifiedAmountPaise: 99900,
            currency: 'INR',
            status: PaymentStatus.CAPTURED,
            needsReconciliation: true,
            reconciliationNote: 'Manual hold for duplicate capture check',
            capturedAt: now,
            paidAt: now,
          },
        ],
      },
    },
  });

  return {
    ownerCtx,
    custA,
    custB,
    linuxProvider,
    inactiveProvider,
    paidLinuxOrder,
    multiUnitOrder,
    paidWindowsOrder,
    unpaidOrder,
    reconciliationOrder,
  };
}

describe('Phase 9: Manual VPS Provisioning & Server Lifecycle Backend', () => {
  beforeAll(async () => {
    const res = await prisma.$queryRaw<Array<{ db: string }>>`
      SELECT current_database() AS db
    `;
    if (res[0]?.db !== 'rajbull_vps_test') {
      throw new Error(`Aborted: running against wrong DB ${res[0]?.db}`);
    }
  });

  beforeEach(async () => {
    process.env.VPS_CREDENTIAL_ENCRYPTION_KEY = TEST_EPHEMERAL_CRED_KEY;
    process.env.VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION = '1';
    await cleanTestDb();
  });

  afterAll(async () => {
    await cleanTestDb();
    await disconnectPrisma();
  });

  it('enforces owner+MFA+CSRF authorization on provisioning and blocks cross-role access', async () => {
    const fx = await seedCatalogAndOrders();

    // Unauthenticated blocked
    const unauthQueue = await request(app).get('/api/admin/provisioning/queue');
    expect(unauthQueue.status).toBe(401);

    // Customer blocked from admin provisioning
    const custQueue = await fx.custA.agent.get('/api/admin/provisioning/queue');
    expect(custQueue.status).toBe(401);

    const custProvision = await fx.custA.agent
      .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
      .set('X-CSRF-Token', fx.custA.csrf)
      .set('Idempotency-Key', 'cust-attempt-1')
      .send({});
    expect(custProvision.status).toBe(401);

    // Owner without MFA step-2 blocked
    const pendingAgent = request.agent(app);
    const csrf1 = (await pendingAgent.get('/api/admin/auth/csrf')).body.data
      .csrfToken as string;
    const step1 = await pendingAgent
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', csrf1)
      .send({ email: fx.ownerCtx.owner.email, password: fx.ownerCtx.password });
    expect(step1.status).toBe(200);
    const noMfaRes = await pendingAgent.get('/api/admin/provisioning/summary');
    expect(noMfaRes.status).toBe(401);

    // Authenticated owner missing CSRF blocked
    const missingCsrf = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
      .set('Idempotency-Key', 'missing-csrf')
      .send({});
    expect(missingCsrf.status).toBe(403);
  });

  it('lists provisioning queue & summary accurately and rejects ineligible orders or invalid inputs', async () => {
    const fx = await seedCatalogAndOrders();

    const summaryRes = await fx.ownerCtx.agent.get('/api/admin/provisioning/summary');
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.summary.awaitingProvisioningOrders).toBe(4);
    expect(summaryRes.body.data.summary.pendingUnitsCount).toBe(5);

    const queueRes = await fx.ownerCtx.agent.get('/api/admin/provisioning/queue');
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.data.orders.length).toBe(4);

    // Reconciliation-flagged order shows isEligible: false
    const reconDetail = await fx.ownerCtx.agent.get(
      `/api/admin/provisioning/orders/${fx.reconciliationOrder.id}`,
    );
    expect(reconDetail.status).toBe(200);
    expect(reconDetail.body.data.order.provisioning.isEligible).toBe(false);
    expect(reconDetail.body.data.order.provisioning.ineligibilityReason).toContain(
      'reconciliation',
    );

    // Unpaid order provisioning rejected
    const unpaidRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.unpaidOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'unpaid-01')
      .send({
        providerId: fx.linuxProvider.id,
        providerServerId: 'prov-unpaid-ref',
        region: 'IN-BOM',
        hostname: 'unpaid.example.com',
        ipv4Address: '203.0.113.10',
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword: 'VpsInitialSecret#2026!',
      });
    expect(unpaidRes.status).toBe(409);
    expect(unpaidRes.body.code).toBe('ORDER_NOT_PAID');

    // Missing Idempotency-Key rejected
    const noKeyRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({
        providerId: fx.linuxProvider.id,
        providerServerId: 'prov-ref-1',
        region: 'IN-BOM',
        hostname: 'app1.alice.example.com',
        ipv4Address: '203.0.113.11',
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword: 'VpsInitialSecret#2026!',
      });
    expect(noKeyRes.status).toBe(400);
    expect(noKeyRes.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');

    // Inactive provider rejected
    const inactiveProvRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'inactive-prov-1')
      .send({
        providerId: fx.inactiveProvider.id,
        providerServerId: 'prov-ref-inactive',
        region: 'IN-BOM',
        hostname: 'app1.alice.example.com',
        ipv4Address: '203.0.113.12',
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword: 'VpsInitialSecret#2026!',
      });
    expect(inactiveProvRes.status).toBe(409);
    expect(inactiveProvRes.body.code).toBe('PROVIDER_INACTIVE');

    // Unsupported region / protocol rejected
    const badProtoRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'bad-proto-1')
      .send({
        providerId: fx.linuxProvider.id,
        providerServerId: 'prov-ref-badproto',
        region: 'IN-BOM',
        hostname: 'app1.alice.example.com',
        ipv4Address: '203.0.113.13',
        connectionProtocol: ConnectionProtocol.RDP,
        connectionPort: 3389,
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword: 'VpsInitialSecret#2026!',
      });
    expect(badProtoRes.status).toBe(400);
    expect(badProtoRes.body.code).toBe('INVALID_CONNECTION_PROTOCOL');
  });

  it('fails closed and rolls back atomically when VPS_CREDENTIAL_ENCRYPTION_KEY is missing or reuses SESSION_SECRET', async () => {
    const fx = await seedCatalogAndOrders();

    // 1. Missing encryption key rolls back transaction cleanly
    delete process.env.VPS_CREDENTIAL_ENCRYPTION_KEY;
    const missingKeyRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'missing-key-01')
      .send({
        providerId: fx.linuxProvider.id,
        providerServerId: 'prov-node-01',
        region: 'IN-BOM',
        hostname: 'app1.alice.example.com',
        ipv4Address: '203.0.113.20',
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword: 'VpsInitialSecret#2026!',
      });
    expect(missingKeyRes.status).toBe(500);
    expect(missingKeyRes.body.code).toBe('VPS_CREDENTIAL_ENCRYPTION_UNAVAILABLE');

    // Confirm atomic rollback
    const serversCountAfterMissing = await prisma.server.count();
    expect(serversCountAfterMissing).toBe(0);
    const orderAfterMissing = await prisma.order.findUniqueOrThrow({
      where: { id: fx.paidLinuxOrder.id },
    });
    expect(orderAfterMissing.status).toBe(OrderStatus.AWAITING_PROVISIONING);

    // 2. Reusing SESSION_SECRET is strictly refused
    if (process.env.SESSION_SECRET) {
      process.env.VPS_CREDENTIAL_ENCRYPTION_KEY = process.env.SESSION_SECRET;
      const reuseKeyRes = await fx.ownerCtx.agent
        .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
        .set('X-CSRF-Token', fx.ownerCtx.csrf)
        .set('Idempotency-Key', 'reuse-key-01')
        .send({
          providerId: fx.linuxProvider.id,
          providerServerId: 'prov-node-02',
          region: 'IN-BOM',
          hostname: 'app1.alice.example.com',
          ipv4Address: '203.0.113.21',
          authenticationMethod: VpsAuthenticationMethod.PASSWORD,
          username: 'root',
          initialPassword: 'VpsInitialSecret#2026!',
        });
      expect(reuseKeyRes.status).toBe(500);
      expect(reuseKeyRes.body.code).toBe('VPS_CREDENTIAL_ENCRYPTION_MISCONFIGURED');
      expect(await prisma.server.count()).toBe(0);
    }
  });

  it('provisions Linux & Windows VPS atomically, handles idempotency/concurrency, sends safe notification, and supports one-time customer credential reveal & Phase 8 dashboards', async () => {
    const fx = await seedCatalogAndOrders();
    const initialPassword = 'SuperStrongVpsPass!2026#99';

    // Calendar end-of-month clamping verification (Jan 31 -> Feb 28 non-leap year)
    await prisma.order.update({
      where: { id: fx.paidLinuxOrder.id },
      data: { createdAt: new Date('2026-01-31T09:00:00.000Z') },
    });
    const activatedAtIso = '2026-01-31T10:15:00.000Z';

    const provRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'prov-linux-key-001')
      .send({
        activatedAt: activatedAtIso,
        providerId: fx.linuxProvider.id,
        providerServerId: 'cloudin-vm-101',
        region: 'IN-BOM',
        displayName: 'Alice Production Node',
        hostname: 'app1.alice.example.com',
        ipv4Address: '203.0.113.30',
        ipv6Address: '2001:db8::30',
        additionalIpv4Addresses: ['203.0.113.31'],
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword,
        internalNotes: 'Owner internal rack note B4',
        providerCostPaise: 45000,
      });

    expect(provRes.status).toBe(201);
    expect(provRes.body.data.orderStatus).toBe(OrderStatus.ACTIVE);
    expect(provRes.body.data.provisionedServers).toHaveLength(1);
    const createdServer = provRes.body.data.provisionedServers[0];
    expect(createdServer.currentPeriodEnd).toBe('2026-02-28T10:15:00.000Z');
    // Plaintext password never returned or stored in idempotency response
    expect(JSON.stringify(provRes.body)).not.toContain(initialPassword);

    // Check DB ciphertext & outbox email contain zero plaintext password
    const dbCred = await prisma.serverCredential.findUniqueOrThrow({
      where: { serverId: createdServer.id },
    });
    expect(dbCred.encryptedCredential).toBeTruthy();
    expect(dbCred.encryptedCredential).not.toContain(initialPassword);
    expect(dbCred.revealedAt).toBeNull();

    const outbox = getTestEmailOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.to).toBe(fx.custA.user.email);
    expect(outbox[0]?.text).not.toContain(initialPassword);
    expect(outbox[0]?.text).not.toContain('Owner internal rack note');

    // Exact idempotent replay returns 200 without duplicating server or email
    const replayRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'prov-linux-key-001')
      .send({
        activatedAt: activatedAtIso,
        providerId: fx.linuxProvider.id,
        providerServerId: 'cloudin-vm-101',
        region: 'IN-BOM',
        displayName: 'Alice Production Node',
        hostname: 'app1.alice.example.com',
        ipv4Address: '203.0.113.30',
        ipv6Address: '2001:db8::30',
        additionalIpv4Addresses: ['203.0.113.31'],
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword,
        internalNotes: 'Owner internal rack note B4',
        providerCostPaise: 45000,
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.replayed).toBe(true);
    expect(await prisma.server.count()).toBe(1);
    expect(getTestEmailOutbox()).toHaveLength(1);

    // Same Idempotency-Key with modified payload fails 409
    const conflictRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'prov-linux-key-001')
      .send({
        providerId: fx.linuxProvider.id,
        providerServerId: 'cloudin-vm-101',
        region: 'IN-DEL',
        hostname: 'app1.alice.example.com',
        ipv4Address: '203.0.113.30',
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword,
      });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    // Owner server detail & customer server detail never expose password or ciphertext; customer never sees internalNotes/providerCostPaise
    const ownerDetail = await fx.ownerCtx.agent.get(
      `/api/admin/servers/${createdServer.id}`,
    );
    expect(ownerDetail.status).toBe(200);
    expect(ownerDetail.body.data.server.internalNotes).toBe('Owner internal rack note B4');
    expect(ownerDetail.body.data.server.providerCostPaise).toBe(45000);
    expect(ownerDetail.body.data.server.credentialSummary.hasUnrevealedPassword).toBe(
      true,
    );
    expect(JSON.stringify(ownerDetail.body)).not.toContain(initialPassword);

    const custServerDetail = await fx.custA.agent.get(
      `/api/customer/servers/${createdServer.id}`,
    );
    expect(custServerDetail.status).toBe(200);
    expect(custServerDetail.body.data.server.displayName).toBe('Alice Production Node');
    expect(custServerDetail.body.data.server.credentialStatus.canReveal).toBe(true);
    expect(custServerDetail.body.data.server.internalNotes).toBeUndefined();
    expect(custServerDetail.body.data.server.providerCostPaise).toBeUndefined();
    expect(custServerDetail.body.data.server.providerServerId).toBeUndefined();
    expect(JSON.stringify(custServerDetail.body)).not.toContain(initialPassword);

    // Other customer cannot reveal (403 + audit event logged)
    const otherReveal = await fx.custB.agent
      .post(`/api/customer/servers/${createdServer.id}/credentials/reveal`)
      .set('X-CSRF-Token', fx.custB.csrf)
      .send({ password: fx.custB.password });
    expect(otherReveal.status).toBe(403);

    // Wrong password rejected (401)
    const wrongPassReveal = await fx.custA.agent
      .post(`/api/customer/servers/${createdServer.id}/credentials/reveal`)
      .set('X-CSRF-Token', fx.custA.csrf)
      .send({ password: 'WrongPassword123!' });
    expect(wrongPassReveal.status).toBe(401);

    // Stale recent-auth rejected when password omitted
    await prisma.session.updateMany({
      where: { userId: fx.custA.user.id },
      data: { lastAuthAt: new Date(Date.now() - 60 * 60 * 1000) },
    });
    const staleReveal = await fx.custA.agent
      .post(`/api/customer/servers/${createdServer.id}/credentials/reveal`)
      .set('X-CSRF-Token', fx.custA.csrf)
      .send({});
    expect(staleReveal.status).toBe(403);
    expect(staleReveal.body.code).toBe('RECENT_AUTH_REQUIRED');

    // Valid reveal with password confirmation succeeds once and wipes stored ciphertext
    const revealRes = await fx.custA.agent
      .post(`/api/customer/servers/${createdServer.id}/credentials/reveal`)
      .set('X-CSRF-Token', fx.custA.csrf)
      .send({ password: fx.custA.password });
    expect(revealRes.status).toBe(200);
    expect(revealRes.body.data.credential.initialPassword).toBe(initialPassword);
    expect(revealRes.body.data.credential.username).toBe('root');
    expect(revealRes.body.data.credential.oneTimeRevealConsumed).toBe(true);

    const credAfterReveal = await prisma.serverCredential.findUniqueOrThrow({
      where: { serverId: createdServer.id },
    });
    expect(credAfterReveal.revealedAt).not.toBeNull();
    expect(credAfterReveal.revealCount).toBe(1);
    expect(credAfterReveal.encryptedCredential).toBeNull();

    // Audit log records reveal without exposing plaintext password
    const revealAudit = await prisma.auditLog.findFirstOrThrow({
      where: {
        actorUserId: fx.custA.user.id,
        action: 'SERVER_CREDENTIAL_REVEALED',
      },
    });
    expect(JSON.stringify(revealAudit.sanitizedMetadata)).not.toContain(initialPassword);

    // Second reveal strictly rejected (409)
    const secondReveal = await fx.custA.agent
      .post(`/api/customer/servers/${createdServer.id}/credentials/reveal`)
      .set('X-CSRF-Token', fx.custA.csrf)
      .send({ password: fx.custA.password });
    expect(secondReveal.status).toBe(409);
    expect(secondReveal.body.code).toBe('CREDENTIAL_ALREADY_REVEALED');

    // Phase 8 verification on newly provisioned VPS: dashboard, invoices, PDF, upgrade options
    const custDash = await fx.custA.agent.get('/api/customer/dashboard/summary');
    expect(custDash.status).toBe(200);
    expect(custDash.body.data.summary.servers.active).toBe(1);
    expect(custDash.body.data.summary.subscriptions.active).toBe(1);

    const upgradeOptions = await fx.custA.agent.get(
      `/api/customer/servers/${createdServer.id}/upgrade-options`,
    );
    expect(upgradeOptions.status).toBe(200);
    expect(upgradeOptions.body.data.upgrade.eligible).toBe(true);
    expect(upgradeOptions.body.data.upgrade.options.length).toBeGreaterThanOrEqual(1);

    const custInvoices = await fx.custA.agent.get('/api/customer/invoices');
    expect(custInvoices.status).toBe(200);
    const invId = custInvoices.body.data.invoices[0].id as string;
    const invPdf = await fx.custA.agent.get(
      `/api/customer/invoices/${invId}/download`,
    );
    expect(invPdf.status).toBe(200);
    expect(invPdf.headers['content-type']).toContain('application/pdf');

    // Concurrent race on Windows order with different Idempotency-Keys: only 1 succeeds
    const [race1, race2] = await Promise.all([
      fx.ownerCtx.agent
        .post(`/api/admin/provisioning/orders/${fx.paidWindowsOrder.id}/provision`)
        .set('X-CSRF-Token', fx.ownerCtx.csrf)
        .set('Idempotency-Key', 'win-race-1')
        .send({
          providerId: fx.linuxProvider.id,
          providerServerId: 'cloudin-win-201',
          region: 'IN-DEL',
          hostname: 'win1.alice.example.com',
          ipv4Address: '203.0.113.40',
          authenticationMethod: VpsAuthenticationMethod.PASSWORD,
          username: 'Administrator',
          initialPassword: 'WinServerComplexPass!2026',
        }),
      fx.ownerCtx.agent
        .post(`/api/admin/provisioning/orders/${fx.paidWindowsOrder.id}/provision`)
        .set('X-CSRF-Token', fx.ownerCtx.csrf)
        .set('Idempotency-Key', 'win-race-2')
        .send({
          providerId: fx.linuxProvider.id,
          providerServerId: 'cloudin-win-202',
          region: 'IN-DEL',
          hostname: 'win2.alice.example.com',
          ipv4Address: '203.0.113.41',
          authenticationMethod: VpsAuthenticationMethod.PASSWORD,
          username: 'Administrator',
          initialPassword: 'WinServerComplexPass!2026',
        }),
    ]);

    const raceStatuses = [race1.status, race2.status].sort((a, b) => a - b);
    expect(raceStatuses).toEqual([201, 409]);
  });

  it('supports multi-unit provisioning, failure/retry workflow, duplicate IP rejection, and server lifecycle sync', async () => {
    const fx = await seedCatalogAndOrders();

    // 1. Mark order FAILED then retry before provisioning
    const failRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.multiUnitOrder.id}/failure`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({
        failureCode: 'IP_POOL_EXHAUSTED',
        failureReason: 'Upstream provider IN-BOM IPv4 block temporarily exhausted',
        notes: 'Waiting for new subnet allocation',
      });
    expect(failRes.status).toBe(200);
    expect(failRes.body.data.orderStatus).toBe(OrderStatus.FAILED);

    const provisionWhileFailed = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.multiUnitOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'multi-fail-blocked')
      .send({
        providerId: fx.linuxProvider.id,
        providerServerId: 'cloudin-multi-fail',
        region: 'IN-BOM',
        hostname: 'node1.alice.example.com',
        ipv4Address: '203.0.113.50',
        authenticationMethod: VpsAuthenticationMethod.SSH_KEY,
        username: 'ubuntu',
        sshPublicKey:
          'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleTestPublicKeyMaterialForPhase9 alice@test',
      });
    expect(provisionWhileFailed.status).toBe(409);
    expect(provisionWhileFailed.body.code).toBe('ORDER_PROVISIONING_FAILED');

    const retryRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.multiUnitOrder.id}/retry`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({ notes: 'Subnet replenished' });
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.orderStatus).toBe(OrderStatus.AWAITING_PROVISIONING);

    // 2. Provision unit 1 with SSH_KEY mode -> order transitions to PROVISIONING
    const unit1Res = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.multiUnitOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'multi-unit-1')
      .send({
        orderItemId: fx.multiUnitOrder.items[0]!.id,
        unitIndex: 1,
        providerId: fx.linuxProvider.id,
        providerServerId: 'cloudin-multi-1',
        region: 'IN-BOM',
        hostname: 'node1.alice.example.com',
        ipv4Address: '203.0.113.51',
        authenticationMethod: VpsAuthenticationMethod.SSH_KEY,
        username: 'ubuntu',
        sshPublicKey:
          'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleTestPublicKeyMaterialForPhase9 alice@test',
      });
    expect(unit1Res.status).toBe(201);
    expect(unit1Res.body.data.orderStatus).toBe(OrderStatus.PROVISIONING);
    expect(unit1Res.body.data.provisioningProgress.remainingUnits).toBe(1);

    const server1Id = unit1Res.body.data.provisionedServers[0].id as string;

    // Customer reveal for SSH_KEY returns initialPassword: null & sshPublicKey
    const sshRevealRes = await fx.custA.agent
      .post(`/api/customer/servers/${server1Id}/credentials/reveal`)
      .set('X-CSRF-Token', fx.custA.csrf)
      .send({ password: fx.custA.password });
    expect(sshRevealRes.status).toBe(200);
    expect(sshRevealRes.body.data.credential.initialPassword).toBeNull();
    expect(sshRevealRes.body.data.credential.sshPublicKey).toContain('ssh-ed25519');

    // Duplicate active IPv4 rejected on unit 2
    const dupIpRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.multiUnitOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'multi-unit-2-dupip')
      .send({
        orderItemId: fx.multiUnitOrder.items[0]!.id,
        unitIndex: 2,
        providerId: fx.linuxProvider.id,
        providerServerId: 'cloudin-multi-2',
        region: 'IN-BOM',
        hostname: 'node2.alice.example.com',
        ipv4Address: '203.0.113.51',
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword: 'Node2Password!2026#1',
      });
    expect(dupIpRes.status).toBe(409);
    expect(dupIpRes.body.code).toBe('IPV4_ALREADY_ASSIGNED');

    // Provision unit 2 with distinct IPv4 -> order becomes ACTIVE
    const unit2Res = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.multiUnitOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'multi-unit-2-ok')
      .send({
        orderItemId: fx.multiUnitOrder.items[0]!.id,
        unitIndex: 2,
        providerId: fx.linuxProvider.id,
        providerServerId: 'cloudin-multi-2',
        region: 'IN-BOM',
        hostname: 'node2.alice.example.com',
        ipv4Address: '203.0.113.52',
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword: 'Node2Password!2026#1',
      });
    expect(unit2Res.status).toBe(201);
    expect(unit2Res.body.data.orderStatus).toBe(OrderStatus.ACTIVE);
    expect(unit2Res.body.data.provisioningProgress.remainingUnits).toBe(0);

    const server2Id = unit2Res.body.data.provisionedServers[0].id as string;

    // Verify attempts history exists
    const detailAfter = await fx.ownerCtx.agent.get(
      `/api/admin/provisioning/orders/${fx.multiUnitOrder.id}`,
    );
    expect(detailAfter.status).toBe(200);
    expect(detailAfter.body.data.order.provisioningAttempts[0].outcome).toBe(
      ProvisioningAttemptOutcome.SUCCEEDED,
    );

    // 3. Owner edits metadata & rotates credentials on server1
    const unconfirmedCredPatch = await fx.ownerCtx.agent
      .patch(`/api/admin/servers/${server1Id}`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        initialPassword: 'RotatedPassword!2026#1',
      });
    expect(unconfirmedCredPatch.status).toBe(400);

    const rotatedPassword = 'RotatedPassword!2026#2';
    const patchServerRes = await fx.ownerCtx.agent
      .patch(`/api/admin/servers/${server1Id}`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({
        displayName: 'Cluster Node Alpha',
        region: 'IN-DEL',
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword: rotatedPassword,
        credentialReplacementConfirmed: true,
      });
    expect(patchServerRes.status).toBe(200);
    expect(patchServerRes.body.data.server.displayName).toBe('Cluster Node Alpha');
    expect(patchServerRes.body.data.server.credentialSummary.hasUnrevealedPassword).toBe(
      true,
    );

    // Customer can reveal newly rotated password once
    const rotatedRevealRes = await fx.custA.agent
      .post(`/api/customer/servers/${server1Id}/credentials/reveal`)
      .set('X-CSRF-Token', fx.custA.csrf)
      .send({ password: fx.custA.password });
    expect(rotatedRevealRes.status).toBe(200);
    expect(rotatedRevealRes.body.data.credential.initialPassword).toBe(rotatedPassword);

    // 4. Lifecycle transitions: SUSPEND -> ACTIVE -> TERMINATE (requires infrastructureConfirmed)
    const suspendRes = await fx.ownerCtx.agent
      .patch(`/api/admin/servers/${server2Id}/status`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({
        status: ServerStatus.SUSPENDED,
        reason: 'Customer requested temporary maintenance pause',
      });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.server.status).toBe(ServerStatus.SUSPENDED);
    expect(suspendRes.body.data.server.subscription.status).toBe(
      SubscriptionStatus.SUSPENDED,
    );

    const upgradeWhileSuspended = await fx.custA.agent.get(
      `/api/customer/servers/${server2Id}/upgrade-options`,
    );
    expect(upgradeWhileSuspended.status).toBe(200);
    expect(upgradeWhileSuspended.body.data.upgrade.eligible).toBe(false);

    const reactivateRes = await fx.ownerCtx.agent
      .patch(`/api/admin/servers/${server2Id}/status`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({
        status: ServerStatus.ACTIVE,
        reason: 'Maintenance completed and verified',
      });
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.data.server.status).toBe(ServerStatus.ACTIVE);
    expect(reactivateRes.body.data.server.subscription.status).toBe(
      SubscriptionStatus.ACTIVE,
    );

    const terminateWithoutConfirm = await fx.ownerCtx.agent
      .patch(`/api/admin/servers/${server2Id}/status`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({
        status: ServerStatus.TERMINATED,
        reason: 'Customer requested server cancellation',
      });
    expect(terminateWithoutConfirm.status).toBe(400);
    expect(terminateWithoutConfirm.body.code).toBe(
      'INFRASTRUCTURE_CONFIRMATION_REQUIRED',
    );

    const terminateRes = await fx.ownerCtx.agent
      .patch(`/api/admin/servers/${server2Id}/status`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({
        status: ServerStatus.TERMINATED,
        reason: 'Confirmed decommission at CloudIN upstream dashboard',
        infrastructureConfirmed: true,
      });
    expect(terminateRes.status).toBe(200);
    expect(terminateRes.body.data.server.status).toBe(ServerStatus.TERMINATED);
    expect(terminateRes.body.data.server.subscription.status).toBe(
      SubscriptionStatus.CANCELLED,
    );

    // Terminated server cannot be reactivated or edited
    const reactivateTerminated = await fx.ownerCtx.agent
      .patch(`/api/admin/servers/${server2Id}/status`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({
        status: ServerStatus.ACTIVE,
        reason: 'Attempted invalid reactivation',
      });
    expect(reactivateTerminated.status).toBe(409);

    const editTerminated = await fx.ownerCtx.agent
      .patch(`/api/admin/servers/${server2Id}`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .send({ displayName: 'Should Fail' });
    expect(editTerminated.status).toBe(409);
  });

  it('enforces credential expiration and strict reveal rate limit', async () => {
    const fx = await seedCatalogAndOrders();

    // Provision Linux order normally
    const provRes = await fx.ownerCtx.agent
      .post(`/api/admin/provisioning/orders/${fx.paidLinuxOrder.id}/provision`)
      .set('X-CSRF-Token', fx.ownerCtx.csrf)
      .set('Idempotency-Key', 'rate-exp-1')
      .send({
        providerId: fx.linuxProvider.id,
        providerServerId: 'cloudin-exp-1',
        region: 'IN-BOM',
        hostname: 'exp.alice.example.com',
        ipv4Address: '203.0.113.60',
        authenticationMethod: VpsAuthenticationMethod.PASSWORD,
        username: 'root',
        initialPassword: 'TempExpiredPass!2026',
      });
    expect(provRes.status).toBe(201);
    const serverId = provRes.body.data.provisionedServers[0].id as string;

    // Backdate credential expiresAt into the past -> 410 CREDENTIAL_EXPIRED
    await prisma.serverCredential.update({
      where: { serverId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    for (let i = 0; i < 5; i += 1) {
      const expiredAttempt = await fx.custA.agent
        .post(`/api/customer/servers/${serverId}/credentials/reveal`)
        .set('X-CSRF-Token', fx.custA.csrf)
        .send({ password: fx.custA.password });
      expect(expiredAttempt.status).toBe(410);
      expect(expiredAttempt.body.code).toBe('CREDENTIAL_EXPIRED');
    }

    // 6th attempt hits dedicated reveal rate limiter (429 + Retry-After)
    const throttledAttempt = await fx.custA.agent
      .post(`/api/customer/servers/${serverId}/credentials/reveal`)
      .set('X-CSRF-Token', fx.custA.csrf)
      .send({ password: fx.custA.password });
    expect(throttledAttempt.status).toBe(429);
    expect(throttledAttempt.headers['retry-after']).toBeTruthy();
  });
});
