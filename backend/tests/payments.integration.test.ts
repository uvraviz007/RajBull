import { createHmac } from 'node:crypto';
import 'dotenv/config';
import {
  BillingCycle,
  OrderStatus,
  OsFamily,
  PaymentStatus,
  PlanAvailabilityStatus,
  ProductType,
  StorageType,
  UserRole,
  UserStatus,
  WebhookProcessingStatus,
} from '@prisma/client';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  RazorpayGateway,
  RazorpayPaymentResponse,
} from '../src/services/razorpay.service.js';

// Enforce isolated test database and test Razorpay credentials BEFORE importing app/env
process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
if (!process.env.DATABASE_URL?.endsWith('/rajbull_vps_test')) {
  throw new Error(
    'Safety guard: integration tests must only run against rajbull_vps_test (set TEST_DATABASE_URL).',
  );
}
process.env.RAZORPAY_KEY_ID = 'rzp_test_mockkeyid001';
process.env.RAZORPAY_KEY_SECRET = 'mock_razorpay_test_key_secret_001';
process.env.RAZORPAY_WEBHOOK_SECRET = 'mock_razorpay_test_webhook_secret_001';
process.env.RAZORPAY_CURRENCY = 'INR';

const { createApp } = await import('../src/app.js');
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { clearRateLimitersForTest } = await import(
  '../src/middleware/rateLimit.middleware.js'
);
const { AppError } = await import('../src/utils/AppError.js');
const { setRazorpayGatewayForTest } = await import('../src/services/razorpay.service.js');
const { hashPassword } = await import('../src/utils/password.js');

const app = createApp();
const prisma = getPrismaClient();

function signCheckout(orderId: string, paymentId: string): string {
  return createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhook(rawBody: string, secret = process.env.RAZORPAY_WEBHOOK_SECRET!): string {
  return createHmac('sha256', secret).update(Buffer.from(rawBody, 'utf8')).digest('hex');
}

async function cleanTestDb(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "refunds", "payments", "payment_webhook_events", "invoices", "order_items", "orders", "plan_operating_systems", "plan_prices", "plans", "operating_systems", "mfa_challenges", "mfa_recovery_codes", "user_mfa", "password_reset_tokens", "email_verification_tokens", "sessions" RESTART IDENTITY CASCADE',
  );
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_immutable_trigger"; TRUNCATE TABLE "audit_logs", "users" RESTART IDENTITY CASCADE; ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_immutable_trigger";',
  );
  clearRateLimitersForTest();
}

async function getCustomerCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agent.get('/api/auth/csrf');
  expect(res.status).toBe(200);
  return res.body.data.csrfToken as string;
}

async function createVerifiedCustomer(email: string) {
  const password = 'CustomerSecurePass!2026';
  const user = await prisma.user.create({
    data: {
      fullName: 'Payment Test Customer',
      email,
      passwordHash: await hashPassword(password),
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });

  const agent = request.agent(app);
  let csrf = await getCustomerCsrf(agent);
  const loginRes = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ email, password });
  expect(loginRes.status).toBe(200);
  csrf = loginRes.body.data.csrfToken as string;

  return { user, agent, csrf };
}

