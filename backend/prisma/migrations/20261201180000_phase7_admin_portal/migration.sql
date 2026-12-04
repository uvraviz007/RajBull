-- AlterTable
ALTER TABLE "providers"
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "supportedProductTypes" "ProductType"[] NOT NULL DEFAULT ARRAY[]::"ProductType"[],
  ADD COLUMN IF NOT EXISTS "availableRegions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "contactEmail" TEXT,
  ADD COLUMN IF NOT EXISTS "contactPhone" TEXT,
  ADD COLUMN IF NOT EXISTS "internalNotes" TEXT;

-- AlterTable
ALTER TABLE "audit_logs"
  ADD COLUMN IF NOT EXISTS "requestId" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "platform_settings" (
  "id" UUID NOT NULL,
  "key" TEXT NOT NULL DEFAULT 'default',
  "businessDisplayName" TEXT,
  "publicContactEmail" TEXT,
  "publicContactPhone" TEXT,
  "businessAddress" TEXT,
  "defaultDisplayTimezone" TEXT,
  "publicWebsiteUrl" TEXT,
  "updatedByUserId" UUID,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "platform_settings_key_key" ON "platform_settings"("key");
CREATE INDEX IF NOT EXISTS "users_role_createdAt_idx" ON "users"("role", "createdAt");
CREATE INDEX IF NOT EXISTS "users_emailVerifiedAt_idx" ON "users"("emailVerifiedAt");
CREATE INDEX IF NOT EXISTS "orders_createdAt_idx" ON "orders"("createdAt");
CREATE INDEX IF NOT EXISTS "payments_status_capturedAt_idx" ON "payments"("status", "capturedAt");
CREATE INDEX IF NOT EXISTS "servers_status_createdAt_idx" ON "servers"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "invoices_status_createdAt_idx" ON "invoices"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "audit_logs_requestId_idx" ON "audit_logs"("requestId");
CREATE INDEX IF NOT EXISTS "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'platform_settings_updatedByUserId_fkey'
  ) THEN
    ALTER TABLE "platform_settings"
      ADD CONSTRAINT "platform_settings_updatedByUserId_fkey"
      FOREIGN KEY ("updatedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
