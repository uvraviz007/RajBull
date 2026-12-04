-- Phase 10: VPS Analytics, Infrastructure Monitoring and Alert Management Backend

-- 1. Enum types
DO $$ BEGIN
  CREATE TYPE "MonitoringSource" AS ENUM ('LIGHTWEIGHT_AGENT', 'PROVIDER_API', 'MANUAL_PROBE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "MonitoringHealthState" AS ENUM (
    'NOT_CONFIGURED',
    'WAITING_FOR_FIRST_REPORT',
    'HEALTHY',
    'STALE',
    'UNREACHABLE',
    'DISABLED',
    'ERROR'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "AggregationInterval" AS ENUM ('FIVE_MINUTES', 'ONE_HOUR', 'ONE_DAY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "MonitoringAlertType" AS ENUM (
    'HIGH_CPU',
    'HIGH_MEMORY',
    'HIGH_DISK',
    'BANDWIDTH_WARNING',
    'BANDWIDTH_EXCEEDED',
    'STALE_TELEMETRY',
    'UNREACHABLE'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "MonitoringAlertSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "MonitoringAlertStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Extend existing server_metrics non-destructively
ALTER TABLE "server_metrics"
  ADD COLUMN IF NOT EXISTS "source" "MonitoringSource" NOT NULL DEFAULT 'LIGHTWEIGHT_AGENT',
  ADD COLUMN IF NOT EXISTS "reportId" TEXT,
  ADD COLUMN IF NOT EXISTS "requestHash" TEXT,
  ADD COLUMN IF NOT EXISTS "observedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "receivedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "bootId" TEXT,
  ADD COLUMN IF NOT EXISTS "memoryTotalBytes" BIGINT,
  ADD COLUMN IF NOT EXISTS "memoryUsedBytes" BIGINT,
  ADD COLUMN IF NOT EXISTS "diskTotalBytes" BIGINT,
  ADD COLUMN IF NOT EXISTS "networkRxDeltaBytes" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "networkTxDeltaBytes" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "uptimeSeconds" BIGINT,
  ADD COLUMN IF NOT EXISTS "extraMetrics" JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS "server_metrics_serverId_reportId_key"
  ON "server_metrics"("serverId", "reportId");
CREATE INDEX IF NOT EXISTS "server_metrics_serverId_observedAt_idx"
  ON "server_metrics"("serverId", "observedAt");
CREATE INDEX IF NOT EXISTS "server_metrics_observedAt_idx"
  ON "server_metrics"("observedAt");

DO $$ BEGIN
  ALTER TABLE "server_metrics"
    ADD CONSTRAINT "server_metrics_phase10_nonnegative_check"
    CHECK (
      ("memoryTotalBytes" IS NULL OR "memoryTotalBytes" >= 0)
      AND ("memoryUsedBytes" IS NULL OR "memoryUsedBytes" >= 0)
      AND ("diskTotalBytes" IS NULL OR "diskTotalBytes" >= 0)
      AND "networkRxDeltaBytes" >= 0
      AND "networkTxDeltaBytes" >= 0
      AND ("uptimeSeconds" IS NULL OR "uptimeSeconds" >= 0)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. MonitoringConfiguration table
CREATE TABLE IF NOT EXISTS "monitoring_configurations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "serverId" UUID NOT NULL,
  "isEnabled" BOOLEAN NOT NULL DEFAULT false,
  "source" "MonitoringSource" NOT NULL DEFAULT 'LIGHTWEIGHT_AGENT',
  "monitoringState" "MonitoringHealthState" NOT NULL DEFAULT 'NOT_CONFIGURED',
  "reportingIntervalSeconds" INTEGER NOT NULL DEFAULT 60,
  "staleThresholdSeconds" INTEGER NOT NULL DEFAULT 300,
  "unreachableThresholdSeconds" INTEGER NOT NULL DEFAULT 900,
  "bandwidthLimitBytes" BIGINT,
  "latestObservedAt" TIMESTAMPTZ(6),
  "latestBootId" TEXT,
  "lastErrorMessage" TEXT,
  "lastEvaluatedAt" TIMESTAMPTZ(6),
  "lastReportedIp" INET,
  "consecutiveCpuBreaches" INTEGER NOT NULL DEFAULT 0,
  "consecutiveMemoryBreaches" INTEGER NOT NULL DEFAULT 0,
  "consecutiveDiskBreaches" INTEGER NOT NULL DEFAULT 0,
  "enabledAt" TIMESTAMPTZ(6),
  "disabledAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "monitoring_configurations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "monitoring_configurations_serverId_key"
  ON "monitoring_configurations"("serverId");
CREATE INDEX IF NOT EXISTS "monitoring_configurations_monitoringState_isEnabled_idx"
  ON "monitoring_configurations"("monitoringState", "isEnabled");
CREATE INDEX IF NOT EXISTS "monitoring_configurations_latestObservedAt_idx"
  ON "monitoring_configurations"("latestObservedAt");

DO $$ BEGIN
  ALTER TABLE "monitoring_configurations"
    ADD CONSTRAINT "monitoring_configurations_serverId_fkey"
    FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "monitoring_configurations"
    ADD CONSTRAINT "monitoring_configurations_thresholds_check"
    CHECK (
      "reportingIntervalSeconds" >= 10
      AND "staleThresholdSeconds" >= "reportingIntervalSeconds"
      AND "unreachableThresholdSeconds" >= "staleThresholdSeconds"
      AND ("bandwidthLimitBytes" IS NULL OR "bandwidthLimitBytes" > 0)
      AND "consecutiveCpuBreaches" >= 0
      AND "consecutiveMemoryBreaches" >= 0
      AND "consecutiveDiskBreaches" >= 0
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 4. MonitoringCredential table (only hashed secrets stored)
CREATE TABLE IF NOT EXISTS "monitoring_credentials" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "serverId" UUID NOT NULL,
  "credentialIdentifier" TEXT NOT NULL,
  "secretHash" TEXT NOT NULL,
  "hashAlgorithm" TEXT NOT NULL DEFAULT 'hmac-sha256-v1',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "lastUsedAt" TIMESTAMPTZ(6),
  "lastUsedIp" INET,
  "expiresAt" TIMESTAMPTZ(6),
  "revokedAt" TIMESTAMPTZ(6),
  "revokedReason" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "monitoring_credentials_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "monitoring_credentials_credentialIdentifier_key"
  ON "monitoring_credentials"("credentialIdentifier");
CREATE INDEX IF NOT EXISTS "monitoring_credentials_serverId_isActive_idx"
  ON "monitoring_credentials"("serverId", "isActive");
CREATE INDEX IF NOT EXISTS "monitoring_credentials_isActive_expiresAt_idx"
  ON "monitoring_credentials"("isActive", "expiresAt");
CREATE UNIQUE INDEX IF NOT EXISTS "monitoring_credentials_one_active_per_server_idx"
  ON "monitoring_credentials"("serverId")
  WHERE "isActive" = true AND "revokedAt" IS NULL;

DO $$ BEGIN
  ALTER TABLE "monitoring_credentials"
    ADD CONSTRAINT "monitoring_credentials_serverId_fkey"
    FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 5. ServerMetricAggregate table (5-minute, hourly, daily rollups)
CREATE TABLE IF NOT EXISTS "server_metric_aggregates" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "serverId" UUID NOT NULL,
  "interval" "AggregationInterval" NOT NULL,
  "bucketStart" TIMESTAMPTZ(6) NOT NULL,
  "sampleCount" INTEGER NOT NULL,
  "cpuAvgPercent" DECIMAL(5, 2),
  "cpuMaxPercent" DECIMAL(5, 2),
  "memoryAvgPercent" DECIMAL(5, 2),
  "memoryMaxPercent" DECIMAL(5, 2),
  "diskAvgPercent" DECIMAL(5, 2),
  "diskMaxPercent" DECIMAL(5, 2),
  "networkRxDeltaBytes" BIGINT NOT NULL DEFAULT 0,
  "networkTxDeltaBytes" BIGINT NOT NULL DEFAULT 0,
  "uptimeMaxSeconds" BIGINT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "server_metric_aggregates_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "server_metric_aggregates_serverId_interval_bucketStart_key"
  ON "server_metric_aggregates"("serverId", "interval", "bucketStart");
CREATE INDEX IF NOT EXISTS "server_metric_aggregates_serverId_interval_bucketStart_idx"
  ON "server_metric_aggregates"("serverId", "interval", "bucketStart");
CREATE INDEX IF NOT EXISTS "server_metric_aggregates_bucketStart_idx"
  ON "server_metric_aggregates"("bucketStart");

DO $$ BEGIN
  ALTER TABLE "server_metric_aggregates"
    ADD CONSTRAINT "server_metric_aggregates_serverId_fkey"
    FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "server_metric_aggregates"
    ADD CONSTRAINT "server_metric_aggregates_valid_check"
    CHECK (
      "sampleCount" > 0
      AND ("cpuAvgPercent" IS NULL OR ("cpuAvgPercent" >= 0 AND "cpuAvgPercent" <= 100))
      AND ("cpuMaxPercent" IS NULL OR ("cpuMaxPercent" >= 0 AND "cpuMaxPercent" <= 100))
      AND ("memoryAvgPercent" IS NULL OR ("memoryAvgPercent" >= 0 AND "memoryAvgPercent" <= 100))
      AND ("memoryMaxPercent" IS NULL OR ("memoryMaxPercent" >= 0 AND "memoryMaxPercent" <= 100))
      AND ("diskAvgPercent" IS NULL OR ("diskAvgPercent" >= 0 AND "diskAvgPercent" <= 100))
      AND ("diskMaxPercent" IS NULL OR ("diskMaxPercent" >= 0 AND "diskMaxPercent" <= 100))
      AND "networkRxDeltaBytes" >= 0
      AND "networkTxDeltaBytes" >= 0
      AND ("uptimeMaxSeconds" IS NULL OR "uptimeMaxSeconds" >= 0)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 6. ServerMonitoringAlert table
CREATE TABLE IF NOT EXISTS "server_monitoring_alerts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "serverId" UUID NOT NULL,
  "alertType" "MonitoringAlertType" NOT NULL,
  "severity" "MonitoringAlertSeverity" NOT NULL,
  "status" "MonitoringAlertStatus" NOT NULL DEFAULT 'OPEN',
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "metricValue" DECIMAL(14, 2),
  "thresholdValue" DECIMAL(14, 2),
  "unit" TEXT,
  "triggeredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastObservedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acknowledgedAt" TIMESTAMPTZ(6),
  "acknowledgedByUserId" UUID,
  "acknowledgementNote" TEXT,
  "resolvedAt" TIMESTAMPTZ(6),
  "resolutionReason" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "server_monitoring_alerts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "server_monitoring_alerts_serverId_status_triggeredAt_idx"
  ON "server_monitoring_alerts"("serverId", "status", "triggeredAt");
CREATE INDEX IF NOT EXISTS "server_monitoring_alerts_status_severity_triggeredAt_idx"
  ON "server_monitoring_alerts"("status", "severity", "triggeredAt");
CREATE INDEX IF NOT EXISTS "server_monitoring_alerts_alertType_status_idx"
  ON "server_monitoring_alerts"("alertType", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "server_monitoring_alerts_one_unresolved_per_type_idx"
  ON "server_monitoring_alerts"("serverId", "alertType")
  WHERE "status" IN ('OPEN', 'ACKNOWLEDGED');

DO $$ BEGIN
  ALTER TABLE "server_monitoring_alerts"
    ADD CONSTRAINT "server_monitoring_alerts_serverId_fkey"
    FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "server_monitoring_alerts"
    ADD CONSTRAINT "server_monitoring_alerts_acknowledgedByUserId_fkey"
    FOREIGN KEY ("acknowledgedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 7. BandwidthUsage table
CREATE TABLE IF NOT EXISTS "bandwidth_usages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "serverId" UUID NOT NULL,
  "subscriptionId" UUID NOT NULL,
  "periodStart" TIMESTAMPTZ(6) NOT NULL,
  "periodEnd" TIMESTAMPTZ(6) NOT NULL,
  "rxBytes" BIGINT NOT NULL DEFAULT 0,
  "txBytes" BIGINT NOT NULL DEFAULT 0,
  "totalBytes" BIGINT NOT NULL DEFAULT 0,
  "allowanceBytes" BIGINT,
  "lastSampleObservedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bandwidth_usages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "bandwidth_usages_serverId_periodStart_periodEnd_key"
  ON "bandwidth_usages"("serverId", "periodStart", "periodEnd");
CREATE INDEX IF NOT EXISTS "bandwidth_usages_subscriptionId_periodStart_idx"
  ON "bandwidth_usages"("subscriptionId", "periodStart");
CREATE INDEX IF NOT EXISTS "bandwidth_usages_serverId_periodStart_idx"
  ON "bandwidth_usages"("serverId", "periodStart");

DO $$ BEGIN
  ALTER TABLE "bandwidth_usages"
    ADD CONSTRAINT "bandwidth_usages_serverId_fkey"
    FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "bandwidth_usages"
    ADD CONSTRAINT "bandwidth_usages_subscriptionId_fkey"
    FOREIGN KEY ("subscriptionId") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "bandwidth_usages"
    ADD CONSTRAINT "bandwidth_usages_valid_check"
    CHECK (
      "periodEnd" >= "periodStart"
      AND "rxBytes" >= 0
      AND "txBytes" >= 0
      AND "totalBytes" >= 0
      AND ("allowanceBytes" IS NULL OR "allowanceBytes" > 0)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 8. BackgroundJobLease table (multi-worker PostgreSQL coordination)
CREATE TABLE IF NOT EXISTS "background_job_leases" (
  "jobName" TEXT NOT NULL,
  "holderId" TEXT NOT NULL,
  "acquiredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "lastSucceededAt" TIMESTAMPTZ(6),
  "lastFailedAt" TIMESTAMPTZ(6),
  "lastError" TEXT,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "background_job_leases_pkey" PRIMARY KEY ("jobName")
);

CREATE INDEX IF NOT EXISTS "background_job_leases_expiresAt_idx"
  ON "background_job_leases"("expiresAt");
