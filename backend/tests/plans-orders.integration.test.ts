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

const { createApp } = await import('../src/app.js');
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { clearRateLimitersForTest } = await import(
  '../src/middleware/rateLimit.middleware.js'
);
const { clearTestEmailOutbox } = await import('../src/services/email.service.js');
const { hashPassword } = await import('../src/utils/password.js');

const app = createApp();
const prisma = getPrismaClient();

async function getCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agent.get('/api/auth/csrf');
  expect(res.status).toBe(200);
  return res.body.data.csrfToken as string;
}

async function cleanTestDb(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "order_items", "orders", "plan_operating_systems", "plan_prices", "plans", "operating_systems", "mfa_challenges", "mfa_recovery_codes", "user_mfa", "password_reset_tokens", "email_verification_tokens", "sessions" RESTART IDENTITY CASCADE',
  );
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_immutable_trigger"; TRUNCATE TABLE "audit_logs", "users" RESTART IDENTITY CASCADE; ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_immutable_trigger";',
  );
  clearRateLimitersForTest();
  clearTestEmailOutbox();
}

async function seedCatalogForTest() {
  const ubuntu = await prisma.operatingSystem.create({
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

  const windowsServer = await prisma.operatingSystem.create({
    data: {
      name: 'Windows Server',
      slug: 'windows-server-2022',
      version: '2022 Standard',
      family: OsFamily.WINDOWS,
      architecture: 'x86_64',
      requiresLicense: true,
      priceModifierPaise: 50000, // ₹500/mo license modifier
      isActive: true,
    },
  });

  const linuxPlan = await prisma.plan.create({
    data: {
      name: 'RB Linux Developer',
      slug: 'rb-linux-developer',
      description: 'Balanced NVMe Linux VPS',
      productType: ProductType.LINUX,
      cpuCores: 2,
      ramMB: 4096,
      storageGB: 60,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 2000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      features: ['Full Root Access', 'Instant Reboot'],
      isActive: true,
      isFeatured: true,
      availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
      displayOrder: 1,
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
            billingCycle: BillingCycle.QUARTERLY,
            amountPaise: 299700,
            discountPaise: 15000,
            currency: 'INR',
            isActive: true,
          },
          {
            billingCycle: BillingCycle.HALF_YEARLY,
            amountPaise: 599400,
            discountPaise: 40000,
            currency: 'INR',
            isActive: true,
          },
          {
            billingCycle: BillingCycle.YEARLY,
            amountPaise: 1198800,
            discountPaise: 120000,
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

  const windowsPlan = await prisma.plan.create({
    data: {
      name: 'RB Windows Standard',
      slug: 'rb-windows-standard',
      description: 'Windows Server RDP VPS',
      productType: ProductType.WINDOWS,
      cpuCores: 4,
      ramMB: 8192,
      storageGB: 100,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 3000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      features: ['Full Administrator RDP'],
      isActive: true,
      isFeatured: false,
      availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
      displayOrder: 2,
      prices: {
        create: [
          {
            billingCycle: BillingCycle.MONTHLY,
            amountPaise: 199900,
            discountPaise: 0,
            currency: 'INR',
            isActive: true,
          },
          {
            billingCycle: BillingCycle.QUARTERLY,
            amountPaise: 599700,
            discountPaise: 0,
            currency: 'INR',
            isActive: true,
          },
        ],
      },
      operatingSystems: {
        create: [{ operatingSystemId: windowsServer.id }],
      },
    },
  });

  const outOfStockPlan = await prisma.plan.create({
    data: {
      name: 'RB Stockout Plan',
      slug: 'rb-stockout-plan',
      productType: ProductType.LINUX,
      cpuCores: 8,
      ramMB: 16384,
      storageGB: 200,
      storageType: StorageType.NVME,
      bandwidthLimitGB: 5000,
      networkSpeedMbps: 2000,
      ipv4Count: 1,
      features: [],
      isActive: true,
      isFeatured: false,
      availabilityStatus: PlanAvailabilityStatus.OUT_OF_STOCK,
      displayOrder: 3,
      prices: {
        create: [
          {
            billingCycle: BillingCycle.MONTHLY,
            amountPaise: 499900,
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

  const inactivePlan = await prisma.plan.create({
    data: {
      name: 'RB Hidden Draft',
      slug: 'rb-hidden-draft',
      productType: ProductType.LINUX,
      cpuCores: 1,
      ramMB: 1024,
      storageGB: 20,
      storageType: StorageType.SSD,
      bandwidthLimitGB: 500,
      networkSpeedMbps: 500,
      ipv4Count: 1,
      features: [],
      isActive: false,
      isFeatured: false,
      availabilityStatus: PlanAvailabilityStatus.COMING_SOON,
      displayOrder: 4,
      prices: {
        create: [
          {
            billingCycle: BillingCycle.MONTHLY,
            amountPaise: 39900,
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

  return { ubuntu, windowsServer, linuxPlan, windowsPlan, outOfStockPlan, inactivePlan };
}

async function createAndLoginCustomer(email: string, verified = true) {
  const password = 'CustomerSecurePass!2026';
  const user = await prisma.user.create({
    data: {
      fullName: 'Test Customer',
      email,
      passwordHash: await hashPassword(password),
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: verified ? new Date() : null,
    },
  });

  const agent = request.agent(app);
  let csrf = await getCsrf(agent);
  const loginRes = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ email, password });
  expect(loginRes.status).toBe(200);
  csrf = loginRes.body.data.csrfToken as string;

  return { user, agent, csrf };
}

async function createAndLoginOwnerWithMfa() {
  const password = 'OwnerSuperSecurePassphrase!2026';
  const owner = await prisma.user.create({
    data: {
      fullName: 'RAJBULL Owner',
      email: 'owner@rajbull.in',
      passwordHash: await hashPassword(password),
      role: UserRole.OWNER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });

  const agent = request.agent(app);
  let csrf = await getCsrf(agent);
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
  const manualKey = enrollStart.body.data.manualEntryKey as string;

  const totp = new OTPAuth.TOTP({
    issuer: 'RAJBULL VPS',
    label: owner.email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(manualKey),
  });
  const confirm = await agent
    .post('/api/admin/auth/mfa/enroll/confirm')
    .set('X-CSRF-Token', csrf)
    .send({ code: totp.generate() });
  expect(confirm.status).toBe(200);
  csrf = confirm.body.data.csrfToken as string;

  return { owner, agent, csrf };
}

describe('Phase 5 VPS Plans & Order Management Integration Suite', () => {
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

  it('lists active public plans with filtering, sorting, OS resolution, and omits inactive/cost fields', async () => {
    const { linuxPlan } = await seedCatalogForTest();

    const allRes = await request(app).get('/api/plans');
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.plans).toHaveLength(3); // excludes inactivePlan
    expect(
      allRes.body.data.plans.some((p: { slug: string }) => p.slug === 'rb-hidden-draft'),
    ).toBe(false);

    const linuxMonthlyRes = await request(app).get(
      '/api/plans?category=LINUX&billingCycle=MONTHLY&sortBy=price&sortOrder=asc',
    );
    expect(linuxMonthlyRes.status).toBe(200);
    expect(linuxMonthlyRes.body.data.plans).toHaveLength(2);

    const linuxRes = await request(app).get(
      '/api/plans?category=LINUX&billingCycle=YEARLY&sortBy=price&sortOrder=asc',
    );
    expect(linuxRes.status).toBe(200);
    expect(linuxRes.body.data.plans).toHaveLength(1);
    const devPlan = linuxRes.body.data.plans[0];
    expect(devPlan.slug).toBe(linuxPlan.slug);
    expect(devPlan.providerCostPaise).toBeUndefined();
    expect(devPlan.marginPaise).toBeUndefined();
    expect(devPlan.prices.some((p: { billingCycle: string }) => p.billingCycle === 'HALF_YEARLY')).toBe(
      true,
    );

    const detailRes = await request(app).get(`/api/plans/${linuxPlan.slug}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.plan.id).toBe(linuxPlan.id);
    expect(detailRes.body.data.plan.operatingSystems).toHaveLength(1);

    const osRes = await request(app).get(`/api/plans/${linuxPlan.slug}/operating-systems`);
    expect(osRes.status).toBe(200);
    expect(osRes.body.data.operatingSystems[0].slug).toBe('ubuntu-24-04');

    const hiddenRes = await request(app).get('/api/plans/rb-hidden-draft');
    expect(hiddenRes.status).toBe(404);
  });

  it('requires authentication and CSRF on quote/order and validates OS compatibility, availability, and hostname', async () => {
    const { ubuntu, windowsServer, linuxPlan, windowsPlan, outOfStockPlan } =
      await seedCatalogForTest();

    // Unauthenticated quote rejected
    const unauthQuote = await request(app).post('/api/orders/quote').send({
      planId: linuxPlan.id,
      operatingSystemId: ubuntu.id,
      billingCycle: 'MONTHLY',
    });
    expect([401, 403]).toContain(unauthQuote.status);

    const { agent, csrf } = await createAndLoginCustomer('buyer@example.com', true);

    // Missing CSRF rejected
    const noCsrfQuote = await agent.post('/api/orders/quote').send({
      planId: linuxPlan.id,
      operatingSystemId: ubuntu.id,
      billingCycle: 'MONTHLY',
    });
    expect(noCsrfQuote.status).toBe(403);
    expect(noCsrfQuote.body.code).toBe('CSRF_INVALID');

    // Incompatible OS rejected
    const badOsQuote = await agent
      .post('/api/orders/quote')
      .set('X-CSRF-Token', csrf)
      .send({
        planId: linuxPlan.id,
        operatingSystemId: windowsServer.id,
        billingCycle: 'MONTHLY',
      });
    expect(badOsQuote.status).toBe(400);
    expect(badOsQuote.body.code).toBe('INVALID_OPERATING_SYSTEM');

    // Invalid hostname rejected
    const badHostname = await agent
      .post('/api/orders/quote')
      .set('X-CSRF-Token', csrf)
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
        hostname: 'INVALID HOST!!',
      });
    expect(badHostname.status).toBe(400);

    // Out-of-stock plan rejected
    const stockoutQuote = await agent
      .post('/api/orders/quote')
      .set('X-CSRF-Token', csrf)
      .send({
        planId: outOfStockPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
      });
    expect(stockoutQuote.status).toBe(409);
    expect(stockoutQuote.body.code).toBe('PLAN_UNAVAILABLE');

    // Quarterly Linux quote includes discount accurately
    const linuxQuote = await agent
      .post('/api/orders/quote')
      .set('X-CSRF-Token', csrf)
      .send({
        planSlug: linuxPlan.slug,
        operatingSystemId: ubuntu.id,
        billingCycle: 'QUARTERLY',
        quantity: 2,
        hostname: 'node1.rajbull.in',
      });
    expect(linuxQuote.status).toBe(200);
    expect(linuxQuote.body.data.quote.subtotalPaise).toBe(599400);
    expect(linuxQuote.body.data.quote.discountPaise).toBe(30000);
    expect(linuxQuote.body.data.quote.totalPaise).toBe(569400);

    // Quarterly Windows quote includes OS license modifier * months
    const winQuote = await agent
      .post('/api/orders/quote')
      .set('X-CSRF-Token', csrf)
      .send({
        planId: windowsPlan.id,
        operatingSystemId: windowsServer.id,
        billingCycle: 'QUARTERLY',
        quantity: 1,
      });
    expect(winQuote.status).toBe(200);
    expect(winQuote.body.data.quote.unitBasePaise).toBe(599700);
    expect(winQuote.body.data.quote.unitOsModifierPaise).toBe(150000);
    expect(winQuote.body.data.quote.totalPaise).toBe(749700);
  });

  it('blocks unverified customer orders, prevents price/status tampering, enforces idempotency, isolates orders, and supports cancellation', async () => {
    const { ubuntu, linuxPlan } = await seedCatalogForTest();

    const unverified = await createAndLoginCustomer('unverified@example.com', true);
    await prisma.user.update({
      where: { id: unverified.user.id },
      data: { emailVerifiedAt: null },
    });
    const unverifiedRes = await unverified.agent
      .post('/api/orders')
      .set('X-CSRF-Token', unverified.csrf)
      .set('Idempotency-Key', 'idem-unverified-0001')
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
      });
    expect(unverifiedRes.status).toBe(403);
    expect(unverifiedRes.body.code).toBe('EMAIL_NOT_VERIFIED');

    const custA = await createAndLoginCustomer('alice@example.com', true);
    const custB = await createAndLoginCustomer('bob@example.com', true);

    // Missing Idempotency-Key rejected
    const missingKey = await custA.agent
      .post('/api/orders')
      .set('X-CSRF-Token', custA.csrf)
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
      });
    expect(missingKey.status).toBe(400);
    expect(missingKey.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');

    // Client tampering with unknown fields (e.g. totalPaise/status) rejected by Zod .strict()
    const tamperedFields = await custA.agent
      .post('/api/orders')
      .set('X-CSRF-Token', custA.csrf)
      .set('Idempotency-Key', 'idem-tamper-0001')
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
        totalPaise: 100,
        status: 'ACTIVE',
      });
    expect(tamperedFields.status).toBe(400);

    // Stale expectedTotalPaise rejected cleanly
    const staleExpected = await custA.agent
      .post('/api/orders')
      .set('X-CSRF-Token', custA.csrf)
      .set('Idempotency-Key', 'idem-mismatch-0001')
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
        expectedTotalPaise: 100,
      });
    expect(staleExpected.status).toBe(409);
    expect(staleExpected.body.code).toBe('PRICE_CHANGED');

    // Valid creation -> 201 PENDING_PAYMENT + snapshot
    const createRes = await custA.agent
      .post('/api/orders')
      .set('X-CSRF-Token', custA.csrf)
      .set('Idempotency-Key', 'idem-alice-order-0001')
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
        quantity: 1,
        hostname: 'app1.alice.in',
        expectedTotalPaise: 99900,
      });
    expect(createRes.status).toBe(201);
    const createdOrder = createRes.body.data.order;
    expect(createdOrder.status).toBe(OrderStatus.PENDING_PAYMENT);
    expect(createdOrder.totalPaise).toBe(99900);
    expect(createdOrder.items[0].hostname).toBe('app1.alice.in');
    expect(createdOrder.items[0].planSnapshot.name).toBe('RB Linux Developer');

    // Idempotent replay -> 200 same order ID, no duplicate row
    const replayRes = await custA.agent
      .post('/api/orders')
      .set('X-CSRF-Token', custA.csrf)
      .set('Idempotency-Key', 'idem-alice-order-0001')
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.idempotentReplay).toBe(true);
    expect(replayRes.body.data.order.id).toBe(createdOrder.id);

    // IDOR isolation: Bob cannot read or cancel Alice's order
    const bobGet = await custB.agent.get(`/api/orders/${createdOrder.id}`);
    expect(bobGet.status).toBe(403);
    const bobCancel = await custB.agent
      .post(`/api/orders/${createdOrder.id}/cancel`)
      .set('X-CSRF-Token', custB.csrf);
    expect(bobCancel.status).toBe(403);

    // Alice lists her orders
    const aliceList = await custA.agent.get('/api/orders');
    expect(aliceList.status).toBe(200);
    expect(aliceList.body.data.orders).toHaveLength(1);

    // Alice cancels her pending-payment order
    const cancelRes = await custA.agent
      .post(`/api/orders/${createdOrder.id}/cancel`)
      .set('X-CSRF-Token', custA.csrf);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.order.status).toBe(OrderStatus.CANCELLED);
    expect(cancelRes.body.data.order.cancelledAt).toBeTruthy();

    // Double cancellation rejected
    const cancelAgain = await custA.agent
      .post(`/api/orders/${createdOrder.id}/cancel`)
      .set('X-CSRF-Token', custA.csrf);
    expect(cancelAgain.status).toBe(409);
  });

  it('enforces owner MFA on admin plan management and preserves historical order snapshots when plans change', async () => {
    const { ubuntu, linuxPlan } = await seedCatalogForTest();
    const cust = await createAndLoginCustomer('snapshot@example.com', true);

    // Customer creates an order at original price 99900
    const orderRes = await cust.agent
      .post('/api/orders')
      .set('X-CSRF-Token', cust.csrf)
      .set('Idempotency-Key', 'idem-snapshot-test-0001')
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
      });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.data.order.id as string;

    // Customer cannot access admin plan routes
    const custAdminPlans = await cust.agent.get('/api/admin/plans');
    expect(custAdminPlans.status).toBe(401);

    const owner = await createAndLoginOwnerWithMfa();

    // Owner cannot place customer order via customer endpoint
    const ownerOrderRes = await owner.agent
      .post('/api/orders')
      .set('X-CSRF-Token', owner.csrf)
      .set('Idempotency-Key', 'idem-owner-blocked-0001')
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
      });
    expect([401, 403]).toContain(ownerOrderRes.status);

    // Owner lists all plans (including inactive draft)
    const adminList = await owner.agent.get('/api/admin/plans');
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.plans).toHaveLength(4);

    // Owner lists operating systems
    const adminOs = await owner.agent.get('/api/admin/operating-systems');
    expect(adminOs.status).toBe(200);
    expect(adminOs.body.data.operatingSystems).toHaveLength(2);

    // Owner creates a new plan
    const createPlan = await owner.agent
      .post('/api/admin/plans')
      .set('X-CSRF-Token', owner.csrf)
      .send({
        name: 'RB Custom Enterprise',
        slug: 'rb-custom-enterprise',
        description: 'High compute NVMe node',
        productType: 'LINUX',
        cpuCores: 12,
        ramMB: 32768,
        storageGB: 400,
        storageType: 'NVME',
        bandwidthLimitGB: 8000,
        networkSpeedMbps: 5000,
        ipv4Count: 2,
        features: ['Dedicated Cores'],
        isActive: true,
        isFeatured: true,
        availabilityStatus: 'AVAILABLE',
        displayOrder: 10,
        prices: [
          {
            billingCycle: 'MONTHLY',
            amountPaise: 599900,
            discountPaise: 0,
            currency: 'INR',
            isActive: true,
          },
        ],
        operatingSystemIds: [ubuntu.id],
      });
    expect(createPlan.status).toBe(201);
    const createdPlanId = createPlan.body.data.plan.id as string;

    // Owner updates linuxPlan price to 149900
    const patchPlan = await owner.agent
      .patch(`/api/admin/plans/${linuxPlan.id}`)
      .set('X-CSRF-Token', owner.csrf)
      .send({
        name: 'RB Linux Developer v2',
        prices: [
          {
            billingCycle: 'MONTHLY',
            amountPaise: 149900,
            discountPaise: 0,
            currency: 'INR',
            isActive: true,
          },
        ],
      });
    expect(patchPlan.status).toBe(200);
    expect(patchPlan.body.data.plan.name).toBe('RB Linux Developer v2');

    // Owner toggles newly created plan status
    const statusPatch = await owner.agent
      .patch(`/api/admin/plans/${createdPlanId}/status`)
      .set('X-CSRF-Token', owner.csrf)
      .send({ availabilityStatus: 'LIMITED', isFeatured: false });
    expect(statusPatch.status).toBe(200);
    expect(statusPatch.body.data.plan.availabilityStatus).toBe('LIMITED');

    // Previously placed order retains its exact original snapshot & 99900 INR price
    const oldOrderCheck = await cust.agent.get(`/api/orders/${orderId}`);
    expect(oldOrderCheck.status).toBe(200);
    expect(oldOrderCheck.body.data.order.totalPaise).toBe(99900);
    expect(oldOrderCheck.body.data.order.items[0].planSnapshot.name).toBe(
      'RB Linux Developer',
    );
  });

  it('rate-limits excessive order creation attempts cleanly', async () => {
    const { ubuntu, linuxPlan } = await seedCatalogForTest();
    const cust = await createAndLoginCustomer('ratelimit-orders@example.com', true);

    for (let i = 0; i < 20; i++) {
      const res = await cust.agent
        .post('/api/orders')
        .set('X-CSRF-Token', cust.csrf)
        .set('Idempotency-Key', `idem-rate-limit-${String(i).padStart(4, '0')}`)
        .send({
          planId: linuxPlan.id,
          operatingSystemId: ubuntu.id,
          billingCycle: 'MONTHLY',
        });
      expect(res.status).toBe(201);
    }

    const blocked = await cust.agent
      .post('/api/orders')
      .set('X-CSRF-Token', cust.csrf)
      .set('Idempotency-Key', 'idem-rate-limit-exceeded')
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
      });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
  });

  it('issues context-bound admin CSRF tokens via GET /api/admin/auth/csrf and isolates customer, owner, and MFA challenge contexts', async () => {
    const { ubuntu, linuxPlan } = await seedCatalogForTest();
    const cust = await createAndLoginCustomer('csrf-isolation-cust@example.com', true);
    const owner = await createAndLoginOwnerWithMfa();

    const samplePlanPayload = {
      name: 'RB Admin CSRF Plan',
      slug: 'rb-admin-csrf-plan',
      description: 'Created after refreshing admin CSRF token',
      productType: 'LINUX',
      cpuCores: 2,
      ramMB: 4096,
      storageGB: 50,
      storageType: 'NVME',
      bandwidthLimitGB: 2000,
      networkSpeedMbps: 1000,
      ipv4Count: 1,
      features: ['Root Access'],
      isActive: true,
      isFeatured: false,
      availabilityStatus: 'AVAILABLE',
      displayOrder: 20,
      prices: [
        {
          billingCycle: 'MONTHLY',
          amountPaise: 129900,
          discountPaise: 0,
          currency: 'INR',
          isActive: true,
        },
      ],
      operatingSystemIds: [ubuntu.id],
    };

    // 1. Unauthenticated requests cannot perform owner operations
    const unauthAdminGet = await request(app).get('/api/admin/plans');
    expect(unauthAdminGet.status).toBe(401);
    const unauthAdminPost = await request(app)
      .post('/api/admin/plans')
      .send(samplePlanPayload);
    expect([401, 403]).toContain(unauthAdminPost.status);

    // 2. Customer sessions cannot perform owner operations
    const custAdminGet = await cust.agent.get('/api/admin/plans');
    expect(custAdminGet.status).toBe(401);
    const custAdminPost = await cust.agent
      .post('/api/admin/plans')
      .set('X-CSRF-Token', cust.csrf)
      .send(samplePlanPayload);
    expect(custAdminPost.status).toBe(401);

    // 3. Authenticated owner refreshes admin CSRF token via GET /api/admin/auth/csrf
    const adminCsrfRes = await owner.agent.get('/api/admin/auth/csrf');
    expect(adminCsrfRes.status).toBe(200);
    expect(adminCsrfRes.headers['cache-control']).toContain('no-store');
    const refreshedAdminCsrf = adminCsrfRes.body.data.csrfToken as string;
    expect(refreshedAdminCsrf).toBeTypeOf('string');
    expect(refreshedAdminCsrf.length).toBeGreaterThan(20);

    // 4. Customer CSRF token (/api/auth/csrf) on owner agent is rejected by owner mutation endpoint
    const anonFromCustomerEndpoint = await owner.agent.get('/api/auth/csrf');
    expect(anonFromCustomerEndpoint.status).toBe(200);
    const nonAdminToken = anonFromCustomerEndpoint.body.data.csrfToken as string;
    const ownerWithNonAdminToken = await owner.agent
      .post('/api/admin/plans')
      .set('X-CSRF-Token', nonAdminToken)
      .send(samplePlanPayload);
    expect(ownerWithNonAdminToken.status).toBe(403);
    expect(ownerWithNonAdminToken.body.code).toBe('CSRF_INVALID');

    const ownerWithCustomerToken = await owner.agent
      .post('/api/admin/plans')
      .set('X-CSRF-Token', cust.csrf)
      .send(samplePlanPayload);
    expect(ownerWithCustomerToken.status).toBe(403);
    expect(ownerWithCustomerToken.body.code).toBe('CSRF_INVALID');

    // 5. Missing and invalid CSRF tokens are rejected on owner mutations
    const missingCsrfRes = await owner.agent
      .post('/api/admin/plans')
      .send(samplePlanPayload);
    expect(missingCsrfRes.status).toBe(403);
    expect(missingCsrfRes.body.code).toBe('CSRF_INVALID');

    const invalidCsrfRes = await owner.agent
      .post('/api/admin/plans')
      .set('X-CSRF-Token', 'tampered.invalidtoken')
      .send(samplePlanPayload);
    expect(invalidCsrfRes.status).toBe(403);
    expect(invalidCsrfRes.body.code).toBe('CSRF_INVALID');

    // 6. Owner successfully creates VPS plan using the admin CSRF token from GET /api/admin/auth/csrf
    const createSuccessRes = await owner.agent
      .post('/api/admin/plans')
      .set('X-CSRF-Token', refreshedAdminCsrf)
      .send(samplePlanPayload);
    expect(createSuccessRes.status).toBe(201);
    expect(createSuccessRes.body.data.plan.slug).toBe('rb-admin-csrf-plan');

    // 7. Owner CSRF token is rejected by customer-protected mutation endpoints
    const custWithAdminCsrf = await cust.agent.get('/api/admin/auth/csrf');
    expect(custWithAdminCsrf.status).toBe(200);
    const adminEndpointTokenOnCustAgent = custWithAdminCsrf.body.data.csrfToken as string;
    const crossScopeQuote = await cust.agent
      .post('/api/orders/quote')
      .set('X-CSRF-Token', adminEndpointTokenOnCustAgent)
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
      });
    expect(crossScopeQuote.status).toBe(403);
    expect(crossScopeQuote.body.code).toBe('CSRF_INVALID');

    const crossScopeWithOwnerToken = await cust.agent
      .post('/api/orders/quote')
      .set('X-CSRF-Token', refreshedAdminCsrf)
      .send({
        planId: linuxPlan.id,
        operatingSystemId: ubuntu.id,
        billingCycle: 'MONTHLY',
      });
    expect(crossScopeWithOwnerToken.status).toBe(403);
    expect(crossScopeWithOwnerToken.body.code).toBe('CSRF_INVALID');

    // 8. Owner login challenge session can refresh CSRF via /api/admin/auth/csrf,
    //    but MFA challenge session CANNOT authorize POST /api/admin/plans before MFA completion
    const mfaChallengeAgent = request.agent(app);
    const preLoginCsrfRes = await mfaChallengeAgent.get('/api/admin/auth/csrf');
    expect(preLoginCsrfRes.status).toBe(200);
    const step1 = await mfaChallengeAgent
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', preLoginCsrfRes.body.data.csrfToken as string)
      .send({
        email: 'owner@rajbull.in',
        password: 'OwnerSuperSecurePassphrase!2026',
      });
    expect(step1.status).toBe(200);
    expect(step1.body.data.mfaRequired).toBe(true);

    const challengeCsrfRes = await mfaChallengeAgent.get('/api/admin/auth/csrf');
    expect(challengeCsrfRes.status).toBe(200);
    const challengeAttemptOnPlans = await mfaChallengeAgent
      .post('/api/admin/plans')
      .set('X-CSRF-Token', challengeCsrfRes.body.data.csrfToken as string)
      .send({
        ...samplePlanPayload,
        slug: 'rb-mfa-bypass-attempt',
      });
    expect(challengeAttemptOnPlans.status).toBe(401);
  });
});
