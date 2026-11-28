import assert from 'node:assert/strict';
import 'dotenv/config';
import {
  BillingCycle,
  ConnectionProtocol,
  OrderStatus,
  OsFamily,
  PaymentProvider,
  PrismaClient,
  ProductType,
  StorageType,
  SubscriptionStatus,
  UserRole,
} from '@prisma/client';
import { createDatabaseAdapter } from '../src/config/database.js';

function getErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code: unknown }).code);
  }
  return undefined;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

async function expectRejection(
  label: string,
  fn: () => Promise<unknown>,
  expectedCodeOrText: string,
): Promise<void> {
  let failed = false;
  try {
    await fn();
  } catch (error: unknown) {
    failed = true;
    const code = getErrorCode(error);
    const msg = getErrorMessage(error);
    assert.ok(
      code === expectedCodeOrText || msg.includes(expectedCodeOrText),
      `${label}: expected "${expectedCodeOrText}" but got code=${code ?? 'none'} msg=${msg}`,
    );
  }
  assert.ok(failed, `${label}: expected query to be rejected but it succeeded`);
  console.log(`PASS: ${label}`);
}

async function runTests(): Promise<void> {
  const testDbUrl = process.env.TEST_DATABASE_URL;
  assert.ok(testDbUrl, 'TEST_DATABASE_URL must be set');
  assert.ok(
    testDbUrl.endsWith('/rajbull_vps_test'),
    'Safety guard: TEST_DATABASE_URL must target rajbull_vps_test',
  );

  const { pool, adapter } = createDatabaseAdapter(testDbUrl);
  const prisma = new PrismaClient({ adapter });

  try {
    // Clean test tables safely via TRUNCATE (respecting audit_logs trigger by disabling only on test DB session? No: audit_logs has trigger, so test unique action ids!)
    await pool.query(
      'TRUNCATE TABLE "server_metrics", "server_credentials", "servers", "providers", "subscriptions", "refunds", "payments", "payment_webhook_events", "invoices", "order_items", "orders", "plan_operating_systems", "plan_prices", "operating_systems", "plans", "sessions", "password_reset_tokens", "email_verification_tokens" RESTART IDENTITY CASCADE',
    );
    await pool.query(
      'ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_immutable_trigger"; TRUNCATE TABLE "audit_logs", "users" RESTART IDENTITY CASCADE; ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_immutable_trigger";',
    );

    const userA = await prisma.user.create({
      data: {
        fullName: 'Customer Alpha',
        email: 'alpha@example.test',
        passwordHash: 'argon2id_placeholder_hash_not_real',
        role: UserRole.CUSTOMER,
      },
    });
    const userB = await prisma.user.create({
      data: {
        fullName: 'Customer Beta',
        email: 'beta@example.test',
        passwordHash: 'argon2id_placeholder_hash_not_real',
        role: UserRole.CUSTOMER,
      },
    });
    const owner = await prisma.user.create({
      data: {
        fullName: 'Platform Owner',
        email: 'owner@example.test',
        passwordHash: 'argon2id_placeholder_hash_not_real',
        role: UserRole.OWNER,
      },
    });

    // 1. Unique constraints + single active owner + lowercase email check
    await expectRejection(
      'Duplicate User email rejected',
      () =>
        prisma.user.create({
          data: {
            fullName: 'Dup',
            email: 'alpha@example.test',
            passwordHash: 'hash',
          },
        }),
      'P2002',
    );

    await expectRejection(
      'Uppercase User email rejected by CHECK constraint',
      () =>
        prisma.user.create({
          data: {
            fullName: 'Upper',
            email: 'UPPER@example.test',
            passwordHash: 'hash',
          },
        }),
      'users_email_lowercase_check',
    );

    await expectRejection(
      'Second active OWNER rejected by partial unique index',
      () =>
        prisma.user.create({
          data: {
            fullName: 'Second Owner',
            email: 'owner2@example.test',
            passwordHash: 'hash',
            role: UserRole.OWNER,
          },
        }),
      'P2002',
    );

    const os = await prisma.operatingSystem.create({
      data: {
        name: 'Ubuntu',
        slug: 'ubuntu-24-test',
        version: '24.04 LTS',
        family: OsFamily.LINUX,
      },
    });

    const plan = await prisma.plan.create({
      data: {
        name: 'Test Linux Plan',
        slug: 'test-linux-plan',
        productType: ProductType.LINUX,
        cpuCores: 2,
        ramMB: 4096,
        storageGB: 60,
        storageType: StorageType.NVME,
        bandwidthLimitGB: 2000,
        networkSpeedMbps: 1000,
      },
    });

    await prisma.planPrice.create({
      data: {
        planId: plan.id,
        billingCycle: BillingCycle.MONTHLY,
        amountPaise: 99900,
        currency: 'INR',
      },
    });

    await prisma.planOperatingSystem.create({
      data: {
        planId: plan.id,
        operatingSystemId: os.id,
      },
    });

    // 2. Duplicate PlanPrice and PlanOperatingSystem constraints
    await expectRejection(
      'Duplicate PlanPrice (planId, billingCycle, currency) rejected',
      () =>
        prisma.planPrice.create({
          data: {
            planId: plan.id,
            billingCycle: BillingCycle.MONTHLY,
            amountPaise: 89900,
            currency: 'INR',
          },
        }),
      'P2002',
    );

    await expectRejection(
      'Duplicate PlanOperatingSystem rejected',
      () =>
        prisma.planOperatingSystem.create({
          data: {
            planId: plan.id,
            operatingSystemId: os.id,
          },
        }),
      'P2002',
    );

    // 3. Invalid resource & price CHECK constraints
    await expectRejection(
      'Zero cpuCores rejected by CHECK constraint',
      () =>
        prisma.plan.create({
          data: {
            name: 'Invalid Plan',
            slug: 'invalid-plan',
            productType: ProductType.LINUX,
            cpuCores: 0,
            ramMB: 1024,
            storageGB: 20,
            storageType: StorageType.SSD,
            bandwidthLimitGB: 500,
            networkSpeedMbps: 100,
          },
        }),
      'plans_positive_resources_check',
    );

    await expectRejection(
      'Negative PlanPrice amountPaise rejected by CHECK constraint',
      () =>
        prisma.planPrice.create({
          data: {
            planId: plan.id,
            billingCycle: BillingCycle.QUARTERLY,
            amountPaise: -100,
            currency: 'INR',
          },
        }),
      'plan_prices_non_negative_amount_check',
    );

    // 4. Order, OrderItem, Payment duplicate prevention, and Restrict FK deletion
    const order = await prisma.order.create({
      data: {
        orderNumber: 'RB-TEST-0001',
        userId: userA.id,
        status: OrderStatus.PENDING_PAYMENT,
        subtotalPaise: 99900,
        totalPaise: 99900,
        currency: 'INR',
      },
    });

    const orderItem = await prisma.orderItem.create({
      data: {
        orderId: order.id,
        planId: plan.id,
        operatingSystemId: os.id,
        billingCycle: BillingCycle.MONTHLY,
        quantity: 1,
        unitPricePaise: 99900,
        totalPricePaise: 99900,
        planSnapshot: { name: plan.name, cpuCores: plan.cpuCores, ramMB: plan.ramMB },
        operatingSystemSnapshot: { name: os.name, version: os.version },
      },
    });

    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: PaymentProvider.RAZORPAY,
        providerOrderId: 'order_rzp_test_001',
        providerPaymentId: 'pay_rzp_test_001',
        amountPaise: 99900,
        currency: 'INR',
      },
    });

    await expectRejection(
      'Duplicate providerPaymentId rejected',
      () =>
        prisma.payment.create({
          data: {
            orderId: order.id,
            provider: PaymentProvider.RAZORPAY,
            providerOrderId: 'order_rzp_test_002',
            providerPaymentId: 'pay_rzp_test_001',
            amountPaise: 99900,
            currency: 'INR',
          },
        }),
      'P2002',
    );

    await prisma.paymentWebhookEvent.create({
      data: {
        provider: PaymentProvider.RAZORPAY,
        providerEventId: 'evt_test_001',
        eventType: 'payment.captured',
      },
    });

    await expectRejection(
      'Duplicate PaymentWebhookEvent rejected',
      () =>
        prisma.paymentWebhookEvent.create({
          data: {
            provider: PaymentProvider.RAZORPAY,
            providerEventId: 'evt_test_001',
            eventType: 'payment.captured',
          },
        }),
      'P2002',
    );

    await expectRejection(
      'Deleting User with existing Order blocked by onDelete: Restrict',
      () => prisma.user.delete({ where: { id: userA.id } }),
      'P2003',
    );

    await expectRejection(
      'Deleting Plan referenced by OrderItem blocked by onDelete: Restrict',
      () => prisma.plan.delete({ where: { id: plan.id } }),
      'P2003',
    );

    // 5. Subscription & Server composite ownership consistency + port/IP/metric checks
    const subscription = await prisma.subscription.create({
      data: {
        userId: userA.id,
        orderItemId: orderItem.id,
        unitIndex: 1,
        planId: plan.id,
        billingCycle: BillingCycle.MONTHLY,
        renewalPricePaise: 99900,
        currency: 'INR',
        status: SubscriptionStatus.ACTIVE,
      },
    });

    await expectRejection(
      'Server with mismatched userId vs Subscription.userId rejected by composite FK',
      () =>
        prisma.server.create({
          data: {
            userId: userB.id,
            subscriptionId: subscription.id,
            operatingSystemId: os.id,
            hostname: 'vps-mismatch.local',
            connectionPort: 22,
            connectionProtocol: ConnectionProtocol.SSH,
            cpuCores: 2,
            ramMB: 4096,
            storageGB: 60,
          },
        }),
      'P2003',
    );

    await expectRejection(
      'Invalid connectionPort (>65535) rejected by CHECK constraint',
      () =>
        prisma.server.create({
          data: {
            userId: userA.id,
            subscriptionId: subscription.id,
            operatingSystemId: os.id,
            hostname: 'vps-badport.local',
            connectionPort: 70000,
            connectionProtocol: ConnectionProtocol.SSH,
            cpuCores: 2,
            ramMB: 4096,
            storageGB: 60,
          },
        }),
      'servers_valid_specs_and_network_check',
    );

    const server = await prisma.server.create({
      data: {
        userId: userA.id,
        subscriptionId: subscription.id,
        operatingSystemId: os.id,
        hostname: 'vps-alpha.local',
        ipv4Address: '203.0.113.10',
        connectionPort: 22,
        connectionProtocol: ConnectionProtocol.SSH,
        cpuCores: 2,
        ramMB: 4096,
        storageGB: 60,
      },
    });

    await expectRejection(
      'ServerMetric cpuUsagePercent > 100 rejected by CHECK constraint',
      () =>
        prisma.serverMetric.create({
          data: {
            serverId: server.id,
            cpuUsagePercent: 125.5,
            ramUsedMB: 1024,
            diskUsedBytes: BigInt(1024 * 1024),
            networkReceivedBytes: BigInt(1000),
            networkTransmittedBytes: BigInt(2000),
          },
        }),
      'server_metrics_valid_ranges_check',
    );

    // 6. AuditLog append-only trigger check
    const audit = await prisma.auditLog.create({
      data: {
        actorUserId: owner.id,
        action: 'TEST_AUDIT_ENTRY',
        resourceType: 'Server',
        resourceId: server.id,
      },
    });

    await expectRejection(
      'AuditLog UPDATE blocked by append-only trigger',
      () =>
        prisma.auditLog.update({
          where: { id: audit.id },
          data: { action: 'TAMPERED' },
        }),
      'audit_logs is append-only',
    );

    await expectRejection(
      'AuditLog DELETE blocked by append-only trigger',
      () => prisma.auditLog.delete({ where: { id: audit.id } }),
      'audit_logs is append-only',
    );

    console.log('ALL_DB_CONSTRAINT_TESTS_PASSED');
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

runTests().catch((error: unknown) => {
  console.error('Constraint verification failed:', error);
  process.exit(1);
});
