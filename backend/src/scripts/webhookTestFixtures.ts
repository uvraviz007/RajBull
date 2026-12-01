import 'dotenv/config';
import {
  BillingCycle,
  OrderStatus,
  OsFamily,
  PaymentProvider,
  PaymentStatus,
  PlanAvailabilityStatus,
  ProductType,
  StorageType,
  UserRole,
  UserStatus,
} from '@prisma/client';

const FIXTURE_CUSTOMER_EMAIL = 'webhook-fixture@rajbull.test';
const FIXTURE_PLAN_SLUG = 'webhook-fixture-linux-plan';
const FIXTURE_OS_SLUG = 'webhook-fixture-ubuntu-24';

export const WEBHOOK_FIXTURE_CONSTANTS = {
  amountPaise: 99900,
  captureOrderNumber: 'RB-WH-CAP-0001',
  captureRazorpayOrderId: 'order_wh_cap_fixture_001',
  capturePaymentId: 'pay_wh_cap_fixture_001',
  captureEventId: 'evt_wh_cap_fixture_001',
  failOrderNumber: 'RB-WH-FAIL-0001',
  failRazorpayOrderId: 'order_wh_fail_fixture_001',
  failPaymentId: 'pay_wh_fail_fixture_001',
  failEventId: 'evt_wh_fail_fixture_001',
} as const;

function enforceTestDatabaseEnv(): void {
  const testUrl = process.env.TEST_DATABASE_URL?.trim();
  if (!testUrl) {
    throw new Error('TEST_DATABASE_URL must be configured in backend/.env.');
  }
  const parsed = new URL(testUrl);
  if (parsed.pathname !== '/rajbull_vps_test') {
    throw new Error(
      `Safety guard: fixture command can only target /rajbull_vps_test (got "${parsed.pathname}").`,
    );
  }
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = testUrl;
}

