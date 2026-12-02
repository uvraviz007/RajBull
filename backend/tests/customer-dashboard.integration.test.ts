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

const { createApp } = await import('../src/app.js');
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { clearRateLimitersForTest } = await import(
  '../src/middleware/rateLimit.middleware.js'
);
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

async function loginCustomerAgent(email: string, password: string, userAgent = 'Phase8TestClient/1.0') {
  const agent = request.agent(app);
  const csrfRes = await agent.get('/api/auth/csrf');
  expect(csrfRes.status).toBe(200);
  let csrf = csrfRes.body.data.csrfToken as string;

  const loginRes = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf)
    .set('User-Agent', userAgent)
    .send({ email, password });
  expect(loginRes.status).toBe(200);
  csrf = loginRes.body.data.csrfToken as string;

  return { agent, csrf };
}

async function createCustomerWithSession(email: string, fullName: string, verified = true) {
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

  const { agent, csrf } = await loginCustomerAgent(email, password);
  return { user, password, agent, csrf };
}

async function seedPhase8Fixtures() {
  const custA = await createCustomerWithSession('alice-p8@example.com', 'Alice P8');
  const custB = await createCustomerWithSession('bob-p8@example.com', 'Bob P8');
  const custEmpty = await createCustomerWithSession('empty-p8@example.com', 'Empty P8');

  const ubuntu = await prisma.operatingSystem.create({
    data: {
      name: 'Ubuntu',
      slug: 'ubuntu-24-04-p8',
      version: '24.04 LTS',
      family: OsFamily.LINUX,
      architecture: 'x86_64',
      requiresLicense: false,
      priceModifierPaise: 0,
      isActive: true,
    },
  });

  const debian = await prisma.operatingSystem.create({
    data: {
      name: 'Debian',
      slug: 'debian-12-p8',
      version: '12 Bookworm',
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
      slug: 'win-2022-p8',
      version: '2022',
      family: OsFamily.WINDOWS,
      architecture: 'x86_64',
      requiresLicense: true,
      priceModifierPaise: 0,
      isActive: true,
    },
  });

  const starterLinux = await prisma.plan.create({
    data: {
      name: 'RB-Linux Starter',
      slug: 'rb-linux-starter-p8',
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
        create: [{ operatingSystemId: ubuntu.id }, { operatingSystemId: debian.id }],
      },
    },
  });

  const proLinux = await prisma.plan.create({
    data: {
      name: 'RB-Linux Pro',
      slug: 'rb-linux-pro-p8',
      productType: ProductType.LINUX,
      cpuCores: 4,
      ramMB: 8192,
      storageGB: 100,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 4000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      isActive: true,
      availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
      displayOrder: 2,
      prices: {
        create: {
          billingCycle: BillingCycle.MONTHLY,
          amountPaise: 149900,
          discountPaise: 0,
          currency: 'INR',
          isActive: true,
        },
      },
      operatingSystems: {
        create: [{ operatingSystemId: ubuntu.id }],
      },
    },
  });

  // Linux plan with higher specs but incompatible OS (Debian only, not Ubuntu)
  const debianOnlyLinux = await prisma.plan.create({
    data: {
      name: 'RB-Linux Debian Only',
      slug: 'rb-linux-debian-only-p8',
      productType: ProductType.LINUX,
      cpuCores: 8,
      ramMB: 16384,
      storageGB: 200,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 5000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      isActive: true,
      availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
      displayOrder: 3,
      prices: {
        create: {
          billingCycle: BillingCycle.MONTHLY,
          amountPaise: 249900,
          discountPaise: 0,
          currency: 'INR',
          isActive: true,
        },
      },
      operatingSystems: {
        create: [{ operatingSystemId: debian.id }],
      },
    },
  });

  // Windows plan (incompatible product type for Linux server upgrades)
  const winPlan = await prisma.plan.create({
    data: {
      name: 'RB-Win Enterprise',
      slug: 'rb-win-enterprise-p8',
      productType: ProductType.WINDOWS,
      cpuCores: 8,
      ramMB: 16384,
      storageGB: 200,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 5000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      isActive: true,
      availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
      displayOrder: 4,
      prices: {
        create: {
          billingCycle: BillingCycle.MONTHLY,
          amountPaise: 429900,
          discountPaise: 0,
          currency: 'INR',
          isActive: true,
        },
      },
      operatingSystems: {
        create: [{ operatingSystemId: winOs.id }],
      },
    },
  });

  const provider = await prisma.provider.create({
    data: {
      name: 'Hidden Upstream Provider',
      providerType: 'KVM',
      accountReference: 'SECRET-INTERNAL-ACCOUNT-REF',
      internalNotes: 'OWNER-ONLY-INTERNAL-COST-NOTE',
      isActive: true,
    },
  });

  const now = new Date();
  const expirySoon = new Date(now.getTime() + 10 * 86_400_000);
  const expiryLater = new Date(now.getTime() + 25 * 86_400_000);

  // Customer A: 1 completed order + captured payment + issued invoice + active subscription + active server
  const orderA1 = await prisma.order.create({
    data: {
      orderNumber: 'RB-P8-A001',
      userId: custA.user.id,
      status: OrderStatus.ACTIVE,
      subtotalPaise: 49900,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 49900,
      currency: 'INR',
      items: {
        create: {
          planId: starterLinux.id,
          operatingSystemId: ubuntu.id,
          billingCycle: BillingCycle.MONTHLY,
          hostname: 'alpha.alice.vps',
          quantity: 1,
          unitPricePaise: 49900,
          osPricePaise: 0,
          discountPaise: 0,
          totalPricePaise: 49900,
          planSnapshot: { name: starterLinux.name, slug: starterLinux.slug },
          operatingSystemSnapshot: { name: ubuntu.name, slug: ubuntu.slug },
        },
      },
    },
    include: { items: true },
  });

  const paymentA1 = await prisma.payment.create({
    data: {
      orderId: orderA1.id,
      userId: custA.user.id,
      provider: PaymentProvider.RAZORPAY,
      providerOrderId: 'order_p8_a001',
      providerPaymentId: 'pay_p8_a001',
      amountPaise: 49900,
      verifiedAmountPaise: 49900,
      currency: 'INR',
      status: PaymentStatus.CAPTURED,
      paymentMethod: 'upi',
      capturedAt: now,
      paidAt: now,
      verifiedAt: now,
    },
  });

  const invoiceA1 = await prisma.invoice.create({
    data: {
      invoiceNumber: 'INV-P8-A001',
      userId: custA.user.id,
      orderId: orderA1.id,
      subtotalPaise: 49900,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 49900,
      currency: 'INR',
      status: InvoiceStatus.ISSUED,
      issuedAt: now,
    },
  });

  const subA1 = await prisma.subscription.create({
    data: {
      userId: custA.user.id,
      orderItemId: orderA1.items[0].id,
      unitIndex: 1,
      planId: starterLinux.id,
      billingCycle: BillingCycle.MONTHLY,
      renewalPricePaise: 49900,
      currency: 'INR',
      status: SubscriptionStatus.ACTIVE,
      startDate: now,
      currentPeriodStart: now,
      currentPeriodEnd: expirySoon,
      nextRenewalDate: expirySoon,
    },
  });

  const serverA1 = await prisma.server.create({
    data: {
      userId: custA.user.id,
      subscriptionId: subA1.id,
      providerId: provider.id,
      operatingSystemId: ubuntu.id,
      hostname: 'alpha.alice.vps',
      region: 'in-bom-1',
      providerServerId: 'SECRET-PROVIDER-SRV-A1',
      ipv4Address: '203.0.113.50',
      connectionPort: 22,
      connectionProtocol: ConnectionProtocol.SSH,
      username: 'root-secret-a1',
      cpuCores: 2,
      ramMB: 2048,
      storageGB: 40,
      status: ServerStatus.ACTIVE,
      provisionedAt: now,
    },
  });

  await prisma.serverCredential.create({
    data: {
      serverId: serverA1.id,
      encryptedCredential: 'SECRET_CIPHERTEXT_A1',
      encryptionNonce: 'nonce-a1',
      authenticationTag: 'tag-a1',
      encryptionKeyVersion: 1,
    },
  });

  // Customer A also has a PENDING_PAYMENT order + PENDING payment attempt (must NOT count as captured expenditure)
  const orderA2 = await prisma.order.create({
    data: {
      orderNumber: 'RB-P8-A002',
      userId: custA.user.id,
      status: OrderStatus.PENDING_PAYMENT,
      subtotalPaise: 149900,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 149900,
      currency: 'INR',
      items: {
        create: {
          planId: proLinux.id,
          operatingSystemId: ubuntu.id,
          billingCycle: BillingCycle.MONTHLY,
          quantity: 1,
          unitPricePaise: 149900,
          osPricePaise: 0,
          discountPaise: 0,
          totalPricePaise: 149900,
          planSnapshot: { name: proLinux.name, slug: proLinux.slug },
          operatingSystemSnapshot: { name: ubuntu.name, slug: ubuntu.slug },
        },
      },
    },
  });

  await prisma.payment.create({
    data: {
      orderId: orderA2.id,
      userId: custA.user.id,
      provider: PaymentProvider.RAZORPAY,
      providerOrderId: 'order_p8_a002_pend',
      amountPaise: 149900,
      currency: 'INR',
      status: PaymentStatus.PENDING,
    },
  });

  // Customer B: separate resources (order, payment, invoice, subscription, suspended server) for BOLA/IDOR tests
  const orderB1 = await prisma.order.create({
    data: {
      orderNumber: 'RB-P8-B001',
      userId: custB.user.id,
      status: OrderStatus.ACTIVE,
      subtotalPaise: 149900,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 149900,
      currency: 'INR',
      items: {
        create: {
          planId: proLinux.id,
          operatingSystemId: ubuntu.id,
          billingCycle: BillingCycle.MONTHLY,
          hostname: 'beta.bob.vps',
          quantity: 1,
          unitPricePaise: 149900,
          osPricePaise: 0,
          discountPaise: 0,
          totalPricePaise: 149900,
          planSnapshot: { name: proLinux.name, slug: proLinux.slug },
          operatingSystemSnapshot: { name: ubuntu.name, slug: ubuntu.slug },
        },
      },
    },
    include: { items: true },
  });

  const paymentB1 = await prisma.payment.create({
    data: {
      orderId: orderB1.id,
      userId: custB.user.id,
      provider: PaymentProvider.RAZORPAY,
      providerOrderId: 'order_p8_b001',
      providerPaymentId: 'pay_p8_b001',
      amountPaise: 149900,
      verifiedAmountPaise: 149900,
      currency: 'INR',
      status: PaymentStatus.CAPTURED,
      capturedAt: now,
      paidAt: now,
      verifiedAt: now,
    },
  });

  const invoiceB1 = await prisma.invoice.create({
    data: {
      invoiceNumber: 'INV-P8-B001',
      userId: custB.user.id,
      orderId: orderB1.id,
      subtotalPaise: 149900,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 149900,
      currency: 'INR',
      status: InvoiceStatus.ISSUED,
      issuedAt: now,
    },
  });

  const subB1 = await prisma.subscription.create({
    data: {
      userId: custB.user.id,
      orderItemId: orderB1.items[0].id,
      unitIndex: 1,
      planId: proLinux.id,
      billingCycle: BillingCycle.MONTHLY,
      renewalPricePaise: 149900,
      currency: 'INR',
      status: SubscriptionStatus.ACTIVE,
      startDate: now,
      currentPeriodStart: now,
      currentPeriodEnd: expiryLater,
      nextRenewalDate: expiryLater,
    },
  });

  const serverB1 = await prisma.server.create({
    data: {
      userId: custB.user.id,
      subscriptionId: subB1.id,
      providerId: provider.id,
      operatingSystemId: ubuntu.id,
      hostname: 'beta.bob.vps',
      region: 'in-del-1',
      providerServerId: 'SECRET-PROVIDER-SRV-B1',
      ipv4Address: '203.0.113.99',
      connectionPort: 22,
      connectionProtocol: ConnectionProtocol.SSH,
      username: 'root-secret-b1',
      cpuCores: 4,
      ramMB: 8192,
      storageGB: 100,
      status: ServerStatus.SUSPENDED,
      suspendedAt: now,
    },
  });

  return {
    custA,
    custB,
    custEmpty,
    starterLinux,
    proLinux,
    debianOnlyLinux,
    winPlan,
    orderA1,
    orderA2,
    paymentA1,
    invoiceA1,
    subA1,
    serverA1,
    orderB1,
    paymentB1,
    invoiceB1,
    subB1,
    serverB1,
  };
}

