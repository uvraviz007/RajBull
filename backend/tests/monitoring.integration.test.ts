import 'dotenv/config';
import { createHmac, randomBytes } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

const testDbUrl = process.env.TEST_DATABASE_URL?.trim();
if (!testDbUrl) {
  throw new Error('TEST_DATABASE_URL must be configured to run monitoring integration tests.');
}
const parsedTestUrl = new URL(testDbUrl);
if (parsedTestUrl.pathname !== '/rajbull_vps_test') {
  throw new Error(
    `Refusing to run monitoring integration tests against non-test database: ${parsedTestUrl.pathname}`,
  );
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testDbUrl;
process.env.VPS_CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString('hex');
process.env.VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION = '1';

const {
  BillingCycle,
  ConnectionProtocol,
  MonitoringAlertSeverity,
  MonitoringAlertStatus,
  MonitoringAlertType,
  MonitoringHealthState,
  MonitoringStatus,
  OrderStatus,
  OsFamily,
  PlanAvailabilityStatus,
  ProductType,
  ServerStatus,
  StorageType,
  SubscriptionStatus,
  UserRole,
  UserStatus,
  VpsAuthenticationMethod,
} = await import('@prisma/client');
const { createApp } = await import('../src/app.js');
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { clearRateLimitersForTest } = await import('../src/middleware/rateLimit.middleware.js');
const { hashPassword } = await import('../src/utils/password.js');
const {
  aggregateDailyMetrics,
  aggregateFiveMinuteMetrics,
  aggregateHourlyMetrics,
  cleanupExpiredMonitoringData,
  runConnectivityAndAlertSweep,
  withJobLease,
} = await import('../src/services/monitoring/monitoringJobs.service.js');

const app = createApp();
const prisma = getPrismaClient();

async function cleanTestDb(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "bandwidth_usages", "server_monitoring_alerts", "server_metric_aggregates", "monitoring_credentials", "monitoring_configurations", "background_job_leases", "server_status_history", "provisioning_idempotency_records", "provisioning_attempts", "server_metrics", "server_credentials", "servers", "subscriptions", "providers", "platform_settings", "refunds", "payments", "payment_webhook_events", "invoices", "order_items", "orders", "plan_operating_systems", "plan_prices", "plans", "operating_systems", "mfa_challenges", "mfa_recovery_codes", "user_mfa", "password_reset_tokens", "email_verification_tokens", "sessions" RESTART IDENTITY CASCADE',
  );
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_immutable_trigger"; TRUNCATE TABLE "audit_logs", "users" RESTART IDENTITY CASCADE; ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_immutable_trigger";',
  );
  clearRateLimitersForTest();
}

