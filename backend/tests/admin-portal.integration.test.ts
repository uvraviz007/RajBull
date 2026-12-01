import 'dotenv/config';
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
  ServerStatus,
  StorageType,
  SubscriptionStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Enforce isolated test database BEFORE importing app/env
process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
if (!process.env.DATABASE_URL?.endsWith('/rajbull_vps_test')) {
  throw new Error(
    'Safety guard: integration tests must only run against rajbull_vps_test (set TEST_DATABASE_URL).',
  );
}

const { createApp } = await import('../src/app.js');
const { COOKIE_NAMES } = await import('../src/config/security.js');
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { clearRateLimitersForTest } = await import(
  '../src/middleware/rateLimit.middleware.js'
);
const { createSession } = await import('../src/services/session.service.js');
const { hashPassword } = await import('../src/utils/password.js');

const app = createApp();
const prisma = getPrismaClient();

async function cleanTestDb(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "server_metrics", "server_credentials", "servers", "subscriptions", "providers", "platform_settings", "refunds", "payments", "payment_webhook_events", "invoices", "order_items", "orders", "plan_operating_systems", "plan_prices", "plans", "operating_systems", "mfa_challenges", "mfa_recovery_codes", "user_mfa", "password_reset_tokens", "email_verification_tokens", "sessions" RESTART IDENTITY CASCADE',
  );
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_immutable_trigger"; TRUNCATE TABLE "audit_logs", "users" RESTART IDENTITY CASCADE; ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_immutable_trigger";',
  );
  clearRateLimitersForTest();
}