describe('Phase 8 Customer Dashboard Integration Tests', () => {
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

  it('enforces customer authentication, email verification, active status, CSRF, and owner isolation', async () => {
    const { custA } = await seedPhase8Fixtures();
    const unverified = await createCustomerWithSession(
      'unverified-p8@example.com',
      'Unverified User',
      false,
    );

    // Unauthenticated rejected
    expect((await request(app).get('/api/customer/dashboard/summary')).status).toBe(401);

    // Unverified session rejected with 403 EMAIL_NOT_VERIFIED on customer dashboard
    const { generateOpaqueToken, hashToken } = await import('../src/utils/token.js');
    const { COOKIE_NAMES } = await import('../src/config/security.js');
    const rawUnverifiedToken = generateOpaqueToken(32);
    await prisma.session.create({
      data: {
        userId: unverified.user.id,
        tokenHash: hashToken(rawUnverifiedToken),
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const unverifiedRes = await request(app)
      .get('/api/customer/dashboard/summary')
      .set('Cookie', `${COOKIE_NAMES.CUSTOMER_SESSION}=${rawUnverifiedToken}`);
    expect(unverifiedRes.status).toBe(403);
    expect(unverifiedRes.body.code).toBe('EMAIL_NOT_VERIFIED');

    // Owner session cookie cannot be used as customer session on /api/customer/*
    const ownerUser = await prisma.user.create({
      data: {
        fullName: 'Owner Isolation',
        email: 'owner-isolation-p8@rajbull.in',
        passwordHash: await hashPassword('OwnerSuperSecurePassphrase!2026'),
        role: UserRole.OWNER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });
    const rawOwnerToken = generateOpaqueToken(32);
    await prisma.session.create({
      data: {
        userId: ownerUser.id,
        tokenHash: hashToken(rawOwnerToken),
        mfaVerified: true,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const ownerOnCustomerRes = await request(app)
      .get('/api/customer/dashboard/summary')
      .set('Cookie', `${COOKIE_NAMES.OWNER_SESSION}=${rawOwnerToken}`);
    expect(ownerOnCustomerRes.status).toBe(401);

    // Missing CSRF & Invalid CSRF rejected on PATCH /api/customer/profile
    const noCsrf = await custA.agent
      .patch('/api/customer/profile')
      .send({ fullName: 'Blocked Update' });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.code).toBe('CSRF_INVALID');

    const badCsrf = await custA.agent
      .patch('/api/customer/profile')
      .set('X-CSRF-Token', 'invalid.csrf.token')
      .send({ fullName: 'Blocked Update' });
    expect(badCsrf.status).toBe(403);
    expect(badCsrf.body.code).toBe('CSRF_INVALID');

    // Suspended customer immediately blocked
    await prisma.user.update({
      where: { id: custA.user.id },
      data: { status: UserStatus.SUSPENDED },
    });
    const suspendedRes = await custA.agent.get('/api/customer/dashboard/summary');
    expect(suspendedRes.status).toBe(401);

    // Customer cannot access /api/admin endpoints
    await prisma.user.update({
      where: { id: custA.user.id },
      data: { status: UserStatus.ACTIVE },
    });
    const adminAttempt = await custA.agent.get('/api/admin/dashboard/summary');
    expect(adminAttempt.status).toBe(401);
  });

  it('returns accurate customer-scoped dashboard summary and zero/empty state when customer has no data', async () => {
    const { custA, custEmpty } = await seedPhase8Fixtures();

    const summaryRes = await custA.agent.get('/api/customer/dashboard/summary');
    expect(summaryRes.status).toBe(200);
    const { summary } = summaryRes.body.data;

    expect(summary.account.email).toBe('alice-p8@example.com');
    expect(summary.servers).toEqual({
      total: 1,
      active: 1,
      suspended: 0,
      expired: 0,
    });
    expect(summary.subscriptions.total).toBe(1);
    expect(summary.subscriptions.active).toBe(1);
    expect(summary.subscriptions.upcomingExpirationsCount).toBe(1);
    expect(summary.orders).toEqual({
      total: 2,
      pendingPayment: 1,
      awaitingProvisioning: 0,
      completed: 1,
      cancelled: 0,
    });
    // Strictly counts CAPTURED payment (49900), NOT pending payment (149900)
    expect(summary.payments.totalCapturedAmountPaise).toBe(49900);
    expect(summary.payments.capturedPaymentsCount).toBe(1);
    expect(summary.recentOrders).toHaveLength(2);
    expect(summary.recentPayments).toHaveLength(2);
    expect(summary.recentInvoices).toHaveLength(1);

    // Empty dashboard for customer with no orders/servers/invoices
    const emptyRes = await custEmpty.agent.get('/api/customer/dashboard/summary');
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data.summary.servers.total).toBe(0);
    expect(emptyRes.body.data.summary.subscriptions.total).toBe(0);
    expect(emptyRes.body.data.summary.orders.total).toBe(0);
    expect(emptyRes.body.data.summary.payments.totalCapturedAmountPaise).toBe(0);
    expect(emptyRes.body.data.summary.recentOrders).toEqual([]);
    expect(emptyRes.body.data.summary.recentInvoices).toEqual([]);
  });

  it('enforces strict cross-customer ownership and excludes sensitive credentials across servers, subscriptions, orders, payments, and invoices', async () => {
    const {
      custA,
      custB,
      serverA1,
      serverB1,
      subB1,
      orderB1,
      paymentB1,
      invoiceA1,
      invoiceB1,
    } = await seedPhase8Fixtures();

    // Customer A server list, summary, and detail exclude credentials/internal provider fields
    const [srvList, srvSummary, srvDetail] = await Promise.all([
      custA.agent.get('/api/customer/servers?page=1&limit=10'),
      custA.agent.get('/api/customer/servers/summary'),
      custA.agent.get(`/api/customer/servers/${serverA1.id}`),
    ]);
    expect(srvList.status).toBe(200);
    expect(srvList.body.data.servers).toHaveLength(1);
    expect(srvSummary.body.data.summary.activeServers).toBe(1);
    expect(srvDetail.status).toBe(200);
    expect(srvDetail.body.data.server.region).toBe('in-bom-1');

    const srvText = JSON.stringify(srvDetail.body);
    expect(srvText).not.toContain('SECRET_CIPHERTEXT_A1');
    expect(srvText).not.toContain('SECRET-PROVIDER-SRV-A1');
    expect(srvText).not.toContain('root-secret-a1');
    expect(srvText).not.toContain('OWNER-ONLY-INTERNAL-COST-NOTE');
    expect(srvText).not.toContain('SECRET-INTERNAL-ACCOUNT-REF');

    // Customer A subscriptions
    const subList = await custA.agent.get('/api/customer/subscriptions');
    expect(subList.status).toBe(200);
    expect(subList.body.data.subscriptions).toHaveLength(1);
    expect(subList.body.data.subscriptions[0].remainingDays).toBeGreaterThan(0);

    // Customer A cannot access ANY of Customer B's resources even with valid UUIDs
    expect((await custA.agent.get(`/api/customer/servers/${serverB1.id}`)).status).toBe(403);
    expect((await custA.agent.get(`/api/customer/subscriptions/${subB1.id}`)).status).toBe(403);
    expect((await custA.agent.get(`/api/orders/${orderB1.id}`)).status).toBe(403);
    expect((await custA.agent.get(`/api/payments/${paymentB1.id}`)).status).toBe(403);
    expect((await custA.agent.get(`/api/customer/invoices/${invoiceB1.id}`)).status).toBe(403);
    expect(
      (await custA.agent.get(`/api/customer/invoices/${invoiceB1.id}/download`)).status,
    ).toBe(403);

    // Customer A can view own invoice and download PDF binary
    const [invList, invDetail, invDownload] = await Promise.all([
      custA.agent.get('/api/customer/invoices'),
      custA.agent.get(`/api/customer/invoices/${invoiceA1.id}`),
      custA.agent.get(`/api/customer/invoices/${invoiceA1.id}/download`),
    ]);
    expect(invList.status).toBe(200);
    expect(invList.body.data.invoices).toHaveLength(1);
    expect(invDetail.status).toBe(200);
    expect(invDetail.body.data.invoice.isTaxInvoice).toBe(false);
    expect(invDetail.body.data.invoice.paymentReference.transactionId).toBe('pay_p8_a001');

    expect(invDownload.status).toBe(200);
    expect(invDownload.headers['content-type']).toContain('application/pdf');
    expect(invDownload.headers['content-disposition']).toContain('RAJBULL-INV-P8-A001.pdf');
    const pdfBuffer = Buffer.isBuffer(invDownload.body)
      ? invDownload.body
      : Buffer.from(invDownload.text ?? '');
    expect(pdfBuffer.toString('utf8').startsWith('%PDF-1.4')).toBe(true);

    // Payment date filter & Order provisioning progress
    const today = new Date().toISOString().slice(0, 10);
    const payFilter = await custA.agent.get(
      `/api/payments?status=CAPTURED&startDate=${today}&endDate=${today}`,
    );
    expect(payFilter.status).toBe(200);
    expect(payFilter.body.data.payments).toHaveLength(1);

    const ordersRes = await custA.agent.get('/api/orders');
    expect(ordersRes.status).toBe(200);
    expect(ordersRes.body.data.orders[0].provisioningProgress).toBeDefined();

    // Unauthenticated invoice download rejected
    expect(
      (await request(app).get(`/api/customer/invoices/${invoiceA1.id}/download`)).status,
    ).toBe(401);

    // Invalid pagination/filter rejected
    expect((await custA.agent.get('/api/customer/servers?limit=500')).status).toBe(400);
    expect((await custB.agent.get('/api/customer/invoices?status=BOGUS')).status).toBe(400);
  });

  it('evaluates VPS upgrade eligibility and rejects incompatible plans, suspended servers, and client-supplied prices', async () => {
    const {
      custA,
      custB,
      serverA1,
      serverB1,
      starterLinux,
      proLinux,
      debianOnlyLinux,
      winPlan,
    } = await seedPhase8Fixtures();

    // Upgrade options for Customer A's active Ubuntu server include ONLY proLinux
    const optionsRes = await custA.agent.get(
      `/api/customer/servers/${serverA1.id}/upgrade-options`,
    );
    expect(optionsRes.status).toBe(200);
    const { upgrade } = optionsRes.body.data;
    expect(upgrade.eligible).toBe(true);
    expect(upgrade.prorationAvailable).toBe(false);
    expect(upgrade.prorationPolicyStatus).toBe('PRORATION_POLICY_NOT_DEFINED');
    expect(upgrade.options).toHaveLength(1);
    expect(upgrade.options[0].planId).toBe(proLinux.id);

    // Authoritative quote for proLinux
    const quoteRes = await custA.agent
      .post(`/api/customer/servers/${serverA1.id}/upgrade-quote`)
      .set('X-CSRF-Token', custA.csrf)
      .send({ targetPlanSlug: proLinux.slug, billingCycle: 'MONTHLY' });
    expect(quoteRes.status).toBe(200);
    expect(quoteRes.body.data.quote.authoritativeCyclePricing.totalCyclePaise).toBe(149900);
    expect(quoteRes.body.data.quote.prorationAvailable).toBe(false);
    expect(quoteRes.body.data.quote.proratedQuote).toBeNull();

    // Reject client-supplied prices/discounts
    const tamperRes = await custA.agent
      .post(`/api/customer/servers/${serverA1.id}/upgrade-quote`)
      .set('X-CSRF-Token', custA.csrf)
      .send({ targetPlanSlug: proLinux.slug, pricePaise: 100 });
    expect(tamperRes.status).toBe(400);

    // Reject incompatible Windows plan, incompatible Debian-only plan, and same plan
    const winQuote = await custA.agent
      .post(`/api/customer/servers/${serverA1.id}/upgrade-quote`)
      .set('X-CSRF-Token', custA.csrf)
      .send({ targetPlanSlug: winPlan.slug });
    expect(winQuote.status).toBe(400);
    expect(winQuote.body.code).toBe('INCOMPATIBLE_PRODUCT_TYPE');

    const debianQuote = await custA.agent
      .post(`/api/customer/servers/${serverA1.id}/upgrade-quote`)
      .set('X-CSRF-Token', custA.csrf)
      .send({ targetPlanSlug: debianOnlyLinux.slug });
    expect(debianQuote.status).toBe(400);
    expect(debianQuote.body.code).toBe('INCOMPATIBLE_OPERATING_SYSTEM');

    const sameQuote = await custA.agent
      .post(`/api/customer/servers/${serverA1.id}/upgrade-quote`)
      .set('X-CSRF-Token', custA.csrf)
      .send({ targetPlanSlug: starterLinux.slug });
    expect(sameQuote.status).toBe(400);
    expect(sameQuote.body.code).toBe('SAME_PLAN_SELECTED');

    // Suspended server (Customer B) returns eligible: false and rejects quote with 409
    const suspOptions = await custB.agent.get(
      `/api/customer/servers/${serverB1.id}/upgrade-options`,
    );
    expect(suspOptions.status).toBe(200);
    expect(suspOptions.body.data.upgrade.eligible).toBe(false);

    const suspQuote = await custB.agent
      .post(`/api/customer/servers/${serverB1.id}/upgrade-quote`)
      .set('X-CSRF-Token', custB.csrf)
      .send({ targetPlanSlug: proLinux.slug });
    expect(suspQuote.status).toBe(409);
  });

  it('supports profile updates, protected field rejection, session management, and allowlisted customer activity', async () => {
    const { custA, custB } = await seedPhase8Fixtures();

    // Update profile
    const patchRes = await custA.agent
      .patch('/api/customer/profile')
      .set('X-CSRF-Token', custA.csrf)
      .send({
        fullName: 'Alice Sharma',
        phoneNumber: '+91-9876543210',
        companyName: 'Alice Cloud Labs',
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.profile.fullName).toBe('Alice Sharma');
    expect(patchRes.body.data.profile.phoneNumber).toBe('+91-9876543210');
    expect(patchRes.body.data.profile.companyName).toBe('Alice Cloud Labs');

    // Reject protected / mass-assignment fields
    for (const payload of [
      { role: 'OWNER' },
      { status: 'SUSPENDED' },
      { email: 'hacked@example.com' },
      { emailVerifiedAt: new Date().toISOString() },
    ]) {
      const badPatch = await custA.agent
        .patch('/api/customer/profile')
        .set('X-CSRF-Token', custA.csrf)
        .send(payload);
      expect(badPatch.status).toBe(400);
    }

    // Create second login session for Customer A, list sessions, revoke second session
    const secondLogin = await loginCustomerAgent(
      custA.user.email,
      custA.password,
      'SecondBrowser/2.0',
    );
    const sessionsRes = await custA.agent.get('/api/customer/security/sessions');
    expect(sessionsRes.status).toBe(200);
    const sessions = sessionsRes.body.data.sessions as Array<{
      id: string;
      isCurrent: boolean;
      userAgent: string | null;
    }>;
    expect(sessions).toHaveLength(2);
    expect(JSON.stringify(sessionsRes.body)).not.toContain('tokenHash');

    const currentSession = sessions.find((s) => s.isCurrent)!;
    const otherSession = sessions.find((s) => !s.isCurrent)!;

    // Cannot revoke current session via DELETE /security/sessions/:id
    const selfRevoke = await custA.agent
      .delete(`/api/customer/security/sessions/${currentSession.id}`)
      .set('X-CSRF-Token', custA.csrf);
    expect(selfRevoke.status).toBe(409);

    // Customer B cannot revoke Customer A's session
    const crossRevoke = await custB.agent
      .delete(`/api/customer/security/sessions/${otherSession.id}`)
      .set('X-CSRF-Token', custB.csrf);
    expect(crossRevoke.status).toBe(403);

    // Customer A revokes second session -> secondLogin immediately gets 401
    const revokeRes = await custA.agent
      .delete(`/api/customer/security/sessions/${otherSession.id}`)
      .set('X-CSRF-Token', custA.csrf);
    expect(revokeRes.status).toBe(200);
    expect((await secondLogin.agent.get('/api/customer/profile')).status).toBe(401);

    // Activity history returns only Customer A allowlisted events without requestId
    const actRes = await custA.agent.get(
      '/api/customer/activity?action=CUSTOMER_PROFILE_UPDATED',
    );
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.activities).toHaveLength(1);
    expect(actRes.body.data.activities[0].action).toBe('CUSTOMER_PROFILE_UPDATED');
    expect(JSON.stringify(actRes.body)).not.toContain('requestId');
  });
});