async function main(): Promise<void> {
  const action = process.argv[2];
  if (action !== 'seed' && action !== 'cleanup') {
    console.error('Usage: tsx src/scripts/webhookTestFixtures.ts <seed|cleanup>');
    process.exitCode = 1;
    return;
  }

  enforceTestDatabaseEnv();

  const { disconnectPrisma, getPrismaClient } = await import('../lib/prisma.js');
  const { hashPassword } = await import('../utils/password.js');
  const prisma = getPrismaClient();

  try {
    const dbRows = await prisma.$queryRaw<Array<{ db: string }>>`
      SELECT current_database() AS db
    `;
    if (dbRows[0]?.db !== 'rajbull_vps_test') {
      throw new Error(`Safety guard blocked database "${dbRows[0]?.db}".`);
    }

    const cleanupFixtures = async () => {
      const fixtureUser = await prisma.user.findUnique({
        where: { email: FIXTURE_CUSTOMER_EMAIL },
        select: { id: true },
      });

      const fixtureOrders = await prisma.order.findMany({
        where: {
          OR: [
            ...(fixtureUser ? [{ userId: fixtureUser.id }] : []),
            {
              orderNumber: {
                in: [
                  WEBHOOK_FIXTURE_CONSTANTS.captureOrderNumber,
                  WEBHOOK_FIXTURE_CONSTANTS.failOrderNumber,
                ],
              },
            },
          ],
        },
        select: { id: true },
      });
      const orderIds = fixtureOrders.map((o) => o.id);

      const deletedEvents = await prisma.paymentWebhookEvent.deleteMany({
        where: {
          OR: [
            {
              providerOrderId: {
                in: [
                  WEBHOOK_FIXTURE_CONSTANTS.captureRazorpayOrderId,
                  WEBHOOK_FIXTURE_CONSTANTS.failRazorpayOrderId,
                ],
              },
            },
            { providerEventId: { startsWith: 'evt_wh_' } },
            { providerEventId: { startsWith: 'evt_invalid_' } },
          ],
        },
      });

      let deletedInvoicesCount = 0;
      let deletedPaymentsCount = 0;
      let deletedOrdersCount = 0;

      if (orderIds.length > 0) {
        const deletedInvoices = await prisma.invoice.deleteMany({
          where: { orderId: { in: orderIds } },
        });
        deletedInvoicesCount = deletedInvoices.count;

        const deletedPayments = await prisma.payment.deleteMany({
          where: { orderId: { in: orderIds } },
        });
        deletedPaymentsCount = deletedPayments.count;

        await prisma.orderItem.deleteMany({
          where: { orderId: { in: orderIds } },
        });

        const deletedOrders = await prisma.order.deleteMany({
          where: { id: { in: orderIds } },
        });
        deletedOrdersCount = deletedOrders.count;
      }

      return {
        deletedEvents: deletedEvents.count,
        deletedInvoices: deletedInvoicesCount,
        deletedPayments: deletedPaymentsCount,
        deletedOrders: deletedOrdersCount,
      };
    };

    if (action === 'cleanup') {
      const summary = await cleanupFixtures();
      console.log(
        `Cleaned disposable webhook test fixtures from rajbull_vps_test: ${JSON.stringify(summary)}`,
      );
      return;
    }

    // Seed: clean previous disposable order/payment/invoice/event state first for repeatable tests
    await cleanupFixtures();

    const customer = await prisma.user.upsert({
      where: { email: FIXTURE_CUSTOMER_EMAIL },
      create: {
        fullName: 'Webhook Test Customer',
        email: FIXTURE_CUSTOMER_EMAIL,
        passwordHash: await hashPassword('WebhookFixtureOnly!2026'),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
      update: {
        status: UserStatus.ACTIVE,
        deletedAt: null,
        emailVerifiedAt: new Date(),
      },
    });

    const os = await prisma.operatingSystem.upsert({
      where: { slug: FIXTURE_OS_SLUG },
      create: {
        name: 'Ubuntu',
        slug: FIXTURE_OS_SLUG,
        version: '24.04 LTS',
        family: OsFamily.LINUX,
        architecture: 'x86_64',
        requiresLicense: false,
        priceModifierPaise: 0,
        isActive: true,
      },
      update: { isActive: true },
    });

    const plan = await prisma.plan.upsert({
      where: { slug: FIXTURE_PLAN_SLUG },
      create: {
        name: 'Webhook Fixture Linux VPS',
        slug: FIXTURE_PLAN_SLUG,
        productType: ProductType.LINUX,
        cpuCores: 2,
        ramMB: 4096,
        storageGB: 60,
        storageType: StorageType.NVME,
        bandwidthLimitGB: 2000,
        networkSpeedMbps: 1000,
        ipv4Count: 1,
        features: ['Disposable Fixture'],
        isActive: true,
        availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
        prices: {
          create: [
            {
              billingCycle: BillingCycle.MONTHLY,
              amountPaise: WEBHOOK_FIXTURE_CONSTANTS.amountPaise,
              discountPaise: 0,
              currency: 'INR',
              isActive: true,
            },
          ],
        },
        operatingSystems: {
          create: [{ operatingSystemId: os.id }],
        },
      },
      update: { isActive: true, availabilityStatus: PlanAvailabilityStatus.AVAILABLE },
    });

    const createFixtureOrderAndPayment = async (params: {
      orderNumber: string;
      razorpayOrderId: string;
      receipt: string;
    }) => {
      const order = await prisma.order.create({
        data: {
          orderNumber: params.orderNumber,
          userId: customer.id,
          idempotencyKey: `webhook_fixture_${params.orderNumber}`,
          status: OrderStatus.PENDING_PAYMENT,
          subtotalPaise: WEBHOOK_FIXTURE_CONSTANTS.amountPaise,
          taxPaise: 0,
          taxRateBps: 0,
          discountPaise: 0,
          totalPaise: WEBHOOK_FIXTURE_CONSTANTS.amountPaise,
          currency: 'INR',
          items: {
            create: [
              {
                planId: plan.id,
                operatingSystemId: os.id,
                billingCycle: BillingCycle.MONTHLY,
                quantity: 1,
                unitPricePaise: WEBHOOK_FIXTURE_CONSTANTS.amountPaise,
                osPricePaise: 0,
                discountPaise: 0,
                totalPricePaise: WEBHOOK_FIXTURE_CONSTANTS.amountPaise,
                planSnapshot: { name: plan.name, slug: plan.slug },
                operatingSystemSnapshot: { name: os.name, version: os.version },
              },
            ],
          },
        },
      });

      const payment = await prisma.payment.create({
        data: {
          orderId: order.id,
          userId: customer.id,
          provider: PaymentProvider.RAZORPAY,
          providerOrderId: params.razorpayOrderId,
          receipt: params.receipt,
          amountPaise: WEBHOOK_FIXTURE_CONSTANTS.amountPaise,
          currency: 'INR',
          status: PaymentStatus.CREATED,
        },
      });

      return { order, payment };
    };

    const captureFixture = await createFixtureOrderAndPayment({
      orderNumber: WEBHOOK_FIXTURE_CONSTANTS.captureOrderNumber,
      razorpayOrderId: WEBHOOK_FIXTURE_CONSTANTS.captureRazorpayOrderId,
      receipt: 'rb_wh_cap_fixture_001',
    });

    const failFixture = await createFixtureOrderAndPayment({
      orderNumber: WEBHOOK_FIXTURE_CONSTANTS.failOrderNumber,
      razorpayOrderId: WEBHOOK_FIXTURE_CONSTANTS.failRazorpayOrderId,
      receipt: 'rb_wh_fail_fixture_001',
    });

    console.log('Seeded isolated synthetic webhook fixtures in rajbull_vps_test:');
    console.log(
      JSON.stringify(
        {
          webhook_base_url: 'http://localhost:5002/api',
          webhook_amount_paise: WEBHOOK_FIXTURE_CONSTANTS.amountPaise,
          captureFixture: {
            internalOrderId: captureFixture.order.id,
            internalPaymentId: captureFixture.payment.id,
            webhook_razorpay_order_id: captureFixture.payment.providerOrderId,
            webhook_payment_id: WEBHOOK_FIXTURE_CONSTANTS.capturePaymentId,
            webhook_event_id: WEBHOOK_FIXTURE_CONSTANTS.captureEventId,
          },
          failFixture: {
            internalOrderId: failFixture.order.id,
            internalPaymentId: failFixture.payment.id,
            webhook_failed_razorpay_order_id: failFixture.payment.providerOrderId,
            webhook_failed_payment_id: WEBHOOK_FIXTURE_CONSTANTS.failPaymentId,
            webhook_failed_event_id: WEBHOOK_FIXTURE_CONSTANTS.failEventId,
          },
        },
        null,
        2,
      ),
    );
  } finally {
    await disconnectPrisma();
  }
}

void main();
