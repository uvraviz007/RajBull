import { randomBytes } from 'node:crypto';
import 'dotenv/config';
import {
  BillingCycle,
  ConnectionProtocol,
  MonitoringStatus,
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
  VpsAuthenticationMethod,
} from '@prisma/client';

export const MONITORING_FIXTURE_CONSTANTS = {
  customerEmail: 'mon-customer@rajbull.test',
  otherCustomerEmail: 'mon-other@rajbull.test',
  providerName: 'Monitoring Fixture Cloud IN',
  planSlug: 'mon-fixture-linux-std',
  osSlug: 'mon-fixture-ubuntu-24',
  activeOrderNumber: 'RB-MON-ACTIVE-001',
  suspendedOrderNumber: 'RB-MON-SUSPENDED-002',
  terminatedOrderNumber: 'RB-MON-TERMINATED-003',
  otherCustomerOrderNumber: 'RB-MON-OTHER-004',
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
    console.error('Usage: tsx src/scripts/monitoringTestFixtures.ts <seed|cleanup>');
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
              MONITORING_FIXTURE_CONSTANTS.customerEmail,
              MONITORING_FIXTURE_CONSTANTS.otherCustomerEmail,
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
                  MONITORING_FIXTURE_CONSTANTS.activeOrderNumber,
                  MONITORING_FIXTURE_CONSTANTS.suspendedOrderNumber,
                  MONITORING_FIXTURE_CONSTANTS.terminatedOrderNumber,
                  MONITORING_FIXTURE_CONSTANTS.otherCustomerOrderNumber,
                ],
              },
            },
          ],
        },
        select: { id: true },
      });
      const orderIds = fixtureOrders.map((o) => o.id);

      const serverWhere =
        userIds.length > 0 || orderIds.length > 0
          ? {
              OR: [
                ...(userIds.length > 0 ? [{ userId: { in: userIds } }] : []),
                ...(orderIds.length > 0
                  ? [{ subscription: { orderItem: { orderId: { in: orderIds } } } }]
                  : []),
              ],
            }
          : null;

      if (serverWhere) {
        const servers = await prisma.server.findMany({
          where: serverWhere,
          select: { id: true },
        });
        const serverIds = servers.map((s) => s.id);
        if (serverIds.length > 0) {
          await prisma.bandwidthUsage.deleteMany({ where: { serverId: { in: serverIds } } });
          await prisma.serverMonitoringAlert.deleteMany({
            where: { serverId: { in: serverIds } },
          });
          await prisma.serverMetricAggregate.deleteMany({
            where: { serverId: { in: serverIds } },
          });
          await prisma.serverMetric.deleteMany({ where: { serverId: { in: serverIds } } });
          await prisma.monitoringCredential.deleteMany({
            where: { serverId: { in: serverIds } },
          });
          await prisma.monitoringConfiguration.deleteMany({
            where: { serverId: { in: serverIds } },
          });
          await prisma.serverStatusHistory.deleteMany({ where: { serverId: { in: serverIds } } });
          await prisma.serverCredential.deleteMany({ where: { serverId: { in: serverIds } } });
          await prisma.server.deleteMany({ where: { id: { in: serverIds } } });
        }
      }

      if (orderIds.length > 0) {
        await prisma.subscription.deleteMany({
          where: { orderItem: { orderId: { in: orderIds } } },
        });
        await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
        await prisma.invoice.deleteMany({ where: { orderId: { in: orderIds } } });
        await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
        await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
      }

      if (userIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }

      await prisma.provider.deleteMany({
        where: { name: MONITORING_FIXTURE_CONSTANTS.providerName },
      });
      await prisma.planPrice.deleteMany({
        where: { plan: { slug: MONITORING_FIXTURE_CONSTANTS.planSlug } },
      });
      await prisma.planOperatingSystem.deleteMany({
        where: { plan: { slug: MONITORING_FIXTURE_CONSTANTS.planSlug } },
      });
      await prisma.plan.deleteMany({
        where: { slug: MONITORING_FIXTURE_CONSTANTS.planSlug },
      });
      await prisma.operatingSystem.deleteMany({
        where: { slug: MONITORING_FIXTURE_CONSTANTS.osSlug },
      });
    };

    if (action === 'cleanup') {
      await cleanupFixtures();
      console.log('Monitoring test fixtures cleaned cleanly from rajbull_vps_test.');
      return;
    }

    await cleanupFixtures();

    const customerPassword = `MonCust!${randomBytes(8).toString('hex')}`;
    const otherCustomerPassword = `MonOther!${randomBytes(8).toString('hex')}`;
    const now = new Date();
    const periodStart = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
    const periodEnd = new Date(now.getTime() + 25 * 24 * 60 * 60 * 1000);

    const [customer, otherCustomer, provider, os, plan] = await Promise.all([
      prisma.user.create({
        data: {
          fullName: 'Monitoring Customer Fixture',
          email: MONITORING_FIXTURE_CONSTANTS.customerEmail,
          passwordHash: await hashPassword(customerPassword),
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: now,
        },
      }),
      prisma.user.create({
        data: {
          fullName: 'Monitoring Other Customer Fixture',
          email: MONITORING_FIXTURE_CONSTANTS.otherCustomerEmail,
          passwordHash: await hashPassword(otherCustomerPassword),
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: now,
        },
      }),
      prisma.provider.create({
        data: {
          name: MONITORING_FIXTURE_CONSTANTS.providerName,
          providerType: 'CLOUD_IAAS',
          availableRegions: ['in-mumbai-1'],
          supportedProductTypes: [ProductType.LINUX],
          isActive: true,
        },
      }),
      prisma.operatingSystem.create({
        data: {
          name: 'Ubuntu 24.04 LTS (Monitoring Fixture)',
          slug: MONITORING_FIXTURE_CONSTANTS.osSlug,
          version: '24.04',
          family: OsFamily.LINUX,
          architecture: 'x86_64',
          isActive: true,
        },
      }),
      prisma.plan.create({
        data: {
          name: 'Monitoring Standard Linux VPS',
          slug: MONITORING_FIXTURE_CONSTANTS.planSlug,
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
        },
      }),
    ]);

    const planSnapshot = {
      id: plan.id,
      name: plan.name,
      slug: plan.slug,
      cpuCores: plan.cpuCores,
      ramMB: plan.ramMB,
      storageGB: plan.storageGB,
      bandwidthLimitGB: plan.bandwidthLimitGB,
    };
    const osSnapshot = {
      id: os.id,
      name: os.name,
      slug: os.slug,
      version: os.version,
      family: os.family,
    };

    async function createServerFixture(params: {
      ownerId: string;
      orderNumber: string;
      hostname: string;
      ipv4: string;
      status: ServerStatus;
      subStatus: SubscriptionStatus;
    }) {
      const order = await prisma.order.create({
        data: {
          orderNumber: params.orderNumber,
          userId: params.ownerId,
          status: OrderStatus.ACTIVE,
          subtotalPaise: 99900,
          taxPaise: 0,
          discountPaise: 0,
          totalPaise: 99900,
          currency: 'INR',
          items: {
            create: {
              planId: plan.id,
              operatingSystemId: os.id,
              billingCycle: BillingCycle.MONTHLY,
              hostname: params.hostname,
              quantity: 1,
              unitPricePaise: 99900,
              totalPricePaise: 99900,
              planSnapshot,
              operatingSystemSnapshot: osSnapshot,
            },
          },
          payments: {
            create: {
              userId: params.ownerId,
              provider: PaymentProvider.RAZORPAY,
              providerOrderId: `order_${params.orderNumber}`,
              providerPaymentId: `pay_${params.orderNumber}`,
              amountPaise: 99900,
              verifiedAmountPaise: 99900,
              currency: 'INR',
              status: PaymentStatus.CAPTURED,
              capturedAt: periodStart,
              paidAt: periodStart,
            },
          },
        },
        include: { items: true },
      });

      const sub = await prisma.subscription.create({
        data: {
          userId: params.ownerId,
          orderItemId: order.items[0]!.id,
          unitIndex: 1,
          planId: plan.id,
          billingCycle: BillingCycle.MONTHLY,
          renewalPricePaise: 99900,
          currency: 'INR',
          status: params.subStatus,
          startDate: periodStart,
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          nextRenewalDate: periodEnd,
        },
      });

      return prisma.server.create({
        data: {
          userId: params.ownerId,
          subscriptionId: sub.id,
          providerId: provider.id,
          operatingSystemId: os.id,
          displayName: `Fixture ${params.hostname}`,
          hostname: params.hostname,
          region: 'in-mumbai-1',
          providerServerId: `prov-${params.hostname}`,
          ipv4Address: params.ipv4,
          connectionPort: 22,
          connectionProtocol: ConnectionProtocol.SSH,
          authenticationMethod: VpsAuthenticationMethod.PASSWORD,
          cpuCores: 2,
          ramMB: 4096,
          storageGB: 80,
          storageType: StorageType.NVME,
          bandwidthLimitGB: 1000,
          networkSpeedMbps: 1000,
          status: params.status,
          monitoringStatus: MonitoringStatus.NOT_CONFIGURED,
          provisionedAt: periodStart,
          suspendedAt: params.status === ServerStatus.SUSPENDED ? now : null,
          terminatedAt: params.status === ServerStatus.TERMINATED ? now : null,
        },
      });
    }

    const [activeServer, suspendedServer, terminatedServer, otherCustomerServer] =
      await Promise.all([
        createServerFixture({
          ownerId: customer.id,
          orderNumber: MONITORING_FIXTURE_CONSTANTS.activeOrderNumber,
          hostname: 'mon-active-1.rajbull.test',
          ipv4: '198.51.100.101',
          status: ServerStatus.ACTIVE,
          subStatus: SubscriptionStatus.ACTIVE,
        }),
        createServerFixture({
          ownerId: customer.id,
          orderNumber: MONITORING_FIXTURE_CONSTANTS.suspendedOrderNumber,
          hostname: 'mon-suspended-1.rajbull.test',
          ipv4: '198.51.100.102',
          status: ServerStatus.SUSPENDED,
          subStatus: SubscriptionStatus.SUSPENDED,
        }),
        createServerFixture({
          ownerId: customer.id,
          orderNumber: MONITORING_FIXTURE_CONSTANTS.terminatedOrderNumber,
          hostname: 'mon-terminated-1.rajbull.test',
          ipv4: '198.51.100.103',
          status: ServerStatus.TERMINATED,
          subStatus: SubscriptionStatus.CANCELLED,
        }),
        createServerFixture({
          ownerId: otherCustomer.id,
          orderNumber: MONITORING_FIXTURE_CONSTANTS.otherCustomerOrderNumber,
          hostname: 'mon-other-1.rajbull.test',
          ipv4: '198.51.100.104',
          status: ServerStatus.ACTIVE,
          subStatus: SubscriptionStatus.ACTIVE,
        }),
      ]);

    console.log(
      JSON.stringify(
        {
          database: 'rajbull_vps_test',
          providerId: provider.id,
          activeServerId: activeServer.id,
          suspendedServerId: suspendedServer.id,
          terminatedServerId: terminatedServer.id,
          otherCustomerServerId: otherCustomerServer.id,
          customerEmail: customer.email,
          customerPassword,
          otherCustomerEmail: otherCustomer.email,
          otherCustomerPassword,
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
    'Monitoring test fixture command failed:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exit(1);
});