async function createOwnerWithMfa() {
  const password = 'OwnerSuperSecurePassphrase!2026';
  const owner = await prisma.user.create({
    data: {
      fullName: 'RAJBULL Owner',
      email: 'owner-admin7@rajbull.in',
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

  return { owner, agent, csrf };
}

async function createAuthenticatedCustomer(email: string, fullName: string, verified = true) {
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

  const agent = request.agent(app);
  let csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
  const loginRes = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ email, password });
  expect(loginRes.status).toBe(200);
  csrf = loginRes.body.data.csrfToken as string;

  return { user, agent, csrf };
}

async function seedPhase7Dataset() {
  const { owner, agent: ownerAgent, csrf: ownerCsrf } = await createOwnerWithMfa();
  const c1 = await createAuthenticatedCustomer('alice@customer.test', 'Alice Sharma', true);
  const c2User = await prisma.user.create({
    data: {
      fullName: 'Bob Verma',
      email: 'bob@customer.test',
      passwordHash: await hashPassword('CustomerSecurePass!2026'),
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: null,
    },
  });
  const c2 = { user: c2User };

  const linuxOs = await prisma.operatingSystem.create({
    data: {
      name: 'Ubuntu',
      slug: 'ubuntu-24-04',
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
      slug: 'windows-server-2022',
      version: '2022',
      family: OsFamily.WINDOWS,
      architecture: 'x86_64',
      requiresLicense: true,
      priceModifierPaise: 0,
      isActive: true,
    },
  });

  const linuxPlan = await prisma.plan.create({
    data: {
      name: 'RB-Linux Starter',
      slug: 'rb-linux-starter',
      productType: ProductType.LINUX,
      cpuCores: 2,
      ramMB: 2048,
      storageGB: 40,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 1000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      isActive: true,
      availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
      displayOrder: 1,
      prices: {
        create: {
          billingCycle: BillingCycle.MONTHLY,
          amountPaise: 49900,
          discountPaise: 0,
          currency: 'INR',
          isActive: true,
        },
      },
      operatingSystems: {
        create: { operatingSystemId: linuxOs.id },
      },
    },
  });

  const winPlan = await prisma.plan.create({
    data: {
      name: 'RB-Win Starter',
      slug: 'rb-win-starter',
      productType: ProductType.WINDOWS,
      cpuCores: 2,
      ramMB: 4096,
      storageGB: 60,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 2000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      isActive: true,
      availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
      displayOrder: 2,
      prices: {
        create: {
          billingCycle: BillingCycle.QUARTERLY,
          amountPaise: 389700,
          discountPaise: 0,
          currency: 'INR',
          isActive: true,
        },
      },
      operatingSystems: {
        create: { operatingSystemId: winOs.id },
      },
    },
  });

  const now = new Date();
  const capturedAt = new Date(now.getTime() - 2 * 60 * 60 * 1000);

  // Order 1: AWAITING_PROVISIONING + CAPTURED payment + ISSUED invoice + ACTIVE server
  const paidOrder = await prisma.order.create({
    data: {
      orderNumber: 'RB-20261201-PAID01',
      userId: c1.user.id,
      status: OrderStatus.AWAITING_PROVISIONING,
      subtotalPaise: 49900,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 49900,
      currency: 'INR',
      items: {
        create: {
          planId: linuxPlan.id,
          operatingSystemId: linuxOs.id,
          billingCycle: BillingCycle.MONTHLY,
          hostname: 'vps1.alice.test',
          quantity: 1,
          unitPricePaise: 49900,
          osPricePaise: 0,
          discountPaise: 0,
          totalPricePaise: 49900,
          planSnapshot: { name: linuxPlan.name, slug: linuxPlan.slug },
          operatingSystemSnapshot: { name: linuxOs.name, slug: linuxOs.slug },
        },
      },
    },
    include: { items: true },
  });

  const capturedPayment = await prisma.payment.create({
    data: {
      orderId: paidOrder.id,
      userId: c1.user.id,
      provider: PaymentProvider.RAZORPAY,
      providerOrderId: 'order_cap_p7_001',
      providerPaymentId: 'pay_cap_p7_001',
      amountPaise: 49900,
      verifiedAmountPaise: 49900,
      currency: 'INR',
      status: PaymentStatus.CAPTURED,
      capturedAt,
      paidAt: capturedAt,
      verifiedAt: capturedAt,
    },
  });

  const invoice = await prisma.invoice.create({
    data: {
      invoiceNumber: 'INV-20261201-0001',
      userId: c1.user.id,
      orderId: paidOrder.id,
      subtotalPaise: 49900,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 49900,
      currency: 'INR',
      status: InvoiceStatus.ISSUED,
      issuedAt: capturedAt,
    },
  });

  // Order 2: PENDING_PAYMENT + AUTHORIZED (must NOT count as captured revenue) + FAILED payment
  const pendingOrder = await prisma.order.create({
    data: {
      orderNumber: 'RB-20261201-PEND02',
      userId: c2.user.id,
      status: OrderStatus.PENDING_PAYMENT,
      subtotalPaise: 389700,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 389700,
      currency: 'INR',
      items: {
        create: {
          planId: winPlan.id,
          operatingSystemId: winOs.id,
          billingCycle: BillingCycle.QUARTERLY,
          hostname: 'win1.bob.test',
          quantity: 1,
          unitPricePaise: 389700,
          osPricePaise: 0,
          discountPaise: 0,
          totalPricePaise: 389700,
          planSnapshot: { name: winPlan.name, slug: winPlan.slug },
          operatingSystemSnapshot: { name: winOs.name, slug: winOs.slug },
        },
      },
    },
    include: { items: true },
  });

  await prisma.payment.create({
    data: {
      orderId: pendingOrder.id,
      userId: c2.user.id,
      provider: PaymentProvider.RAZORPAY,
      providerOrderId: 'order_auth_p7_002',
      providerPaymentId: 'pay_auth_p7_002',
      amountPaise: 389700,
      currency: 'INR',
      status: PaymentStatus.AUTHORIZED,
      authorizedAt: now,
    },
  });

  await prisma.payment.create({
    data: {
      orderId: pendingOrder.id,
      userId: c2.user.id,
      provider: PaymentProvider.RAZORPAY,
      providerOrderId: 'order_fail_p7_003',
      providerPaymentId: 'pay_fail_p7_003',
      amountPaise: 389700,
      currency: 'INR',
      status: PaymentStatus.FAILED,
      failureCode: 'BAD_REQUEST_ERROR',
      failureReason: 'Card declined',
    },
  });

  // Order 3: CANCELLED
  await prisma.order.create({
    data: {
      orderNumber: 'RB-20261201-CANC03',
      userId: c1.user.id,
      status: OrderStatus.CANCELLED,
      subtotalPaise: 49900,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 49900,
      currency: 'INR',
      cancelledAt: now,
      items: {
        create: {
          planId: linuxPlan.id,
          operatingSystemId: linuxOs.id,
          billingCycle: BillingCycle.MONTHLY,
          quantity: 1,
          unitPricePaise: 49900,
          osPricePaise: 0,
          discountPaise: 0,
          totalPricePaise: 49900,
          planSnapshot: { name: linuxPlan.name, slug: linuxPlan.slug },
          operatingSystemSnapshot: { name: linuxOs.name, slug: linuxOs.slug },
        },
      },
    },
  });

  // Provider + Subscription + Server + ServerCredential (to verify credentials are never leaked)
  const provider = await prisma.provider.create({
    data: {
      name: 'Infra DC Node One',
      providerType: 'KVM_CLOUD',
      supportedProductTypes: [ProductType.LINUX],
      availableRegions: ['in-bom-1'],
      isActive: true,
    },
  });

  const subscription = await prisma.subscription.create({
    data: {
      userId: c1.user.id,
      orderItemId: paidOrder.items[0].id,
      unitIndex: 1,
      planId: linuxPlan.id,
      billingCycle: BillingCycle.MONTHLY,
      renewalPricePaise: 49900,
      currency: 'INR',
      status: SubscriptionStatus.ACTIVE,
      startDate: now,
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + 30 * 86_400_000),
      nextRenewalDate: new Date(now.getTime() + 30 * 86_400_000),
    },
  });

  const server = await prisma.server.create({
    data: {
      userId: c1.user.id,
      subscriptionId: subscription.id,
      providerId: provider.id,
      operatingSystemId: linuxOs.id,
      hostname: 'vps1.alice.test',
      providerServerId: 'prov-srv-001',
      ipv4Address: '203.0.113.10',
      connectionPort: 22,
      connectionProtocol: ConnectionProtocol.SSH,
      username: 'root-secret-user',
      cpuCores: 2,
      ramMB: 2048,
      storageGB: 40,
      status: ServerStatus.ACTIVE,
      provisionedAt: now,
    },
  });

  await prisma.serverCredential.create({
    data: {
      serverId: server.id,
      encryptedCredential: 'SUPER_SECRET_ENCRYPTED_PASSWORD_CIPHERTEXT',
      encryptionNonce: 'secret-nonce-1234',
      authenticationTag: 'secret-tag-5678',
      encryptionKeyVersion: 1,
    },
  });

  return {
    owner,
    ownerAgent,
    ownerCsrf,
    c1,
    c2,
    linuxPlan,
    winPlan,
    paidOrder,
    pendingOrder,
    capturedPayment,
    invoice,
    provider,
    subscription,
    server,
  };
}

