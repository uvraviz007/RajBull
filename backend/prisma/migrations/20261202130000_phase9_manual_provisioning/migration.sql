-- Phase 9: Manual VPS Provisioning Backend (Non-destructive additive migration)

-- CreateEnum
CREATE TYPE "VpsAuthenticationMethod" AS ENUM ('PASSWORD', 'SSH_KEY', 'PASSWORD_AND_SSH_KEY');

-- CreateEnum
CREATE TYPE "ProvisioningAttemptOutcome" AS ENUM ('IN_PROGRESS', 'SUCCEEDED', 'FAILED');

-- AlterTable: servers
ALTER TABLE "servers"
  ADD COLUMN IF NOT EXISTS "displayName" TEXT,
  ADD COLUMN IF NOT EXISTS "storageType" "StorageType",
  ADD COLUMN IF NOT EXISTS "bandwidthLimitGB" INTEGER,
  ADD COLUMN IF NOT EXISTS "networkSpeedMbps" INTEGER,
  ADD COLUMN IF NOT EXISTS "additionalIpv4Addresses" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "additionalIpv6Addresses" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "authenticationMethod" "VpsAuthenticationMethod" NOT NULL DEFAULT 'PASSWORD',
  ADD COLUMN IF NOT EXISTS "internalNotes" TEXT,
  ADD COLUMN IF NOT EXISTS "providerCostPaise" INTEGER;

ALTER TABLE "servers"
  ADD CONSTRAINT "servers_optional_positive_metrics_check"
  CHECK (
    ("bandwidthLimitGB" IS NULL OR "bandwidthLimitGB" > 0)
    AND ("networkSpeedMbps" IS NULL OR "networkSpeedMbps" > 0)
    AND ("providerCostPaise" IS NULL OR "providerCostPaise" >= 0)
  );

-- CreateIndex: servers region and active uniqueness safeguards
CREATE INDEX IF NOT EXISTS "servers_region_idx" ON "servers"("region");

CREATE UNIQUE INDEX IF NOT EXISTS "servers_active_ipv4_unique_idx"
  ON "servers"("ipv4Address")
  WHERE "ipv4Address" IS NOT NULL AND "status" <> 'TERMINATED';

CREATE UNIQUE INDEX IF NOT EXISTS "servers_active_ipv6_unique_idx"
  ON "servers"("ipv6Address")
  WHERE "ipv6Address" IS NOT NULL AND "status" <> 'TERMINATED';

CREATE UNIQUE INDEX IF NOT EXISTS "servers_active_provider_ref_unique_idx"
  ON "servers"("providerId", "providerServerId")
  WHERE "providerId" IS NOT NULL AND "providerServerId" IS NOT NULL AND "status" <> 'TERMINATED';

-- AlterTable: server_credentials
ALTER TABLE "server_credentials"
  ALTER COLUMN "encryptedCredential" DROP NOT NULL,
  ALTER COLUMN "encryptionNonce" DROP NOT NULL,
  ALTER COLUMN "authenticationTag" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "authenticationMethod" "VpsAuthenticationMethod" NOT NULL DEFAULT 'PASSWORD',
  ADD COLUMN IF NOT EXISTS "sshPublicKey" TEXT,
  ADD COLUMN IF NOT EXISTS "isOneTime" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "revealedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "revealCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "createdByUserId" UUID,
  ADD COLUMN IF NOT EXISTS "lastRotatedByUserId" UUID;

ALTER TABLE "server_credentials"
  ADD CONSTRAINT "server_credentials_valid_payload_check"
  CHECK (
    "revealCount" >= 0
    AND (
      "revealedAt" IS NOT NULL
      OR ("authenticationMethod" = 'SSH_KEY' AND "sshPublicKey" IS NOT NULL)
      OR (
        "encryptedCredential" IS NOT NULL
        AND "encryptionNonce" IS NOT NULL
        AND "authenticationTag" IS NOT NULL
      )
    )
  );

CREATE INDEX IF NOT EXISTS "server_credentials_revealedAt_idx" ON "server_credentials"("revealedAt");

ALTER TABLE "server_credentials"
  ADD CONSTRAINT "server_credentials_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "server_credentials"
  ADD CONSTRAINT "server_credentials_lastRotatedByUserId_fkey"
  FOREIGN KEY ("lastRotatedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: provisioning_attempts
CREATE TABLE IF NOT EXISTS "provisioning_attempts" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "actorUserId" UUID,
  "attemptNumber" INTEGER NOT NULL,
  "outcome" "ProvisioningAttemptOutcome" NOT NULL,
  "failureCode" TEXT,
  "failureReason" TEXT,
  "notes" TEXT,
  "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "provisioning_attempts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "provisioning_attempts_positive_attempt_check" CHECK ("attemptNumber" > 0)
);

CREATE INDEX IF NOT EXISTS "provisioning_attempts_orderId_createdAt_idx"
  ON "provisioning_attempts"("orderId", "createdAt");
CREATE INDEX IF NOT EXISTS "provisioning_attempts_orderId_attemptNumber_idx"
  ON "provisioning_attempts"("orderId", "attemptNumber");

ALTER TABLE "provisioning_attempts"
  ADD CONSTRAINT "provisioning_attempts_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "provisioning_attempts"
  ADD CONSTRAINT "provisioning_attempts_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: provisioning_idempotency_records
CREATE TABLE IF NOT EXISTS "provisioning_idempotency_records" (
  "id" UUID NOT NULL,
  "actorUserId" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "responseStatus" INTEGER NOT NULL DEFAULT 200,
  "responseBody" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "provisioning_idempotency_records_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "provisioning_idempotency_records_actorUserId_idempotencyKey_key"
  ON "provisioning_idempotency_records"("actorUserId", "idempotencyKey");
CREATE INDEX IF NOT EXISTS "provisioning_idempotency_records_orderId_createdAt_idx"
  ON "provisioning_idempotency_records"("orderId", "createdAt");

ALTER TABLE "provisioning_idempotency_records"
  ADD CONSTRAINT "provisioning_idempotency_records_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable: server_status_history
CREATE TABLE IF NOT EXISTS "server_status_history" (
  "id" UUID NOT NULL,
  "serverId" UUID NOT NULL,
  "actorUserId" UUID,
  "previousStatus" "ServerStatus" NOT NULL,
  "newStatus" "ServerStatus" NOT NULL,
  "reason" TEXT NOT NULL,
  "infrastructureConfirmed" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "server_status_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "server_status_history_serverId_createdAt_idx"
  ON "server_status_history"("serverId", "createdAt");

ALTER TABLE "server_status_history"
  ADD CONSTRAINT "server_status_history_serverId_fkey"
  FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "server_status_history"
  ADD CONSTRAINT "server_status_history_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