async function createOwnerWithMfa() {
  const password = 'OwnerSuperSecurePassphrase!2026';
  const owner = await prisma.user.create({
    data: {
      fullName: 'RAJBULL Owner',
      email: 'owner-pay@rajbull.in',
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

async function seedPlanAndOrder(customerAgent: ReturnType<typeof request.agent>, csrf: string, idempSuffix = '01') {
  const ubuntu = await prisma.operatingSystem.create({
    data: {
      name: 'Ubuntu',
      slug: `ubuntu-24-${idempSuffix}`,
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
      name: 'RB Linux PayTest',
      slug: `rb-linux-paytest-${idempSuffix}`,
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
            amountPaise: 149700,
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

  const orderRes = await customerAgent
    .post('/api/orders')
    .set('X-CSRF-Token', csrf)
    .set('Idempotency-Key', `order-key-${idempSuffix}-${Date.now()}`)
    .send({
      planId: plan.id,
      operatingSystemId: ubuntu.id,
      billingCycle: 'MONTHLY',
      quantity: 1,
    });
  expect(orderRes.status).toBe(201);
  return {
    ubuntu,
    plan,
    order: orderRes.body.data.order as { id: string; orderNumber: string; totalPaise: number; status: OrderStatus },
  };
}

describe('Phase 6 Razorpay Payment Integration & Webhook Suite', () => {
  beforeAll(async () => {
    await cleanTestDb();
  });

  beforeEach(async () => {
    await cleanTestDb();
    process.env.RAZORPAY_KEY_ID = 'rzp_test_mockkeyid001';
    process.env.RAZORPAY_KEY_SECRET = 'mock_razorpay_test_key_secret_001';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'mock_razorpay_test_webhook_secret_001';
  });

  afterEach(() => {
    setRazorpayGatewayForTest(null);
  });

  afterAll(async () => {
    await cleanTestDb();
    await disconnectPrisma();
  });

  it('creates Razorpay order securely, enforces idempotency & concurrency, and blocks client amount tampering', async () => {
    let orderCounter = 1;
    const createOrderSpy = vi.fn(async (input) => {
      await new Promise((r) => setTimeout(r, 20));
      return {
        id: `order_mock_${String(orderCounter++).padStart(6, '0')}`,
        entity: 'order',
        amount: input.amount,
        currency: input.currency,
        receipt: input.receipt,
        status: 'created',
      };
    });

    const gatewayMock: RazorpayGateway = {
      createOrder: createOrderSpy,
      fetchPayment: vi.fn(),
      fetchOrderPayments: vi.fn(async () => []),
    };
    setRazorpayGatewayForTest(gatewayMock);

    const custA = await createVerifiedCustomer('pay-alice@example.com');
    const custB = await createVerifiedCustomer('pay-bob@example.com');
    const { order } = await seedPlanAndOrder(custA.agent, custA.csrf, 'create');
    const secondOrder = await seedPlanAndOrder(custA.agent, custA.csrf, 'create2');

    // Reject client amount tampering (.strict() rejects extra fields)
    const tamperRes = await custA.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', custA.csrf)
      .send({ orderId: order.id, amount: 100 });
    expect(tamperRes.status).toBe(400);

    // Reject IDOR from another customer
    const bobRes = await custB.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', custB.csrf)
      .send({ orderId: order.id });
    expect(bobRes.status).toBe(403);

    // Concurrent payment initiation calls Razorpay createOrder only ONCE
    const [conc1, conc2] = await Promise.all([
      custA.agent
        .post('/api/payments/create-order')
        .set('X-CSRF-Token', custA.csrf)
        .set('Idempotency-Key', 'pay-idem-conc-001')
        .send({ orderId: order.id }),
      custA.agent
        .post('/api/payments/create-order')
        .set('X-CSRF-Token', custA.csrf)
        .send({ orderId: order.id }),
    ]);

    expect([conc1.status, conc2.status].sort()).toEqual([200, 201]);
    expect(createOrderSpy).toHaveBeenCalledTimes(1);
    expect(conc1.body.data.razorpayOrderId).toBe('order_mock_000001');
    expect(conc2.body.data.razorpayOrderId).toBe('order_mock_000001');
    expect(conc1.body.data.amount).toBe(149700);
    expect(conc1.body.data.currency).toBe('INR');
    expect(conc1.body.data.keyId).toBe('rzp_test_mockkeyid001');
    expect(JSON.stringify(conc1.body)).not.toContain('mock_razorpay_test_key_secret_001');

    // Replay same idempotency key on same order returns reused=true (200)
    const replaySame = await custA.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', custA.csrf)
      .set('Idempotency-Key', 'pay-idem-conc-001')
      .send({ orderId: order.id });
    expect(replaySame.status).toBe(200);
    expect(replaySame.body.data.reused).toBe(true);
    expect(createOrderSpy).toHaveBeenCalledTimes(1);

    // Conflicting reuse of idempotency key on a DIFFERENT order returns 409
    const conflictKey = await custA.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', custA.csrf)
      .set('Idempotency-Key', 'pay-idem-conc-001')
      .send({ orderId: secondOrder.order.id });
    expect(conflictKey.status).toBe(409);
    expect(conflictKey.body.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
  });

  it('verifies checkout signature & gateway capture atomically, rejects mismatches/authorized-only, and prevents duplicate invoices', async () => {
    let mockPayment: RazorpayPaymentResponse;
    const gatewayMock: RazorpayGateway = {
      createOrder: vi.fn(async (input) => ({
        id: 'order_verify_001',
        entity: 'order',
        amount: input.amount,
        currency: input.currency,
        receipt: input.receipt,
        status: 'created',
      })),
      fetchPayment: vi.fn(async () => mockPayment),
      fetchOrderPayments: vi.fn(async () => []),
    };
    setRazorpayGatewayForTest(gatewayMock);

    const cust = await createVerifiedCustomer('verify-cust@example.com');
    const otherCust = await createVerifiedCustomer('verify-other@example.com');
    const { order } = await seedPlanAndOrder(cust.agent, cust.csrf, 'ver1');

    const initRes = await cust.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', cust.csrf)
      .send({ orderId: order.id });
    expect(initRes.status).toBe(201);
    const rzpOrderId = initRes.body.data.razorpayOrderId as string;

    // 1. Reject invalid signature
    const badSig = await cust.agent
      .post('/api/payments/verify')
      .set('X-CSRF-Token', cust.csrf)
      .send({
        orderId: order.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_test000001',
        razorpaySignature: 'a'.repeat(64),
      });
    expect(badSig.status).toBe(400);
    expect(badSig.body.code).toBe('INVALID_PAYMENT_SIGNATURE');

    // 2. Reject gateway amount mismatch
    mockPayment = {
      id: 'pay_test000001',
      entity: 'payment',
      order_id: rzpOrderId,
      amount: 100, // tampered / wrong paise
      currency: 'INR',
      status: 'captured',
      captured: true,
    };
    const badAmount = await cust.agent
      .post('/api/payments/verify')
      .set('X-CSRF-Token', cust.csrf)
      .send({
        orderId: order.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_test000001',
        razorpaySignature: signCheckout(rzpOrderId, 'pay_test000001'),
      });
    expect(badAmount.status).toBe(400);
    expect(badAmount.body.code).toBe('PAYMENT_AMOUNT_MISMATCH');

    // 3. Reject gateway currency mismatch
    mockPayment = {
      ...mockPayment,
      amount: order.totalPaise,
      currency: 'USD',
    };
    const badCurrency = await cust.agent
      .post('/api/payments/verify')
      .set('X-CSRF-Token', cust.csrf)
      .send({
        orderId: order.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_test000001',
        razorpaySignature: signCheckout(rzpOrderId, 'pay_test000001'),
      });
    expect(badCurrency.status).toBe(400);
    expect(badCurrency.body.code).toBe('PAYMENT_CURRENCY_MISMATCH');

    // 4. Reject gateway order mismatch
    mockPayment = {
      ...mockPayment,
      currency: 'INR',
      order_id: 'order_different_999',
    };
    const badGatewayOrder = await cust.agent
      .post('/api/payments/verify')
      .set('X-CSRF-Token', cust.csrf)
      .send({
        orderId: order.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_test000001',
        razorpaySignature: signCheckout(rzpOrderId, 'pay_test000001'),
      });
    expect(badGatewayOrder.status).toBe(400);
    expect(badGatewayOrder.body.code).toBe('PAYMENT_ORDER_MISMATCH');

    // 5. Authorized but uncaptured does NOT mark order paid or issue invoice
    mockPayment = {
      id: 'pay_test000001',
      entity: 'payment',
      order_id: rzpOrderId,
      amount: order.totalPaise,
      currency: 'INR',
      status: 'authorized',
      captured: false,
      method: 'card',
    };
    const authOnly = await cust.agent
      .post('/api/payments/verify')
      .set('X-CSRF-Token', cust.csrf)
      .send({
        orderId: order.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_test000001',
        razorpaySignature: signCheckout(rzpOrderId, 'pay_test000001'),
      });
    expect(authOnly.status).toBe(200);
    expect(authOnly.body.data.verified).toBe(false);
    expect(authOnly.body.data.payment.status).toBe(PaymentStatus.AUTHORIZED);
    const dbOrderStillPending = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(dbOrderStillPending.status).toBe(OrderStatus.PENDING_PAYMENT);
    expect(await prisma.invoice.count({ where: { orderId: order.id } })).toBe(0);

    // 6. Valid captured payment transitions Order -> AWAITING_PROVISIONING & creates 1 PAID invoice
    mockPayment = {
      ...mockPayment,
      status: 'captured',
      captured: true,
      method: 'upi',
    };
    const captured = await cust.agent
      .post('/api/payments/verify')
      .set('X-CSRF-Token', cust.csrf)
      .send({
        orderId: order.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_test000001',
        razorpaySignature: signCheckout(rzpOrderId, 'pay_test000001'),
      });
    expect(captured.status).toBe(200);
    expect(captured.body.data.verified).toBe(true);
    expect(captured.body.data.payment.status).toBe(PaymentStatus.CAPTURED);
    const dbOrderPaid = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(dbOrderPaid.status).toBe(OrderStatus.AWAITING_PROVISIONING);
    expect(await prisma.invoice.count({ where: { orderId: order.id } })).toBe(1);
    expect(await prisma.subscription.count()).toBe(0); // Never auto-provisions

    // 7. Duplicate verification is idempotent (no duplicate invoices)
    const replayVerify = await cust.agent
      .post('/api/payments/verify')
      .set('X-CSRF-Token', cust.csrf)
      .send({
        orderId: order.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_test000001',
        razorpaySignature: signCheckout(rzpOrderId, 'pay_test000001'),
      });
    expect(replayVerify.status).toBe(200);
    expect(await prisma.invoice.count({ where: { orderId: order.id } })).toBe(1);

    // 8. Reject already-paid order new payment initiation
    const payAgain = await cust.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', cust.csrf)
      .send({ orderId: order.id });
    expect(payAgain.status).toBe(409);
    expect(payAgain.body.code).toBe('ORDER_ALREADY_PAID');

    // 9. Prevent reusing pay_test000001 on another customer's order
    const order2 = await seedPlanAndOrder(otherCust.agent, otherCust.csrf, 'ver2');
    const mock2: RazorpayGateway = {
      createOrder: vi.fn(async (input) => ({
        id: 'order_verify_002',
        entity: 'order',
        amount: input.amount,
        currency: input.currency,
        receipt: input.receipt,
        status: 'created',
      })),
      fetchPayment: vi.fn(async () => mockPayment),
      fetchOrderPayments: vi.fn(async () => []),
    };
    setRazorpayGatewayForTest(mock2);
    const init2 = await otherCust.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', otherCust.csrf)
      .send({ orderId: order2.order.id });
    const reuseRes = await otherCust.agent
      .post('/api/payments/verify')
      .set('X-CSRF-Token', otherCust.csrf)
      .send({
        orderId: order2.order.id,
        razorpayOrderId: init2.body.data.razorpayOrderId,
        razorpayPaymentId: 'pay_test000001',
        razorpaySignature: signCheckout(
          init2.body.data.razorpayOrderId as string,
          'pay_test000001',
        ),
      });
    expect(reuseRes.status).toBe(409);
    expect(reuseRes.body.code).toBe('PAYMENT_ID_ALREADY_USED');
  });

  it('handles signed webhooks, deduplication, out-of-order events, failures/retries, and cancelled-order reconciliation', async () => {
    let createdCount = 1;
    const gatewayMock: RazorpayGateway = {
      createOrder: vi.fn(async (input) => ({
        id: `order_wh_${createdCount++}`,
        entity: 'order',
        amount: input.amount,
        currency: input.currency,
        receipt: input.receipt,
        status: 'created',
      })),
      fetchPayment: vi.fn(),
      fetchOrderPayments: vi.fn(async () => []),
    };
    setRazorpayGatewayForTest(gatewayMock);

    const cust = await createVerifiedCustomer('webhook-cust@example.com');
    const { order } = await seedPlanAndOrder(cust.agent, cust.csrf, 'wh1');

    const init1 = await cust.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', cust.csrf)
      .send({ orderId: order.id });
    const rzpOrder1 = init1.body.data.razorpayOrderId as string;

    // 1. Invalid webhook signature rejected cleanly
    const failedEventBody = JSON.stringify({
      entity: 'event',
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_fail_1',
            order_id: rzpOrder1,
            amount: order.totalPaise,
            currency: 'INR',
            status: 'failed',
            captured: false,
            method: 'card',
            error_code: 'BAD_REQUEST_ERROR',
            error_description: 'Insufficient funds',
          },
        },
      },
    });
    const invalidWh = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'f'.repeat(64))
      .set('X-Razorpay-Event-Id', 'evt_bad_001')
      .send(failedEventBody);
    expect(invalidWh.status).toBe(400);
    expect(invalidWh.body.code).toBe('INVALID_WEBHOOK_SIGNATURE');

    // 2. Valid payment.failed webhook keeps Order PENDING_PAYMENT and marks Payment FAILED
    const validFailWh = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(failedEventBody))
      .set('X-Razorpay-Event-Id', 'evt_fail_001')
      .send(failedEventBody);
    expect(validFailWh.status).toBe(200);
    expect(validFailWh.body.data.status).toBe('processed');

    const orderAfterFail = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(orderAfterFail.status).toBe(OrderStatus.PENDING_PAYMENT);

    // 3. Retry payment creates a NEW Razorpay order & preserves failed history
    const initRetry = await cust.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', cust.csrf)
      .send({ orderId: order.id });
    expect(initRetry.status).toBe(201);
    const rzpOrder2 = initRetry.body.data.razorpayOrderId as string;
    expect(rzpOrder2).not.toBe(rzpOrder1);

    // 4. Valid order.paid webhook arrives BEFORE customer verify -> transitions order cleanly
    const paidBody = JSON.stringify({
      entity: 'event',
      event: 'order.paid',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_cap_2',
            order_id: rzpOrder2,
            amount: order.totalPaise,
            currency: 'INR',
            status: 'captured',
            captured: true,
            method: 'upi',
          },
        },
        order: {
          entity: {
            id: rzpOrder2,
            amount: order.totalPaise,
            currency: 'INR',
            status: 'paid',
          },
        },
      },
    });
    const paidWh = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(paidBody))
      .set('X-Razorpay-Event-Id', 'evt_paid_002')
      .send(paidBody);
    expect(paidWh.status).toBe(200);
    expect(paidWh.body.data.status).toBe('processed');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      OrderStatus.AWAITING_PROVISIONING,
    );
    expect(await prisma.invoice.count({ where: { orderId: order.id } })).toBe(1);

    // 5. Duplicate webhook delivery (same event ID) -> status=duplicate, no duplicate invoice
    const dupWh = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(paidBody))
      .set('X-Razorpay-Event-Id', 'evt_paid_002')
      .send(paidBody);
    expect(dupWh.status).toBe(200);
    expect(dupWh.body.data.status).toBe('duplicate');
    expect(await prisma.invoice.count({ where: { orderId: order.id } })).toBe(1);

    // 6. Stale payment.failed event arriving AFTER capture does NOT downgrade captured payment
    const staleFailBody = JSON.stringify({
      entity: 'event',
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_cap_2',
            order_id: rzpOrder2,
            amount: order.totalPaise,
            currency: 'INR',
            status: 'failed',
            captured: false,
            error_code: 'STALE_ERR',
            error_description: 'Delayed failure notification',
          },
        },
      },
    });
    const staleFailWh = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(staleFailBody))
      .set('X-Razorpay-Event-Id', 'evt_stale_fail_002')
      .send(staleFailBody);
    expect(staleFailWh.status).toBe(200);
    expect((await prisma.payment.findUniqueOrThrow({ where: { providerOrderId: rzpOrder2 } })).status).toBe(
      PaymentStatus.CAPTURED,
    );
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      OrderStatus.AWAITING_PROVISIONING,
    );

    // 7. Captured payment arriving after Order cancellation -> keeps Order CANCELLED, records CAPTURED + needsReconciliation=true
    const orderCancelTarget = await seedPlanAndOrder(cust.agent, cust.csrf, 'whcancel');
    const initCancel = await cust.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', cust.csrf)
      .send({ orderId: orderCancelTarget.order.id });
    const rzpCancelOrderId = initCancel.body.data.razorpayOrderId as string;

    const cancelOrderRes = await cust.agent
      .post(`/api/orders/${orderCancelTarget.order.id}/cancel`)
      .set('X-CSRF-Token', cust.csrf);
    expect(cancelOrderRes.status).toBe(200);

    // Initiating a new payment on cancelled order is blocked (409)
    const payCancelled = await cust.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', cust.csrf)
      .send({ orderId: orderCancelTarget.order.id });
    expect(payCancelled.status).toBe(409);
    expect(payCancelled.body.code).toBe('ORDER_CANCELLED');

    const lateCapBody = JSON.stringify({
      entity: 'event',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_late_cancel',
            order_id: rzpCancelOrderId,
            amount: orderCancelTarget.order.totalPaise,
            currency: 'INR',
            status: 'captured',
            captured: true,
            method: 'netbanking',
          },
        },
      },
    });
    const lateCapWh = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(lateCapBody))
      .set('X-Razorpay-Event-Id', 'evt_late_cancel_003')
      .send(lateCapBody);
    expect(lateCapWh.status).toBe(200);

    const cancelledOrderAfter = await prisma.order.findUniqueOrThrow({
      where: { id: orderCancelTarget.order.id },
    });
    expect(cancelledOrderAfter.status).toBe(OrderStatus.CANCELLED);
    expect(await prisma.invoice.count({ where: { orderId: orderCancelTarget.order.id } })).toBe(0);
    const flaggedPayment = await prisma.payment.findUniqueOrThrow({
      where: { providerOrderId: rzpCancelOrderId },
    });
    expect(flaggedPayment.status).toBe(PaymentStatus.CAPTURED);
    expect(flaggedPayment.needsReconciliation).toBe(true);

    const whEvent = await prisma.paymentWebhookEvent.findUniqueOrThrow({
      where: {
        provider_providerEventId: {
          provider: 'RAZORPAY',
          providerEventId: 'evt_late_cancel_003',
        },
      },
    });
    expect(whEvent.processingStatus).toBe(WebhookProcessingStatus.PROCESSED);
  });

  it('enforces customer isolation, owner MFA authorization, CSRF isolation, gateway timeouts, and accurate DB summaries', async () => {
    const gatewayMock: RazorpayGateway = {
      createOrder: vi.fn(async (input) => ({
        id: `order_admin_${Date.now()}`,
        entity: 'order',
        amount: input.amount,
        currency: input.currency,
        receipt: input.receipt,
        status: 'created',
      })),
      fetchPayment: vi.fn(async () => ({
        id: 'pay_admin_001',
        entity: 'payment',
        order_id: 'ignored',
        amount: 149700,
        currency: 'INR',
        status: 'captured',
        captured: true,
        method: 'upi',
      })),
      fetchOrderPayments: vi.fn(async () => []),
    };
    setRazorpayGatewayForTest(gatewayMock);

    const custA = await createVerifiedCustomer('iso-alice@example.com');
    const custB = await createVerifiedCustomer('iso-bob@example.com');
    const owner = await createOwnerWithMfa();
    const { order } = await seedPlanAndOrder(custA.agent, custA.csrf, 'iso');

    // CSRF isolation on customer payment endpoint
    const missingCsrf = await custA.agent
      .post('/api/payments/create-order')
      .send({ orderId: order.id });
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.code).toBe('CSRF_INVALID');

    const ownerCsrfOnCustomer = await custA.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', owner.csrf)
      .send({ orderId: order.id });
    expect(ownerCsrfOnCustomer.status).toBe(403);
    expect(ownerCsrfOnCustomer.body.code).toBe('CSRF_INVALID');

    // Customer creates & captures payment
    const initRes = await custA.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', custA.csrf)
      .send({ orderId: order.id });
    expect(initRes.status).toBe(201);
    const paymentId = initRes.body.data.paymentId as string;
    const rzpOrderId = initRes.body.data.razorpayOrderId as string;

    setRazorpayGatewayForTest({
      ...gatewayMock,
      fetchPayment: vi.fn(async () => ({
        id: 'pay_admin_001',
        entity: 'payment',
        order_id: rzpOrderId,
        amount: order.totalPaise,
        currency: 'INR',
        status: 'captured',
        captured: true,
        method: 'upi',
      })),
    });

    const verRes = await custA.agent
      .post('/api/payments/verify')
      .set('X-CSRF-Token', custA.csrf)
      .send({
        orderId: order.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_admin_001',
        razorpaySignature: signCheckout(rzpOrderId, 'pay_admin_001'),
      });
    expect(verRes.status).toBe(200);

    // Customer A can read own payments and order payments
    const listA = await custA.agent.get('/api/payments');
    expect(listA.status).toBe(200);
    expect(listA.body.data.payments).toHaveLength(1);
    expect((await custA.agent.get(`/api/payments/${paymentId}`)).status).toBe(200);
    expect((await custA.agent.get(`/api/orders/${order.id}/payments`)).status).toBe(200);

    // Customer B cannot read Customer A's payment or order payments
    expect((await custB.agent.get(`/api/payments/${paymentId}`)).status).toBe(403);
    expect((await custB.agent.get(`/api/orders/${order.id}/payments`)).status).toBe(403);

    // Customer & unauthenticated blocked from Owner payment APIs
    expect((await request(app).get('/api/admin/payments')).status).toBe(401);
    expect((await custA.agent.get('/api/admin/payments')).status).toBe(401);
    expect((await custA.agent.get('/api/admin/payments/summary')).status).toBe(401);

    // Owner MFA-authenticated reads payments & accurate DB summary
    const adminList = await owner.agent.get('/api/admin/payments?status=CAPTURED&search=pay_admin_001');
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.payments).toHaveLength(1);

    const adminDetail = await owner.agent.get(`/api/admin/payments/${paymentId}`);
    expect(adminDetail.status).toBe(200);
    expect(adminDetail.body.data.payment.invoice.status).toBe('PAID');

    const summary = await owner.agent.get('/api/admin/payments/summary');
    expect(summary.status).toBe(200);
    expect(summary.body.data.summary.totalCapturedPayments).toBe(1);
    expect(summary.body.data.summary.totalCapturedAmountPaise).toBe(149700);
    expect(summary.body.data.summary.refundedAmountPaise).toBe(0);

    // Gateway timeout does not create phantom DB payment row
    const order2 = await seedPlanAndOrder(custB.agent, custB.csrf, 'timeout');
    setRazorpayGatewayForTest({
      createOrder: vi.fn(async () => {
        throw new AppError('Payment gateway request timed out', 504, 'PAYMENT_GATEWAY_TIMEOUT');
      }),
      fetchPayment: vi.fn(),
      fetchOrderPayments: vi.fn(async () => []),
    });
    const timeoutRes = await custB.agent
      .post('/api/payments/create-order')
      .set('X-CSRF-Token', custB.csrf)
      .send({ orderId: order2.order.id });
    expect(timeoutRes.status).toBe(504);
    expect(timeoutRes.body.code).toBe('PAYMENT_GATEWAY_TIMEOUT');
    expect(await prisma.payment.count({ where: { orderId: order2.order.id } })).toBe(0);
  });
});
