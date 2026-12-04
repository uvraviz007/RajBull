-- AlterTable
ALTER TABLE "payment_webhook_events" ADD COLUMN IF NOT EXISTS "errorMessage" TEXT,
ADD COLUMN IF NOT EXISTS "providerOrderId" TEXT,
ADD COLUMN IF NOT EXISTS "providerPaymentId" TEXT;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "authorizedAt" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "capturedAt" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "failureCode" TEXT,
ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT,
ADD COLUMN IF NOT EXISTS "needsReconciliation" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "receipt" VARCHAR(40),
ADD COLUMN IF NOT EXISTS "reconciliationNote" TEXT,
ADD COLUMN IF NOT EXISTS "userId" UUID NOT NULL,
ADD COLUMN IF NOT EXISTS "verifiedAmountPaise" INTEGER,
ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMPTZ(6);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "invoices_orderId_key" ON "invoices"("orderId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "payment_webhook_events_providerOrderId_idx" ON "payment_webhook_events"("providerOrderId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "payment_webhook_events_providerPaymentId_idx" ON "payment_webhook_events"("providerPaymentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "payments_userId_status_createdAt_idx" ON "payments"("userId", "status", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "payments_status_createdAt_idx" ON "payments"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "payments_userId_idempotencyKey_key" ON "payments"("userId", "idempotencyKey");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payments_userId_fkey'
  ) THEN
    ALTER TABLE "payments" ADD CONSTRAINT "payments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Defensive financial integrity constraints
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payments_verified_amount_nonnegative_check'
  ) THEN
    ALTER TABLE "payments" ADD CONSTRAINT "payments_verified_amount_nonnegative_check" CHECK ("verifiedAmountPaise" IS NULL OR "verifiedAmountPaise" >= 0);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payments_currency_inr_check'
  ) THEN
    ALTER TABLE "payments" ADD CONSTRAINT "payments_currency_inr_check" CHECK ("currency" = 'INR');
  END IF;
END $$;

-- Enforce at most one primary (non-reconciliation) captured payment per order
CREATE UNIQUE INDEX IF NOT EXISTS "payments_single_primary_captured_per_order_idx"
  ON "payments" ("orderId")
  WHERE ("status" = 'CAPTURED' AND "needsReconciliation" = false);
