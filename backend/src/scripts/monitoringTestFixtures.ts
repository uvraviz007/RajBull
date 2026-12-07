import { randomBytes } from 'node:crypto';
import 'dotenv/config';
import {
  AggregationInterval,
  BillingCycle,
  ConnectionProtocol,
  MonitoringHealthState,
  MonitoringSource,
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
  windowsPlanSlug: 'mon-fixture-windows-std',
  osSlug: 'mon-fixture-ubuntu-24',
  windowsOsSlug: 'mon-fixture-win-2022',
  activeOrderNumber: 'RB-MON-ACTIVE-001',
  suspendedOrderNumber: 'RB-MON-SUSPENDED-002',
  terminatedOrderNumber: 'RB-MON-TERMINATED-003',
  otherCustomerOrderNumber: 'RB-MON-OTHER-004',
  activeWindowsOrderNumber: 'RB-MON-WIN-005',
  configuredLinuxOrderNumber: 'RB-MON-CONFIGURED-006',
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
  const { generateMonitoringTokenPair } = await import(
    '../middleware/monitoringAuth.middleware.js'
  );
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
                  MONITORING_FIXTURE_CONSTANTS.activeWindowsOrderNumber,
                  MONITORING_FIXTURE_CONSTANTS.configuredLinuxOrderNumber,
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
        where: {
          plan: {
            slug: {
              in: [
                MONITORING_FIXTURE_CONSTANTS.planSlug,
                MONITORING_FIXTURE_CONSTANTS.windowsPlanSlug,
              ],
            },
          },
        },
      });
      await prisma.planOperatingSystem.deleteMany({
        where: {
          plan: {
            slug: {
              in: [
                MONITORING_FIXTURE_CONSTANTS.planSlug,
                MONITORING_FIXTURE_CONSTANTS.windowsPlanSlug,
              ],
            },
          },
        },
      });
      await prisma.plan.deleteMany({
        where: {
          slug: {
            in: [
              MONITORING_FIXTURE_CONSTANTS.planSlug,
              MONITORING_FIXTURE_CONSTANTS.windowsPlanSlug,
            ],
          },
        },
      });
      await prisma.operatingSystem.deleteMany({
        where: {
          slug: {
            in: [
              MONITORING_FIXTURE_CONSTANTS.osSlug,
              MONITORING_FIXTURE_CONSTANTS.windowsOsSlug,
            ],
          },
        },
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

    const [customer, otherCustomer, provider, os, windowsOs, plan, windowsPlan] =
      await Promise.all([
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
            supportedProductTypes: [ProductType.LINUX, ProductType.WINDOWS],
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
        prisma.operatingSystem.create({
          data: {
            name: 'Windows Server 2022 Standard (Monitoring Fixture)',
            slug: MONITORING_FIXTURE_CONSTANTS.windowsOsSlug,
            version: '2022',
            family: OsFamily.WINDOWS,
            architecture: 'x86_64',
            requiresLicense: true,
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
        prisma.plan.create({
          data: {
            name: 'Monitoring Standard Windows VPS',
            slug: MONITORING_FIXTURE_CONSTANTS.windowsPlanSlug,
            productType: ProductType.WINDOWS,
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
                amountPaise: 149900,
                currency: 'INR',
                isActive: true,
              },
            },
          },
        }),
      ]);

    const linuxPlanSnapshot = {
      id: plan.id,
      name: plan.name,
      slug: plan.slug,
      cpuCores: plan.cpuCores,
      ramMB: plan.ramMB,
      storageGB: plan.storageGB,
      bandwidthLimitGB: plan.bandwidthLimitGB,
    };
    const linuxOsSnapshot = {
      id: os.id,
      name: os.name,
      slug: os.slug,
      version: os.version,
      family: os.family,
    };
    const windowsPlanSnapshot = {
      id: windowsPlan.id,
      name: windowsPlan.name,
      slug: windowsPlan.slug,
      cpuCores: windowsPlan.cpuCores,
      ramMB: windowsPlan.ramMB,
      storageGB: windowsPlan.storageGB,
      bandwidthLimitGB: windowsPlan.bandwidthLimitGB,
    };
    const winOsSnapshot = {
      id: windowsOs.id,
      name: windowsOs.name,
      slug: windowsOs.slug,
      version: windowsOs.version,
      family: windowsOs.family,
    };

    async function createServerFixture(params: {
      ownerId: string;
      orderNumber: string;
      hostname: string;
      ipv4: string;
      status: ServerStatus;
      subStatus: SubscriptionStatus;
      targetPlan?: typeof plan;
      targetOs?: typeof os;
      targetPlanSnapshot?: typeof linuxPlanSnapshot;
      targetOsSnapshot?: typeof linuxOsSnapshot;
      monitoringStatus?: MonitoringStatus;
      connectionPort?: number;
      connectionProtocol?: ConnectionProtocol;
      unitAmountPaise?: number;
    }) {
      const resolvedPlan = params.targetPlan ?? plan;
      const resolvedOs = params.targetOs ?? os;
      const resolvedPlanSnap = params.targetPlanSnapshot ?? linuxPlanSnapshot;
      const resolvedOsSnap = params.targetOsSnapshot ?? linuxOsSnapshot;
      const amountPaise = params.unitAmountPaise ?? 99900;

      const order = await prisma.order.create({
        data: {
          orderNumber: params.orderNumber,
          userId: params.ownerId,
          status: OrderStatus.ACTIVE,
          subtotalPaise: amountPaise,
          taxPaise: 0,
          discountPaise: 0,
          totalPaise: amountPaise,
          currency: 'INR',
          items: {
            create: {
              planId: resolvedPlan.id,
              operatingSystemId: resolvedOs.id,
              billingCycle: BillingCycle.MONTHLY,
              hostname: params.hostname,
              quantity: 1,
              unitPricePaise: amountPaise,
              totalPricePaise: amountPaise,
              planSnapshot: resolvedPlanSnap,
              operatingSystemSnapshot: resolvedOsSnap,
            },
          },
          payments: {
            create: {
              userId: params.ownerId,
              provider: PaymentProvider.RAZORPAY,
              providerOrderId: `order_${params.orderNumber}`,
              providerPaymentId: `pay_${params.orderNumber}`,
              amountPaise,
              verifiedAmountPaise: amountPaise,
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
          planId: resolvedPlan.id,
          billingCycle: BillingCycle.MONTHLY,
          renewalPricePaise: amountPaise,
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
          operatingSystemId: resolvedOs.id,
          displayName: `Fixture ${params.hostname}`,
          hostname: params.hostname,
          region: 'in-mumbai-1',
          providerServerId: `prov-${params.hostname}`,
          ipv4Address: params.ipv4,
          connectionPort: params.connectionPort ?? 22,
          connectionProtocol: params.connectionProtocol ?? ConnectionProtocol.SSH,
          authenticationMethod: VpsAuthenticationMethod.PASSWORD,
          cpuCores: 2,
          ramMB: 4096,
          storageGB: 80,
          storageType: StorageType.NVME,
          bandwidthLimitGB: 1000,
          networkSpeedMbps: 1000,
          status: params.status,
          monitoringStatus: params.monitoringStatus ?? MonitoringStatus.NOT_CONFIGURED,
          provisionedAt: periodStart,
          suspendedAt: params.status === ServerStatus.SUSPENDED ? now : null,
          terminatedAt: params.status === ServerStatus.TERMINATED ? now : null,
        },
      });
    }

    const [
      activeServer,
      suspendedServer,
      terminatedServer,
      otherCustomerServer,
      activeWindowsServer,
      configuredLinuxServer,
    ] = await Promise.all([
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
      createServerFixture({
        ownerId: customer.id,
        orderNumber: MONITORING_FIXTURE_CONSTANTS.activeWindowsOrderNumber,
        hostname: 'mon-win-1.rajbull.test',
        ipv4: '198.51.100.105',
        status: ServerStatus.ACTIVE,
        subStatus: SubscriptionStatus.ACTIVE,
        targetPlan: windowsPlan,
        targetOs: windowsOs,
        targetPlanSnapshot: windowsPlanSnapshot,
        targetOsSnapshot: winOsSnapshot,
        connectionPort: 3389,
        connectionProtocol: ConnectionProtocol.RDP,
        unitAmountPaise: 149900,
      }),
      createServerFixture({
        ownerId: customer.id,
        orderNumber: MONITORING_FIXTURE_CONSTANTS.configuredLinuxOrderNumber,
        hostname: 'mon-configured-1.rajbull.test',
        ipv4: '198.51.100.106',
        status: ServerStatus.ACTIVE,
        subStatus: SubscriptionStatus.ACTIVE,
        monitoringStatus: MonitoringStatus.ACTIVE,
      }),
    ]);

    const { credentialIdentifier, secretHash } = generateMonitoringTokenPair();
    const lastSampleAt = new Date(now.getTime() - 30 * 1000);
    await prisma.monitoringConfiguration.create({
      data: {
        serverId: configuredLinuxServer.id,
        isEnabled: true,
        source: MonitoringSource.LIGHTWEIGHT_AGENT,
        monitoringState: MonitoringHealthState.HEALTHY,
        reportingIntervalSeconds: 60,
        staleThresholdSeconds: 300,
        unreachableThresholdSeconds: 900,
        bandwidthLimitBytes: BigInt(1000) * BigInt(1_000_000_000),
        latestObservedAt: lastSampleAt,
        latestBootId: 'mon-fixture-boot-01',
        lastEvaluatedAt: lastSampleAt,
        lastReportedIp: '198.51.100.106',
        enabledAt: periodStart,
      },
    });
    await prisma.monitoringCredential.create({
      data: {
        serverId: configuredLinuxServer.id,
        credentialIdentifier,
        secretHash,
        isActive: true,
        lastUsedAt: lastSampleAt,
        lastUsedIp: '198.51.100.106',
      },
    });

    const sampleOffsetsMinutes = [25, 20, 15, 10, 5, 0];
    for (let idx = 0; idx < sampleOffsetsMinutes.length; idx++) {
      const observedAt = new Date(lastSampleAt.getTime() - sampleOffsetsMinutes[idx]! * 60_000);
      const rxTotal = BigInt(50_000_000 + idx * 10_000_000);
      const txTotal = BigInt(25_000_000 + idx * 5_000_000);
      await prisma.serverMetric.create({
        data: {
          serverId: configuredLinuxServer.id,
          source: MonitoringSource.LIGHTWEIGHT_AGENT,
          reportId: `fixture-hist-${idx + 1}`,
          observedAt,
          receivedAt: observedAt,
          recordedAt: observedAt,
          bootId: 'mon-fixture-boot-01',
          cpuUsagePercent: 22 + idx * 2.5,
          ramUsedMB: 1400 + idx * 50,
          memoryUsedBytes: BigInt(1_400 + idx * 50) * BigInt(1024 * 1024),
          memoryTotalBytes: BigInt(4096) * BigInt(1024 * 1024),
          diskUsedBytes: BigInt(20_000_000_000 + idx * 100_000_000),
          diskTotalBytes: BigInt(80_000_000_000),
          networkReceivedBytes: rxTotal,
          networkTransmittedBytes: txTotal,
          networkRxDeltaBytes: idx === 0 ? BigInt(0) : BigInt(10_000_000),
          networkTxDeltaBytes: idx === 0 ? BigInt(0) : BigInt(5_000_000),
          uptimeSeconds: BigInt(3600 + idx * 300),
        },
      });
    }

    const bucketStart = new Date(
      Math.floor(lastSampleAt.getTime() / (5 * 60_000)) * (5 * 60_000),
    );
    await prisma.serverMetricAggregate.create({
      data: {
        serverId: configuredLinuxServer.id,
        interval: AggregationInterval.FIVE_MINUTES,
        bucketStart,
        sampleCount: 6,
        cpuAvgPercent: 28.25,
        cpuMaxPercent: 34.5,
        memoryAvgPercent: 37.2,
        memoryMaxPercent: 40.3,
        diskAvgPercent: 25.3,
        diskMaxPercent: 25.6,
        networkRxDeltaBytes: BigInt(50_000_000),
        networkTxDeltaBytes: BigInt(25_000_000),
        uptimeMaxSeconds: BigInt(5100),
      },
    });
    await prisma.bandwidthUsage.create({
      data: {
        serverId: configuredLinuxServer.id,
        subscriptionId: configuredLinuxServer.subscriptionId,
        periodStart,
        periodEnd,
        rxBytes: BigInt(50_000_000),
        txBytes: BigInt(25_000_000),
        totalBytes: BigInt(75_000_000),
        allowanceBytes: BigInt(1000) * BigInt(1_000_000_000),
        lastSampleObservedAt: lastSampleAt,
      },
    });

    console.log(
      JSON.stringify(
        {
          database: 'rajbull_vps_test',
          providerId: provider.id,
          activeServerId: activeServer.id,
          activeWindowsServerId: activeWindowsServer.id,
          configuredLinuxServerId: configuredLinuxServer.id,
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