async function createAuthenticatedOwner() {
  const password = 'OwnerMonPass!2026';
  const email = 'owner-mon@rajbull.test';
  const owner = await prisma.user.create({
    data: {
      fullName: 'Monitoring Owner',
      email,
      passwordHash: await hashPassword(password),
      role: UserRole.OWNER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });

  const agent = request.agent(app);
  let csrfToken = (await agent.get('/api/admin/auth/csrf')).body.data.csrfToken as string;

  const loginRes = await agent
    .post('/api/admin/auth/login')
    .set('X-CSRF-Token', csrfToken)
    .send({ email, password });
  expect(loginRes.status).toBe(200);
  csrfToken = loginRes.body.data.csrfToken as string;

  const enrollStart = await agent
    .post('/api/admin/auth/mfa/enroll/start')
    .set('X-CSRF-Token', csrfToken);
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
    .set('X-CSRF-Token', csrfToken)
    .send({ code: totp.generate() });
  expect(confirm.status).toBe(200);
  csrfToken = confirm.body.data.csrfToken as string;

  return { owner, agent, csrfToken };
}

async function createAuthenticatedCustomer(email: string) {
  const password = 'CustMonPass!2026';
  const user = await prisma.user.create({
    data: {
      fullName: `Customer ${email}`,
      email,
      passwordHash: await hashPassword(password),
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });

  const agent = request.agent(app);
  let csrfToken = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;

  const loginRes = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrfToken)
    .send({ email, password });
  expect(loginRes.status).toBe(200);
  csrfToken = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;

  return { user, agent, csrfToken };
}

let nextSeedIpSuffix = 10;

async function seedServer(params: {
  userId: string;
  orderNumber: string;
  hostname: string;
  status?: ServerStatus;
  bandwidthLimitGB?: number;
  periodStart?: Date;
  periodEnd?: Date;
}) {
  const now = new Date();
  const periodStart = params.periodStart ?? new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const periodEnd = params.periodEnd ?? new Date(now.getTime() + 27 * 24 * 60 * 60 * 1000);

  const provider =
    (await prisma.provider.findFirst({ where: { name: 'Test Mon Cloud' } })) ??
    (await prisma.provider.create({
      data: {
        name: 'Test Mon Cloud',
        providerType: 'CLOUD_IAAS',
        availableRegions: ['in-mumbai-1'],
        supportedProductTypes: [ProductType.LINUX],
      },
    }));

  const os =
    (await prisma.operatingSystem.findUnique({ where: { slug: 'mon-test-ubuntu' } })) ??
    (await prisma.operatingSystem.create({
      data: {
        name: 'Ubuntu 24.04 Mon Test',
        slug: 'mon-test-ubuntu',
        version: '24.04',
        family: OsFamily.LINUX,
        architecture: 'x86_64',
      },
    }));

  const plan =
    (await prisma.plan.findUnique({ where: { slug: 'mon-test-plan' } })) ??
    (await prisma.plan.create({
      data: {
        name: 'Mon Test VPS Plan',
        slug: 'mon-test-plan',
        productType: ProductType.LINUX,
        cpuCores: 2,
        ramMB: 4096,
        storageGB: 80,
        storageType: StorageType.NVME,
        bandwidthLimitGB: params.bandwidthLimitGB ?? 1000,
        networkSpeedMbps: 1000,
        availabilityStatus: PlanAvailabilityStatus.AVAILABLE,
      },
    }));

  const order = await prisma.order.create({
    data: {
      orderNumber: params.orderNumber,
      userId: params.userId,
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
          planSnapshot: { name: plan.name, slug: plan.slug },
          operatingSystemSnapshot: { name: os.name, slug: os.slug },
        },
      },
    },
    include: { items: true },
  });

  const sub = await prisma.subscription.create({
    data: {
      userId: params.userId,
      orderItemId: order.items[0]!.id,
      unitIndex: 1,
      planId: plan.id,
      billingCycle: BillingCycle.MONTHLY,
      renewalPricePaise: 99900,
      currency: 'INR',
      status:
        params.status === ServerStatus.SUSPENDED
          ? SubscriptionStatus.SUSPENDED
          : params.status === ServerStatus.TERMINATED
            ? SubscriptionStatus.CANCELLED
            : SubscriptionStatus.ACTIVE,
      startDate: periodStart,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      nextRenewalDate: periodEnd,
    },
  });

  return prisma.server.create({
    data: {
      userId: params.userId,
      subscriptionId: sub.id,
      providerId: provider.id,
      operatingSystemId: os.id,
      displayName: params.hostname,
      hostname: params.hostname,
      region: 'in-mumbai-1',
      providerServerId: `ext-${params.hostname}`,
      ipv4Address: `198.51.100.${(nextSeedIpSuffix++) % 240 + 10}`,
      connectionPort: 22,
      connectionProtocol: ConnectionProtocol.SSH,
      authenticationMethod: VpsAuthenticationMethod.PASSWORD,
      cpuCores: 2,
      ramMB: 4096,
      storageGB: 80,
      storageType: StorageType.NVME,
      bandwidthLimitGB: params.bandwidthLimitGB ?? 1000,
      networkSpeedMbps: 1000,
      status: params.status ?? ServerStatus.ACTIVE,
      monitoringStatus: MonitoringStatus.NOT_CONFIGURED,
      provisionedAt: periodStart,
    },
  });
}

