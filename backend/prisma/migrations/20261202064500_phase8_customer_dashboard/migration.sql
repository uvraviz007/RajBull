-- AlterTable
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "phoneNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "companyName" TEXT;

-- AlterTable
ALTER TABLE "sessions"
  ADD COLUMN IF NOT EXISTS "userAgent" TEXT,
  ADD COLUMN IF NOT EXISTS "ipAddress" INET;

-- AlterTable
ALTER TABLE "servers"
  ADD COLUMN IF NOT EXISTS "region" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sessions_userId_revokedAt_expiresAt_idx" ON "sessions"("userId", "revokedAt", "expiresAt");
CREATE INDEX IF NOT EXISTS "subscriptions_userId_createdAt_idx" ON "subscriptions"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "servers_userId_createdAt_idx" ON "servers"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "invoices_userId_status_createdAt_idx" ON "invoices"("userId", "status", "createdAt");
