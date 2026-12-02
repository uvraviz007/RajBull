import 'dotenv/config';
import {
  BillingCycle,
  InvoiceStatus,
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

export const PROVISIONING_FIXTURE_CONSTANTS = {
  customerEmail: 'prov-customer@rajbull.test',
  otherCustomerEmail: 'prov-other@rajbull.test',
  providerName: 'Provisioning Fixture Cloud IN',
  linuxPlanSlug: 'prov-fixture-linux-basic',
  linuxUpgradePlanSlug: 'prov-fixture-linux-pro',
  windowsPlanSlug: 'prov-fixture-windows-basic',
  linuxOsSlug: 'prov-fixture-ubuntu-24',
  windowsOsSlug: 'prov-fixture-win-2022',
  linuxOrderNumber: 'RB-PROV-LINUX-001',
  multiOrderNumber: 'RB-PROV-MULTI-002',
  unpaidOrderNumber: 'RB-PROV-UNPAID-003',
  windowsOrderNumber: 'RB-PROV-WIN-004',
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
    console.error('Usage: tsx src/scripts/provisioningTestFixtures.ts <seed|cleanup>');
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
      const fixtureUsers = await prisma.user.findMany({
        where: {
          email: {
            in: [
              PROVISIONING_FIXTURE_CONSTANTS.customerEmail,
              PROVISIONING_FIXTURE_CONSTANTS.otherCustomerEmail,
            ],
          },
        },
        select: { id: true },
      });
      const userIds = fixtureUsers.map((u) => u.id);

      const fixtureOrders = await prisma.order.findMany({
        where: {
          OR: [
            ...(userIds.length > 0 ? [{ userId: { in: userIds } }] : []),
            {
              orderNumber: {
                in: [
                  PROVISIONING_FIXTURE_CONSTANTS.linuxOrderNumber,
                  PROVISIONING_FIXTURE_CONSTANTS.multiOrderNumber,
                  PROVISIONING_FIXTURE_CONSTANTS.unpaidOrderNumber,
                  PROVISIONING_FIXTURE_CONSTANTS.windowsOrderNumber,
                ],
              },
            },
          ],
        },
        select: { id: true },
      });
      const orderIds = fixtureOrders.map((o) => o.id);

      let deletedServers = 0;
      let deletedOrders = 0;

      if (userIds.length > 0 || orderIds.length > 0) {
        const servers = await prisma.server.findMany({
          where: {
            OR: [
              ...(userIds.length > 0 ? [{ userId: { in: userIds } }] : []),
              ...(orderIds.length > 0
                ? [{ subscription: { orderItem: { orderId: { in: orderIds } } } }]
                : []),
            ],
          },
          select: { id: true },
        });
        const serverIds = servers.map((s) => s.id);

        if (serverIds.length > 0) {
          await prisma.serverStatusHistory.deleteMany({
            where: { serverId: { in: serverIds } },
          });
          await prisma.serverCredential.deleteMany({
            where: { serverId: { in: serverIds } },
          });
          await prisma.serverMetric.deleteMany({
            where: { serverId: { in: serverIds } },
          });
          const res = await prisma.server.deleteMany({
            where: { id: { in: serverIds } },
          });
          deletedServers = res.count;
        }
      }

      if (orderIds.length > 0) {
        await prisma.subscription.deleteMany({
          where: { orderItem: { orderId: { in: orderIds } } },
        });
        await prisma.provisioningIdempotencyRecord.deleteMany({
          where: { orderId: { in: orderIds } },
        });
        await prisma.provisioningAttempt.deleteMany({
          where: { orderId: { in: orderIds } },
        });
        await prisma.invoice.deleteMany({
          where: { orderId: { in: orderIds } },
        });
        await prisma.payment.deleteMany({
          where: { orderId: { in: orderIds } },
        });
        await prisma.orderItem.deleteMany({
          where: { orderId: { in: orderIds } },
        });
        const res = await prisma.order.deleteMany({
          where: { id: { in: orderIds } },
        });
        deletedOrders = res.count;
      }

      return { deletedServers, deletedOrders };
    };

    if (action === 'cleanup') {
      const summary = await cleanupFixtures();
      console.log(
        `Cleaned disposable provisioning fixtures from rajbull_vps_test: ${JSON.stringify(summary)}`,
      );
      return;
    }

    await cleanupFixtures();

    const customerPasswordHash = await hashPassword('ProvFixturePass!2026');
    const customer = await prisma.user.upsert({
      where: { email: PROVISIONING_FIXTURE_CONSTANTS.customerEmail },
      create: {
        fullName: 'Provisioning Fixture Customer',
        email: PROVISIONING_FIXTURE_CONSTANTS.customerEmail,
        passwordHash: customerPasswordHash,
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
      update: {
        status: UserStatus.ACTIVE,
        deletedAt: null,
        emailVerifiedAt: new Date(),
        passwordHash: customerPasswordHash,
      },
    });

    await prisma.user.upsert({
      where: { email: PROVISIONING_FIXTURE_CONSTANTS.otherCustomerEmail },
      create: {
        fullName: 'Provisioning Other Customer',
        email: PROVISIONING_FIXTURE_CONSTANTS.otherCustomerEmail,
        passwordHash: customerPasswordHash,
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

    const provider = await prisma.provider.upsert({
      where: { name: PROVISIONING_FIXTURE_CONSTANTS.providerName },
      create: {
        name: PROVISIONING_FIXTURE_CONSTANTS.providerName,
        providerType: 'CLOUD_IAAS',
        supportedProductTypes: [ProductType.LINUX, ProductType.WINDOWS],
        availableRegions: ['IN-BOM', 'IN-DEL'],
        isActive: true,
      },
      update: {
        supportedProductTypes: [ProductType.LINUX, ProductType.WINDOWS],
        availableRegions: ['IN-BOM', 'IN-DEL'],
        isActive: true,
      },
    });

    const ubuntu = await prisma.operatingSystem.upsert({
      where: { slug: PROVISIONING_FIXTURE_CONSTANTS.linuxOsSlug },
      create: {
        name: 'Ubuntu',
        slug: PROVISIONING_FIXTURE_CONSTANTS.linuxOsSlug,
        version: '24.04 LTS',
        family: OsFamily.LINUX,
        architecture: 'x86_64',
        requiresLicense: false,
        priceModifierPaise: 0,
        isActive: true,
      },
      update: { isActive: true },
    });

    const win2022 = await prisma.operatingSystem.upsert({
      where: { slug: PROVISIONING_FIXTURE_CONSTANTS.windowsOsSlug },
      create: {
        name: 'Windows Server',
        slug: PROVISIONING_FIXTURE_CONSTANTS.windowsOsSlug,
        version: '2022 Datacenter',
        family: OsFamily.WINDOWS,
        architecture: 'x86_64',
        requiresLicense: true,
        priceModifierPaise: 50000,
        isActive: true,
      },
      update: { isActive: true },
    });

    const linuxPlan = await prisma.plan.upsert({
      where: { slug: PROVISIONING_FIXTURE_CONSTANTS.linuxPlanSlug },
      create: {
        name: 'Provisioning Fixture Linux Basic',
        slug: PROVISIONING_FIXTURE_CONSTANTS.linuxPlanSlug,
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
              amountPaise: 99900,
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
      update: { isActive: true },
    });

    await prisma.plan.upsert({
      where: { slug: PROVISIONING_FIXTURE_CONSTANTS.linuxUpgradePlanSlug },
      create: {
        name: 'Provisioning Fixture Linux Pro',
        slug: PROVISIONING_FIXTURE_CONSTANTS.linuxUpgradePlanSlug,
        productType: ProductType.LINUX,
        cpuCores: 4,
        ramMB: 8192,
        storageGB: 120,
        storageType: StorageType.NVME,
        bandwidthLimitGB: 4000,
        networkSpeedMbps: 2000,
        ipv4Count: 1,
        features: ['Upgrade Target Fixture'],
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
      update: { isActive: true },
    });

    const windowsPlan = await prisma.plan.upsert({
      where: { slug: PROVISIONING_FIXTURE_CONSTANTS.windowsPlanSlug },
      create: {
        name: 'Provisioning Fixture Windows Basic',
        slug: PROVISIONING_FIXTURE_CONSTANTS.windowsPlanSlug,
        productType: ProductType.WINDOWS,
        cpuCores: 4,
        ramMB: 8192,
        storageGB: 100,
        storageType: StorageType.SSD,
        bandwidthLimitGB: 3000,
        networkSpeedMbps: 1000,
        ipv4Count: 1,
        features: ['Windows Fixture'],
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
          create: [{ operatingSystemId: win2022.id }],
        },
      },
      update: { isActive: true },
    });

    const createPaidOrder = async (spec: {
      orderNumber: string;
      planId: string;
      planName: string;
      osId: string;
      osName: string;
      osVersion: string;
      quantity: number;
      unitPricePaise: number;
      osPricePaise: number;
      hostname: string;
      status?: OrderStatus;
      paid?: boolean;
    }) => {
      const subtotalPaise =
        (spec.unitPricePaise + spec.osPricePaise) * spec.quantity;
      const now = new Date();
      const order = await prisma.order.create({
        data: {
          orderNumber: spec.orderNumber,
          userId: customer.id,
          idempotencyKey: `prov_fixture_${spec.orderNumber}`,
          status: spec.status ?? OrderStatus.AWAITING_PROVISIONING,
          subtotalPaise,
          taxPaise: 0,
          taxRateBps: 0,
          discountPaise: 0,
          totalPaise: subtotalPaise,
          currency: 'INR',
          items: {
            create: [
              {
                planId: spec.planId,
                operatingSystemId: spec.osId,
                billingCycle: BillingCycle.MONTHLY,
                hostname: spec.hostname,
                quantity: spec.quantity,
                unitPricePaise: spec.unitPricePaise,
                osPricePaise: spec.osPricePaise,
                discountPaise: 0,
                totalPricePaise: subtotalPaise,
                planSnapshot: { name: spec.planName },
                operatingSystemSnapshot: { name: spec.osName, version: spec.osVersion },
              },
            ],
          },
        },
        include: { items: true },
      });

      if (spec.paid !== false) {
        await prisma.payment.create({
          data: {
            orderId: order.id,
            userId: customer.id,
            provider: PaymentProvider.RAZORPAY,
            providerOrderId: `order_${spec.orderNumber.toLowerCase()}`,
            providerPaymentId: `pay_${spec.orderNumber.toLowerCase()}`,
            amountPaise: subtotalPaise,
            verifiedAmountPaise: subtotalPaise,
            currency: 'INR',
            status: PaymentStatus.CAPTURED,
            paymentMethod: 'upi',
            capturedAt: now,
            paidAt: now,
          },
        });
        await prisma.invoice.create({
          data: {
            invoiceNumber: `INV-${spec.orderNumber}`,
            userId: customer.id,
            orderId: order.id,
            subtotalPaise,
            taxPaise: 0,
            discountPaise: 0,
            totalPaise: subtotalPaise,
            currency: 'INR',
            status: InvoiceStatus.PAID,
            issuedAt: now,
          },
        });
      }

      return order;
    };

    const linuxOrder = await createPaidOrder({
      orderNumber: PROVISIONING_FIXTURE_CONSTANTS.linuxOrderNumber,
      planId: linuxPlan.id,
      planName: linuxPlan.name,
      osId: ubuntu.id,
      osName: ubuntu.name,
      osVersion: ubuntu.version,
      quantity: 1,
      unitPricePaise: 99900,
      osPricePaise: 0,
      hostname: 'prov-linux-01.example.com',
    });

    const multiOrder = await createPaidOrder({
      orderNumber: PROVISIONING_FIXTURE_CONSTANTS.multiOrderNumber,
      planId: linuxPlan.id,
      planName: linuxPlan.name,
      osId: ubuntu.id,
      osName: ubuntu.name,
      osVersion: ubuntu.version,
      quantity: 2,
      unitPricePaise: 99900,
      osPricePaise: 0,
      hostname: 'prov-multi.example.com',
    });

    const unpaidOrder = await createPaidOrder({
      orderNumber: PROVISIONING_FIXTURE_CONSTANTS.unpaidOrderNumber,
      planId: linuxPlan.id,
      planName: linuxPlan.name,
      osId: ubuntu.id,
      osName: ubuntu.name,
      osVersion: ubuntu.version,
      quantity: 1,
      unitPricePaise: 99900,
      osPricePaise: 0,
      hostname: 'prov-unpaid-01.example.com',
      status: OrderStatus.PENDING_PAYMENT,
      paid: false,
    });

    const windowsOrder = await createPaidOrder({
      orderNumber: PROVISIONING_FIXTURE_CONSTANTS.windowsOrderNumber,
      planId: windowsPlan.id,
      planName: windowsPlan.name,
      osId: win2022.id,
      osName: win2022.name,
      osVersion: win2022.version,
      quantity: 1,
      unitPricePaise: 249900,
      osPricePaise: 50000,
      hostname: 'prov-win-01.example.com',
    });

    console.log(
      JSON.stringify(
        {
          database: 'rajbull_vps_test',
          customerId: customer.id,
          providerId: provider.id,
          linuxOrderId: linuxOrder.id,
          multiOrderId: multiOrder.id,
          unpaidOrderId: unpaidOrder.id,
          windowsOrderId: windowsOrder.id,
        },
        null,
        2,
      ),
    );
  } finally {
    await disconnectPrisma();
  }
}

void main().catch((error: unknown) => {
  console.error(
    'Provisioning fixture script failed:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exitCode = 1;
});