describe('Phase 10 VPS Analytics, Infrastructure Monitoring & Alerts Integration Tests', () => {
  beforeEach(async () => {
    await cleanTestDb();
  });

  afterAll(async () => {
    await cleanTestDb();
    await disconnectPrisma();
  });

  it('enforces owner RBAC, MFA/CSRF guards, lifecycle enablement rules, token rotation & revocation', async () => {
    const ownerAuth = await createAuthenticatedOwner();
    const custAuth = await createAuthenticatedCustomer('cust1@rajbull.test');
    const activeServer = await seedServer({
      userId: custAuth.user.id,
      orderNumber: 'ORD-MON-101',
      hostname: 'active-mon-1.rajbull.test',
    });
    const pendingServer = await seedServer({
      userId: custAuth.user.id,
      orderNumber: 'ORD-MON-102',
      hostname: 'pending-mon-2.rajbull.test',
      status: ServerStatus.PENDING,
    });

    // Customer blocked on owner routes
    const custTryAdmin = await custAuth.agent
      .post(`/api/admin/servers/${activeServer.id}/monitoring/enable`)
      .set('X-CSRF-Token', custAuth.csrfToken)
      .send({});
    expect([401, 403]).toContain(custTryAdmin.status);

    // Owner without CSRF blocked
    const noCsrf = await ownerAuth.agent
      .post(`/api/admin/servers/${activeServer.id}/monitoring/enable`)
      .send({});
    expect(noCsrf.status).toBe(403);

    // Cannot enable monitoring on non-ACTIVE server
    const pendingEnable = await ownerAuth.agent
      .post(`/api/admin/servers/${pendingServer.id}/monitoring/enable`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({});
    expect(pendingEnable.status).toBe(409);

    // Unconfigured server reads explicitly NOT_CONFIGURED with null metrics
    const unconfiguredCustomer = await custAuth.agent
      .get(`/api/customer/servers/${activeServer.id}/monitoring/latest`);
    expect(unconfiguredCustomer.status).toBe(200);
    expect(unconfiguredCustomer.body.data.monitoringState).toBe('NOT_CONFIGURED');
    expect(unconfiguredCustomer.body.data.metrics).toBeNull();

    // Enable monitoring -> returns plaintext token ONCE, config omits secretHash
    const enableRes = await ownerAuth.agent
      .post(`/api/admin/servers/${activeServer.id}/monitoring/enable`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({ reportingIntervalSeconds: 60, staleThresholdSeconds: 300, unreachableThresholdSeconds: 900 });
    expect(enableRes.status).toBe(200);
    const firstToken = enableRes.body.data.monitoringToken as string;
    expect(firstToken).toMatch(/^mon_[a-f0-9]+\./);
    expect(enableRes.body.data.config.monitoringState).toBe('WAITING_FOR_FIRST_REPORT');

    const cfgRes = await ownerAuth.agent
      .get(`/api/admin/servers/${activeServer.id}/monitoring/config`);
    expect(cfgRes.status).toBe(200);
    expect(JSON.stringify(cfgRes.body)).not.toContain(firstToken);
    expect(JSON.stringify(cfgRes.body)).not.toContain('secretHash');

    // Rotate token -> old token immediately rejected 401, new token accepted
    const rotateRes = await ownerAuth.agent
      .post(`/api/admin/servers/${activeServer.id}/monitoring/rotate-token`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({ reason: 'routine_security_rotation' });
    expect(rotateRes.status).toBe(200);
    const secondToken = rotateRes.body.data.monitoringToken as string;
    expect(secondToken).not.toBe(firstToken);

    const payload = {
      reportId: 'rep-rot-1',
      observedAt: new Date().toISOString(),
      cpuUsagePercent: 22.4,
      memoryUsedBytes: 1_000_000_000,
      memoryTotalBytes: 4_000_000_000,
      diskUsedBytes: 20_000_000_000,
      diskTotalBytes: 80_000_000_000,
      networkRxBytes: 1000,
      networkTxBytes: 500,
    };

    const oldReject = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${firstToken}`)
      .send(payload);
    expect(oldReject.status).toBe(401);
    expect(oldReject.body.code).toBe('MONITORING_CREDENTIAL_REVOKED');

    const newAccept = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${secondToken}`)
      .send(payload);
    expect(newAccept.status).toBe(202);
    expect(newAccept.body.data.monitoringState).toBe('HEALTHY');

    // Disable monitoring revokes credential and retains historical metrics
    const disableRes = await ownerAuth.agent
      .post(`/api/admin/servers/${activeServer.id}/monitoring/disable`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({ reason: 'maintenance_window' });
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.data.config.monitoringState).toBe('DISABLED');

    const disabledIngest = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ ...payload, reportId: 'rep-rot-2' });
    expect(disabledIngest.status).toBe(401);

    const preservedHistory = await custAuth.agent
      .get(`/api/customer/servers/${activeServer.id}/monitoring/metrics?range=24h&resolution=raw`);
    expect(preservedHistory.status).toBe(200);
    expect(preservedHistory.body.data.points).toHaveLength(1);
  });

  it('validates ingestion idempotency, out-of-order samples, cumulative reboot deltas, timestamps, size limits & rate limiting', async () => {
    const ownerAuth = await createAuthenticatedOwner();
    const custAuth = await createAuthenticatedCustomer('cust2@rajbull.test');
    const server = await seedServer({
      userId: custAuth.user.id,
      orderNumber: 'ORD-MON-201',
      hostname: 'ingest-mon.rajbull.test',
      bandwidthLimitGB: 1000,
    });

    const enableRes = await ownerAuth.agent
      .post(`/api/admin/servers/${server.id}/monitoring/enable`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({});
    const token = enableRes.body.data.monitoringToken as string;

    const t0 = new Date(Date.now() - 180_000).toISOString();
    const t1 = new Date(Date.now() - 120_000).toISOString();
    const t2 = new Date(Date.now() - 60_000).toISOString();
    const tBackfill = new Date(Date.now() - 150_000).toISOString();

    const s0 = {
      reportId: 'r-001',
      observedAt: t0,
      bootId: 'boot-a',
      cpuUsagePercent: 18.2,
      memoryUsedBytes: 1_000_000_000,
      memoryTotalBytes: 4_000_000_000,
      diskUsedBytes: 10_000_000_000,
      diskTotalBytes: 80_000_000_000,
      networkRxBytes: 500_000,
      networkTxBytes: 250_000,
      uptimeSeconds: 100,
    };

    const res0 = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .send(s0);
    expect(res0.status).toBe(202);
    expect(res0.body.data.deltas).toMatchObject({ networkRxDeltaBytes: '0', networkTxDeltaBytes: '0' });

    // Idempotent replay with same reportId + same payload returns 200
    const replay = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .send(s0);
    expect(replay.status).toBe(200);
    expect(replay.body.data.deduplicated).toBe(true);

    // Same reportId + mutated payload rejected 409 conflict
    const conflict = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...s0, cpuUsagePercent: 99.0 });
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    // Incremental report in same bootId
    const res1 = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...s0,
        reportId: 'r-002',
        observedAt: t1,
        cpuUsagePercent: 45.0,
        networkRxBytes: 1_500_000,
        networkTxBytes: 750_000,
      });
    expect(res1.status).toBe(202);
    expect(res1.body.data.deltas).toMatchObject({
      networkRxDeltaBytes: '1000000',
      networkTxDeltaBytes: '500000',
      rebootDetected: false,
    });

    // Reboot with new bootId resets counter cleanly and attributes full new counter
    const res2 = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...s0,
        reportId: 'r-003',
        observedAt: t2,
        bootId: 'boot-b',
        cpuUsagePercent: 30.0,
        networkRxBytes: 200_000,
        networkTxBytes: 100_000,
      });
    expect(res2.status).toBe(202);
    expect(res2.body.data.deltas).toMatchObject({
      networkRxDeltaBytes: '200000',
      networkTxDeltaBytes: '100000',
      rebootDetected: true,
    });

    // Out-of-order delayed backfill stored without regressing latestObservedAt
    const backfillRes = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...s0,
        reportId: 'r-backfill',
        observedAt: tBackfill,
        cpuUsagePercent: 77.7,
        networkRxBytes: 900_000,
        networkTxBytes: 400_000,
      });
    expect(backfillRes.status).toBe(202);
    expect(backfillRes.body.data.outOfOrderBackfill).toBe(true);

    const latestRes = await custAuth.agent
      .get(`/api/customer/servers/${server.id}/monitoring/latest`);
    expect(latestRes.status).toBe(200);
    expect(latestRes.body.data.metrics.cpuUsagePercent).toBe(30);

    // Future drift rejected
    const futureRes = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...s0,
        reportId: 'r-future',
        observedAt: new Date(Date.now() + 900_000).toISOString(),
      });
    expect(futureRes.status).toBe(400);
    expect(futureRes.body.code).toBe('METRIC_TIMESTAMP_IN_FUTURE');

    // Old timestamp (> 7 days) rejected
    const oldRes = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...s0,
        reportId: 'r-old',
        observedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
      });
    expect(oldRes.status).toBe(400);
    expect(oldRes.body.code).toBe('METRIC_TIMESTAMP_TOO_OLD');

    // Oversized body > 8KB rejected with 413
    const oversized = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ ...s0, reportId: 'r-huge', pad: 'x'.repeat(12_000) }));
    expect(oversized.status).toBe(413);
    expect(oversized.body.code).toBe('PAYLOAD_TOO_LARGE');

    // Rate limiting triggers 429 with Retry-After header after 15 per-minute credential limit
    clearRateLimitersForTest();
    let got429 = false;
    for (let i = 0; i < 18; i++) {
      const r = await request(app)
        .post('/api/monitoring/metrics')
        .set('Authorization', `Bearer ${token}`)
        .send(s0);
      if (r.status === 429) {
        got429 = true;
        expect(r.headers['retry-after']).toBeDefined();
        break;
      }
    }
    expect(got429).toBe(true);
  });

  it('enforces alert thresholds, consecutive breaches, escalation, hysteresis recovery, connectivity sweep & ownership isolation', async () => {
    const ownerAuth = await createAuthenticatedOwner();
    const cust1 = await createAuthenticatedCustomer('owner1@rajbull.test');
    const cust2 = await createAuthenticatedCustomer('owner2@rajbull.test');

    const srv1 = await seedServer({
      userId: cust1.user.id,
      orderNumber: 'ORD-ALR-1',
      hostname: 'alr-srv-1.rajbull.test',
      bandwidthLimitGB: 10, // 10_000_000_000 bytes allowance
    });
    const srvOther = await seedServer({
      userId: cust2.user.id,
      orderNumber: 'ORD-ALR-2',
      hostname: 'alr-srv-2.rajbull.test',
    });

    const enableRes = await ownerAuth.agent
      .post(`/api/admin/servers/${srv1.id}/monitoring/enable`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({
        staleThresholdSeconds: 300,
        unreachableThresholdSeconds: 900,
      });
    const token = enableRes.body.data.monitoringToken as string;

    const sendSample = async (idx: number, overrides: Record<string, unknown>) => {
      clearRateLimitersForTest();
      return request(app)
        .post('/api/monitoring/metrics')
        .set('Authorization', `Bearer ${token}`)
        .send({
          reportId: `alr-rep-${idx}`,
          observedAt: new Date(Date.now() - (20 - idx) * 10_000).toISOString(),
          bootId: 'boot-alr',
          cpuUsagePercent: 20,
          memoryUsedBytes: 1_000_000_000,
          memoryTotalBytes: 4_000_000_000,
          diskUsedBytes: 10_000_000_000,
          diskTotalBytes: 80_000_000_000,
          networkRxBytes: idx * 1000,
          networkTxBytes: idx * 500,
          ...overrides,
        });
    };

    // Single CPU spike does NOT fire alert (requires 3 consecutive samples)
    await sendSample(1, { cpuUsagePercent: 90 });
    await sendSample(2, { cpuUsagePercent: 89 });
    let openAlerts = await prisma.serverMonitoringAlert.findMany({
      where: { serverId: srv1.id, alertType: MonitoringAlertType.HIGH_CPU },
    });
    expect(openAlerts).toHaveLength(0);

    // 3rd consecutive breach triggers WARNING alert
    await sendSample(3, { cpuUsagePercent: 88 });
    openAlerts = await prisma.serverMonitoringAlert.findMany({
      where: { serverId: srv1.id, alertType: MonitoringAlertType.HIGH_CPU },
    });
    expect(openAlerts).toHaveLength(1);
    expect(openAlerts[0]?.severity).toBe(MonitoringAlertSeverity.WARNING);

    // Customer cannot acknowledge alert
    const custAck = await cust1.agent
      .post(`/api/admin/monitoring/alerts/${openAlerts[0]!.id}/acknowledge`)
      .set('X-CSRF-Token', cust1.csrfToken)
      .send({ note: 'nope' });
    expect([401, 403]).toContain(custAck.status);

    // Owner acknowledges alert
    const ownerAck = await ownerAuth.agent
      .post(`/api/admin/monitoring/alerts/${openAlerts[0]!.id}/acknowledge`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({ note: 'Investigating workload' });
    expect(ownerAck.status).toBe(200);
    expect(ownerAck.body.data.alert.status).toBe(MonitoringAlertStatus.ACKNOWLEDGED);

    // Escalate WARNING -> CRITICAL reopens alert without creating duplicate row
    await sendSample(4, { cpuUsagePercent: 97.5 });
    openAlerts = await prisma.serverMonitoringAlert.findMany({
      where: { serverId: srv1.id, alertType: MonitoringAlertType.HIGH_CPU },
    });
    expect(openAlerts).toHaveLength(1);
    expect(openAlerts[0]?.severity).toBe(MonitoringAlertSeverity.CRITICAL);
    expect(openAlerts[0]?.status).toBe(MonitoringAlertStatus.OPEN);

    // Hysteresis: 82% does NOT resolve WARNING threshold (85 - 5 = 80%)
    await sendSample(5, { cpuUsagePercent: 82 });
    const stillOpen = await prisma.serverMonitoringAlert.findFirst({
      where: { serverId: srv1.id, alertType: MonitoringAlertType.HIGH_CPU },
    });
    expect(stillOpen?.status).toBe(MonitoringAlertStatus.OPEN);

    // Recovery (< 80%) resolves HIGH_CPU automatically
    await sendSample(6, { cpuUsagePercent: 50 });
    const resolvedCpu = await prisma.serverMonitoringAlert.findFirst({
      where: { serverId: srv1.id, alertType: MonitoringAlertType.HIGH_CPU },
    });
    expect(resolvedCpu?.status).toBe(MonitoringAlertStatus.RESOLVED);
    expect(resolvedCpu?.resolvedAt).not.toBeNull();

    // Bandwidth crossing 80% triggers BANDWIDTH_WARNING; crossing 100% triggers BANDWIDTH_EXCEEDED
    await sendSample(7, {
      networkRxBytes: 8_500_000_000,
      networkTxBytes: 100_000_000,
    });
    const bwWarn = await prisma.serverMonitoringAlert.findFirst({
      where: {
        serverId: srv1.id,
        alertType: MonitoringAlertType.BANDWIDTH_WARNING,
        status: MonitoringAlertStatus.OPEN,
      },
    });
    expect(bwWarn).not.toBeNull();

    await sendSample(8, {
      networkRxBytes: 10_500_000_000,
      networkTxBytes: 200_000_000,
    });
    const bwCrit = await prisma.serverMonitoringAlert.findFirst({
      where: {
        serverId: srv1.id,
        alertType: MonitoringAlertType.BANDWIDTH_EXCEEDED,
        status: MonitoringAlertStatus.OPEN,
      },
    });
    expect(bwCrit).not.toBeNull();

    // Cross-customer isolation & secret stripping check
    const crossRead = await cust2.agent
      .get(`/api/customer/servers/${srv1.id}/monitoring`);
    expect(crossRead.status).toBe(404);

    const custDetailRes = await cust1.agent
      .get(`/api/customer/servers/${srv1.id}/monitoring/latest`);
    expect(custDetailRes.status).toBe(200);
    expect(JSON.stringify(custDetailRes.body)).not.toContain('providerId');
    expect(JSON.stringify(custDetailRes.body)).not.toContain('Test Mon Cloud');
    expect(JSON.stringify(custDetailRes.body)).not.toContain('credentialIdentifier');

    // Connectivity sweep: +400s -> STALE; +1000s -> UNREACHABLE
    await runConnectivityAndAlertSweep(new Date(Date.now() + 400_000));
    const staleCfg = await prisma.monitoringConfiguration.findUnique({ where: { serverId: srv1.id } });
    expect(staleCfg?.monitoringState).toBe(MonitoringHealthState.STALE);

    await runConnectivityAndAlertSweep(new Date(Date.now() + 1_000_000));
    const unreachCfg = await prisma.monitoringConfiguration.findUnique({ where: { serverId: srv1.id } });
    expect(unreachCfg?.monitoringState).toBe(MonitoringHealthState.UNREACHABLE);

    // Owner monitoring overview averages utilization ONLY over sampled servers (ignores unconfigured srvOther)
    const overviewRes = await ownerAuth.agent
      .get('/api/admin/monitoring/overview');
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.overview.utilizationAverages.sampledMonitoredServers).toBe(1);
    expect(overviewRes.body.data.overview.fleetCounts.countsByState.NOT_CONFIGURED).toBe(1);

    const providersRes = await ownerAuth.agent
      .get('/api/admin/monitoring/providers');
    expect(providersRes.status).toBe(200);
    expect(providersRes.body.data.summary.providers[0].upstreamAdapterStatus).toBe('NOT_SUPPORTED');
    expect(providersRes.body.data.summary.providers[0].managedNonTerminatedServers).toBe(2);

    expect(srvOther.id).toBeDefined();
  });

  it('blocks suspended ingestion, revokes credentials on termination, rolls up aggregates before retention pruning & coordinates job leases', async () => {
    const ownerAuth = await createAuthenticatedOwner();
    const cust = await createAuthenticatedCustomer('lifecycle@rajbull.test');

    const activeSrv = await seedServer({
      userId: cust.user.id,
      orderNumber: 'ORD-LIFE-1',
      hostname: 'life-1.rajbull.test',
    });
    const suspSrv = await seedServer({
      userId: cust.user.id,
      orderNumber: 'ORD-LIFE-2',
      hostname: 'life-susp.rajbull.test',
      status: ServerStatus.SUSPENDED,
    });

    const en = await ownerAuth.agent
      .post(`/api/admin/servers/${activeSrv.id}/monitoring/enable`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({});
    const token = en.body.data.monitoringToken as string;

    // Seed old raw metric (9 days ago directly in DB to simulate aging beyond 7d retention) & recent metric
    const oldDate = new Date(Date.now() - 9 * 24 * 60 * 60 * 1000);
    const recentDate = new Date(Date.now() - 10 * 60 * 1000);
    await prisma.serverMetric.createMany({
      data: [
        {
          serverId: activeSrv.id,
          reportId: 'old-raw-1',
          requestHash: createHmac('sha256', 'x').update('1').digest('hex'),
          observedAt: oldDate,
          receivedAt: oldDate,
          recordedAt: oldDate,
          cpuUsagePercent: 60,
          ramUsedMB: 2048,
          memoryUsedBytes: 2_147_483_648n,
          memoryTotalBytes: 4_294_967_296n,
          diskUsedBytes: 20_000_000_000n,
          diskTotalBytes: 80_000_000_000n,
          networkReceivedBytes: 1000n,
          networkTransmittedBytes: 500n,
          networkRxDeltaBytes: 1000n,
          networkTxDeltaBytes: 500n,
        },
        {
          serverId: activeSrv.id,
          reportId: 'recent-raw-1',
          requestHash: createHmac('sha256', 'x').update('2').digest('hex'),
          observedAt: recentDate,
          receivedAt: recentDate,
          recordedAt: recentDate,
          cpuUsagePercent: 40,
          ramUsedMB: 1024,
          memoryUsedBytes: 1_073_741_824n,
          memoryTotalBytes: 4_294_967_296n,
          diskUsedBytes: 20_000_000_000n,
          diskTotalBytes: 80_000_000_000n,
          networkReceivedBytes: 3000n,
          networkTransmittedBytes: 1500n,
          networkRxDeltaBytes: 2000n,
          networkTxDeltaBytes: 1000n,
        },
      ],
    });

    await aggregateFiveMinuteMetrics({
      since: new Date(oldDate.getTime() - 3600_000),
      until: new Date(),
    });
    await aggregateHourlyMetrics({
      since: new Date(oldDate.getTime() - 3600_000),
      until: new Date(),
    });
    await aggregateDailyMetrics({
      since: new Date(oldDate.getTime() - 86_400_000),
      until: new Date(),
    });
    await cleanupExpiredMonitoringData(new Date());

    const remainingRaw = await prisma.serverMetric.findMany({ where: { serverId: activeSrv.id } });
    expect(remainingRaw).toHaveLength(1);
    expect(remainingRaw[0]?.reportId).toBe('recent-raw-1');

    const dailyAgg = await prisma.serverMetricAggregate.findMany({
      where: { serverId: activeSrv.id, interval: 'ONE_DAY' },
    });
    expect(dailyAgg.length).toBeGreaterThanOrEqual(1);

    const lease1 = await withJobLease('test_job', 60, async () => {
      const inner = await withJobLease('test_job', 60, async () => 'should-skip');
      expect(inner.executed).toBe(false);
      return 'ok';
    });
    expect(lease1.executed).toBe(true);
    expect(lease1.result).toBe('ok');

    const suspEnable = await ownerAuth.agent
      .post(`/api/admin/servers/${suspSrv.id}/monitoring/enable`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({});
    expect(suspEnable.status).toBe(409);

    const suspendRes = await ownerAuth.agent
      .patch(`/api/admin/servers/${activeSrv.id}/status`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({ status: ServerStatus.SUSPENDED, reason: 'Billing overdue test' });
    expect(suspendRes.status).toBe(200);

    const suspIngest = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .send({
        reportId: 'susp-rep-1',
        observedAt: new Date().toISOString(),
        cpuUsagePercent: 10,
        memoryUsedBytes: 1_000_000_000,
        memoryTotalBytes: 4_000_000_000,
        diskUsedBytes: 10_000_000_000,
        diskTotalBytes: 80_000_000_000,
        networkRxBytes: 5000,
        networkTxBytes: 2500,
      });
    expect(suspIngest.status).toBe(403);
    expect(suspIngest.body.code).toBe('SERVER_SUSPENDED');

    const termRes = await ownerAuth.agent
      .patch(`/api/admin/servers/${activeSrv.id}/status`)
      .set('X-CSRF-Token', ownerAuth.csrfToken)
      .send({
        status: ServerStatus.TERMINATED,
        reason: 'Customer cancelled VPS',
        infrastructureConfirmed: true,
      });
    expect(termRes.status).toBe(200);

    const activeCredCount = await prisma.monitoringCredential.count({
      where: { serverId: activeSrv.id, isActive: true },
    });
    expect(activeCredCount).toBe(0);

    const termIngest = await request(app)
      .post('/api/monitoring/metrics')
      .set('Authorization', `Bearer ${token}`)
      .send({
        reportId: 'term-rep-1',
        observedAt: new Date().toISOString(),
        cpuUsagePercent: 10,
        memoryUsedBytes: 1_000_000_000,
        memoryTotalBytes: 4_000_000_000,
        diskUsedBytes: 10_000_000_000,
        diskTotalBytes: 80_000_000_000,
        networkRxBytes: 5000,
        networkTxBytes: 2500,
      });
    expect([401, 403]).toContain(termIngest.status);
  });
});