describe('Phase 7 Owner Admin Portal Integration Tests', () => {
  beforeAll(async () => {
    const dbRows = await prisma.$queryRaw<Array<{ db: string }>>`
      SELECT current_database() AS db
    `;
    if (dbRows[0]?.db !== 'rajbull_vps_test') {
      throw new Error(`Safety guard blocked database "${dbRows[0]?.db}"`);
    }
  });

  beforeEach(async () => {
    await cleanTestDb();
  });

  afterAll(async () => {
    await cleanTestDb();
    await disconnectPrisma();
  });

  it('rejects unauthenticated, customer, incomplete-MFA, and missing-CSRF access to admin portal routes', async () => {
    const { owner, ownerAgent, c1 } = await seedPhase7Dataset();

    // Unauthenticated
    const unauth = await request(app).get('/api/admin/dashboard/summary');
    expect(unauth.status).toBe(401);

    // Customer session cannot access admin endpoints (customer cookie is rejected on /api/admin)
    const custAttempt = await c1.agent.get('/api/admin/customers');
    expect(custAttempt.status).toBe(401);

    // Incomplete MFA session (mfaVerified: false) rejected with 403 MFA_REQUIRED
    const unverifiedSession = await createSession({
      userId: owner.id,
      role: UserRole.OWNER,
      mfaVerified: false,
    });
    const mfaIncomplete = await request(app)
      .get('/api/admin/dashboard/summary')
      .set('Cookie', `${COOKIE_NAMES.OWNER_SESSION}=${unverifiedSession.rawToken}`);
    expect(mfaIncomplete.status).toBe(403);
    expect(mfaIncomplete.body.code).toBe('MFA_REQUIRED');

    // Missing CSRF rejected on state-changing admin endpoints
    const noCsrf = await ownerAgent
      .patch(`/api/admin/customers/${c1.user.id}/status`)
      .send({ status: 'SUSPENDED' });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.code).toBe('CSRF_INVALID');
  });

  it('returns accurate database-derived dashboard statistics separating captured revenue from pending/authorized amounts', async () => {
    const { ownerAgent } = await seedPhase7Dataset();

    const res = await ownerAgent.get('/api/admin/dashboard/summary');
    expect(res.status).toBe(200);
    const { summary } = res.body.data;

    expect(summary.totals.totalCustomers).toBe(2);
    expect(summary.totals.activeCustomers).toBe(2);
    expect(summary.totals.totalOrders).toBe(3);
    expect(summary.totals.pendingPaymentOrders).toBe(1);
    expect(summary.totals.ordersAwaitingProvisioning).toBe(1);
    expect(summary.totals.cancelledOrders).toBe(1);
    expect(summary.totals.totalServers).toBe(1);
    expect(summary.totals.activeServers).toBe(1);
    expect(summary.totals.suspendedServers).toBe(0);
    expect(summary.totals.expiredServers).toBe(0);
    expect(summary.totals.capturedRevenuePaise).toBe(49900);
    expect(summary.totals.pendingPaymentAmountPaise).toBe(389700);
    expect(summary.totals.failedPaymentCount).toBe(1);
    expect(summary.totals.activeLinuxPlans).toBe(1);
    expect(summary.totals.activeWindowsPlans).toBe(1);
    expect(summary.recentOrders.length).toBeGreaterThanOrEqual(3);
    expect(summary.recentPayments.length).toBeGreaterThanOrEqual(3);
    expect(Array.isArray(summary.recentAdminActivity)).toBe(true);
  });

  it('supports customer search/filtering, prevents owner modification, and revokes sessions on suspension without terminating servers', async () => {
    const { owner, ownerAgent, ownerCsrf, c1, server } = await seedPhase7Dataset();

    // Filter verified customers
    const listRes = await ownerAgent.get('/api/admin/customers?emailVerified=true&search=alice');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.customers).toHaveLength(1);
    expect(listRes.body.data.customers[0].email).toBe('alice@customer.test');
    expect(JSON.stringify(listRes.body)).not.toContain('passwordHash');

    // Sub-resources
    const [detailRes, ordersRes, paymentsRes, serversRes] = await Promise.all([
      ownerAgent.get(`/api/admin/customers/${c1.user.id}`),
      ownerAgent.get(`/api/admin/customers/${c1.user.id}/orders`),
      ownerAgent.get(`/api/admin/customers/${c1.user.id}/payments`),
      ownerAgent.get(`/api/admin/customers/${c1.user.id}/servers`),
    ]);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.customer.summary.capturedSpentPaise).toBe(49900);
    expect(ordersRes.body.data.orders).toHaveLength(2);
    expect(paymentsRes.body.data.payments).toHaveLength(1);
    expect(serversRes.body.data.servers).toHaveLength(1);

    // Prevent owner modification through customer endpoints
    const ownerProtectRes = await ownerAgent
      .patch(`/api/admin/customers/${owner.id}/status`)
      .set('X-CSRF-Token', ownerCsrf)
      .send({ status: 'SUSPENDED' });
    expect(ownerProtectRes.status).toBe(403);
    expect(ownerProtectRes.body.code).toBe('OWNER_ACCOUNT_PROTECTED');

    // Customer is currently authenticated
    const beforeSuspend = await c1.agent.get('/api/auth/me');
    expect(beforeSuspend.status).toBe(200);

    // Suspend customer
    const suspendRes = await ownerAgent
      .patch(`/api/admin/customers/${c1.user.id}/status`)
      .set('X-CSRF-Token', ownerCsrf)
      .set('X-Request-Id', 'req-suspend-cust-01')
      .send({ status: 'SUSPENDED', reason: 'Manual compliance review' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.customer.status).toBe('SUSPENDED');
    expect(suspendRes.body.data.revokedSessionsCount).toBeGreaterThanOrEqual(1);

    // Customer session is revoked and subsequent requests fail
    const afterSuspend = await c1.agent.get('/api/auth/me');
    expect(afterSuspend.status).toBe(401);

    // Upstream VPS server remains untouched (ACTIVE)
    const serverAfter = await prisma.server.findUniqueOrThrow({ where: { id: server.id } });
    expect(serverAfter.status).toBe(ServerStatus.ACTIVE);
    expect(serverAfter.terminatedAt).toBeNull();

    // Reactivate customer
    const reactivateRes = await ownerAgent
      .patch(`/api/admin/customers/${c1.user.id}/status`)
      .set('X-CSRF-Token', ownerCsrf)
      .send({ status: 'ACTIVE', reason: 'Review cleared' });
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.data.customer.status).toBe('ACTIVE');
  });

  it('supports order management filters and prohibits arbitrary order status overrides', async () => {
    const { ownerAgent, ownerCsrf, paidOrder, pendingOrder } = await seedPhase7Dataset();

    const listRes = await ownerAgent.get(
      '/api/admin/orders?productType=WINDOWS&billingCycle=QUARTERLY&status=PENDING_PAYMENT',
    );
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.orders).toHaveLength(1);
    expect(listRes.body.data.orders[0].id).toBe(pendingOrder.id);

    const awaitingRes = await ownerAgent.get('/api/admin/orders/awaiting-provisioning');
    expect(awaitingRes.status).toBe(200);
    expect(awaitingRes.body.data.orders).toHaveLength(1);
    expect(awaitingRes.body.data.orders[0].id).toBe(paidOrder.id);

    const summaryRes = await ownerAgent.get('/api/admin/orders/summary');
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.summary.totalOrders).toBe(3);
    expect(summaryRes.body.data.summary.byProductType.LINUX.ordersCount).toBe(2);
    expect(summaryRes.body.data.summary.byProductType.WINDOWS.ordersCount).toBe(1);

    const detailRes = await ownerAgent.get(`/api/admin/orders/${paidOrder.id}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.order.provisioningStatus.provisionedServers).toBe(1);

    // Arbitrary manual order status override does not exist / cannot mark unpaid order PAID
    const overrideRes = await ownerAgent
      .patch(`/api/admin/orders/${pendingOrder.id}/status`)
      .set('X-CSRF-Token', ownerCsrf)
      .send({ status: 'PAID' });
    expect(overrideRes.status).toBe(404);

    const pendingAfter = await prisma.order.findUniqueOrThrow({
      where: { id: pendingOrder.id },
    });
    expect(pendingAfter.status).toBe(OrderStatus.PENDING_PAYMENT);
  });

  it('returns read-only VPS inventory and invoices without exposing encrypted server credentials', async () => {
    const { ownerAgent, server, invoice } = await seedPhase7Dataset();

    const [serversRes, serverDetailRes, serversSummaryRes, invoicesRes, invoiceDetailRes] =
      await Promise.all([
        ownerAgent.get('/api/admin/servers?search=203.0.113.10'),
        ownerAgent.get(`/api/admin/servers/${server.id}`),
        ownerAgent.get('/api/admin/servers/summary'),
        ownerAgent.get('/api/admin/invoices?search=INV-20261201'),
        ownerAgent.get(`/api/admin/invoices/${invoice.id}`),
      ]);

    expect(serversRes.status).toBe(200);
    expect(serversRes.body.data.servers).toHaveLength(1);
    expect(serverDetailRes.status).toBe(200);
    expect(serversSummaryRes.status).toBe(200);
    expect(serversSummaryRes.body.data.summary.activeServers).toBe(1);

    const serializedServer = JSON.stringify(serverDetailRes.body);
    expect(serializedServer).not.toContain('SUPER_SECRET_ENCRYPTED_PASSWORD_CIPHERTEXT');
    expect(serializedServer).not.toContain('encryptedCredential');
    expect(serializedServer).not.toContain('root-secret-user');

    expect(invoicesRes.status).toBe(200);
    expect(invoicesRes.body.data.invoices).toHaveLength(1);
    expect(invoiceDetailRes.status).toBe(200);
    expect(invoiceDetailRes.body.data.invoice.invoiceNumber).toBe('INV-20261201-0001');
  });

  it('returns empty servers and zero summary counts when no VPS records exist', async () => {
    const { agent: ownerAgent } = await createOwnerWithMfa();

    const [serversRes, summaryRes] = await Promise.all([
      ownerAgent.get('/api/admin/servers'),
      ownerAgent.get('/api/admin/servers/summary'),
    ]);

    expect(serversRes.status).toBe(200);
    expect(serversRes.body.data.servers).toEqual([]);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.summary.totalServers).toBe(0);
    expect(summaryRes.body.data.summary.activeServers).toBe(0);
  });

  it('manages infrastructure providers while rejecting secrets and preventing duplicate names', async () => {
    const { ownerAgent, ownerCsrf, provider } = await seedPhase7Dataset();

    const createRes = await ownerAgent
      .post('/api/admin/providers')
      .set('X-CSRF-Token', ownerCsrf)
      .send({
        name: 'Secondary Baremetal DC',
        websiteUrl: 'https://provider.example.test',
        providerType: 'DEDICATED_KVM',
        description: 'Secondary region provider',
        supportedProductTypes: ['LINUX', 'WINDOWS'],
        availableRegions: ['in-del-1', 'in-bom-1'],
        contactEmail: 'noc@provider.example.test',
        accountReference: 'ACCT-02',
      });
    expect(createRes.status).toBe(201);
    const createdId = createRes.body.data.provider.id as string;

    // Secret fields rejected via strict validation
    const secretRejected = await ownerAgent
      .post('/api/admin/providers')
      .set('X-CSRF-Token', ownerCsrf)
      .send({
        name: 'Bad Secret Provider',
        providerType: 'KVM',
        apiKey: 'plain-secret',
      });
    expect(secretRejected.status).toBe(400);

    // Duplicate name conflict
    const dupRes = await ownerAgent
      .post('/api/admin/providers')
      .set('X-CSRF-Token', ownerCsrf)
      .send({
        name: 'Secondary Baremetal DC',
        providerType: 'KVM',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('PROVIDER_NAME_EXISTS');

    const updateRes = await ownerAgent
      .patch(`/api/admin/providers/${createdId}`)
      .set('X-CSRF-Token', ownerCsrf)
      .send({ availableRegions: ['in-del-1'] });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.provider.availableRegions).toEqual(['in-del-1']);

    const statusRes = await ownerAgent
      .patch(`/api/admin/providers/${provider.id}/status`)
      .set('X-CSRF-Token', ownerCsrf)
      .send({ isActive: false, reason: 'Maintenance window' });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.provider.isActive).toBe(false);
    expect(statusRes.body.data.provider.associatedServerCount).toBe(1);
  });

  it('computes accurate business analytics, enforces date range limits, and records request-correlated audit logs and settings', async () => {
    const { ownerAgent, ownerCsrf } = await seedPhase7Dataset();

    const [revRes, custRes, ordRes, planRes, payRes] = await Promise.all([
      ownerAgent.get('/api/admin/analytics/revenue?granularity=daily'),
      ownerAgent.get('/api/admin/analytics/customers?granularity=weekly'),
      ownerAgent.get('/api/admin/analytics/orders?granularity=monthly'),
      ownerAgent.get('/api/admin/analytics/plans'),
      ownerAgent.get('/api/admin/analytics/payments?granularity=daily'),
    ]);

    expect(revRes.status).toBe(200);
    expect(revRes.body.data.analytics.totals.capturedRevenuePaise).toBe(49900);
    expect(JSON.stringify(revRes.body)).not.toContain('profit');

    expect(custRes.status).toBe(200);
    expect(custRes.body.data.analytics.totals.totalCustomers).toBe(2);

    expect(ordRes.status).toBe(200);
    expect(ordRes.body.data.analytics.totals.productTypeDistribution.LINUX.ordersCount).toBe(2);
    expect(ordRes.body.data.analytics.totals.productTypeDistribution.WINDOWS.ordersCount).toBe(1);

    expect(planRes.status).toBe(200);
    expect(planRes.body.data.analytics.plans.length).toBe(2);

    expect(payRes.status).toBe(200);
    // 1 CAPTURED and 1 FAILED => 50% successRatePercent
    expect(payRes.body.data.analytics.totals.capturedCount).toBe(1);
    expect(payRes.body.data.analytics.totals.failedCount).toBe(1);
    expect(payRes.body.data.analytics.totals.successRatePercent).toBe(50);

    // Date range > 366 days rejected
    const tooWide = await ownerAgent.get(
      '/api/admin/analytics/revenue?startDate=2024-01-01&endDate=2026-12-01',
    );
    expect(tooWide.status).toBe(400);
    expect(tooWide.body.code).toBe('DATE_RANGE_TOO_LARGE');

    // Settings GET & PATCH (rejects unknown / sensitive keys)
    const getSettings = await ownerAgent.get('/api/admin/settings');
    expect(getSettings.status).toBe(200);
    expect(getSettings.body.data.settings.businessDisplayName).toBeNull();
    expect(JSON.stringify(getSettings.body)).not.toContain('SESSION_SECRET');

    const badSettings = await ownerAgent
      .patch('/api/admin/settings')
      .set('X-CSRF-Token', ownerCsrf)
      .send({ RAZORPAY_KEY_SECRET: 'nope' });
    expect(badSettings.status).toBe(400);

    const patchSettings = await ownerAgent
      .patch('/api/admin/settings')
      .set('X-CSRF-Token', ownerCsrf)
      .set('X-Request-Id', 'req-settings-update-01')
      .send({
        businessDisplayName: 'RAJBULL VPS',
        publicContactEmail: 'support@rajbull.in',
        defaultDisplayTimezone: 'Asia/Kolkata',
      });
    expect(patchSettings.status).toBe(200);
    expect(patchSettings.body.data.settings.businessDisplayName).toBe('RAJBULL VPS');

    // Activity logs filter by requestId & action
    const logsRes = await ownerAgent.get(
      '/api/admin/activity-logs?requestId=req-settings-update-01',
    );
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.logs).toHaveLength(1);
    const logId = logsRes.body.data.logs[0].id as string;
    expect(logsRes.body.data.logs[0].action).toBe('ADMIN_SETTINGS_UPDATED');

    const logDetailRes = await ownerAgent.get(`/api/admin/activity-logs/${logId}`);
    expect(logDetailRes.status).toBe(200);
    expect(logDetailRes.body.data.log.id).toBe(logId);

    // No audit log deletion endpoint
    const deleteLogRes = await ownerAgent
      .delete(`/api/admin/activity-logs/${logId}`)
      .set('X-CSRF-Token', ownerCsrf);
    expect(deleteLogRes.status).toBe(404);
  });

  it('supports pagination, sorting, and Phase 6 payment customer/orderNumber filters without breaking Phase 5 plan APIs', async () => {
    const { ownerAgent, c1, paidOrder, linuxPlan } = await seedPhase7Dataset();

    const page1 = await ownerAgent.get(
      '/api/admin/customers?page=1&limit=1&sortBy=email&sortOrder=asc',
    );
    expect(page1.status).toBe(200);
    expect(page1.body.data.customers).toHaveLength(1);
    expect(page1.body.data.customers[0].email).toBe('alice@customer.test');
    expect(page1.body.data.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    });

    const page2 = await ownerAgent.get(
      '/api/admin/customers?page=2&limit=1&sortBy=email&sortOrder=asc',
    );
    expect(page2.status).toBe(200);
    expect(page2.body.data.customers[0].email).toBe('bob@customer.test');

    const paymentsByCustomerAndOrder = await ownerAgent.get(
      `/api/admin/payments?customerId=${c1.user.id}&orderNumber=${paidOrder.orderNumber}`,
    );
    expect(paymentsByCustomerAndOrder.status).toBe(200);
    expect(paymentsByCustomerAndOrder.body.data.payments).toHaveLength(1);

    const adminPlans = await ownerAgent.get('/api/admin/plans');
    expect(adminPlans.status).toBe(200);
    expect(
      adminPlans.body.data.plans.some((p: { id: string }) => p.id === linuxPlan.id),
    ).toBe(true);
  });
});
