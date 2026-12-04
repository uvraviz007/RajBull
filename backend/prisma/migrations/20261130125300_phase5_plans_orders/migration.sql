-- CreateEnum
CREATE TYPE "PlanAvailabilityStatus" AS ENUM ('AVAILABLE', 'LIMITED', 'OUT_OF_STOCK', 'COMING_SOON');

-- AlterEnum
ALTER TYPE "BillingCycle" ADD VALUE 'HALF_YEARLY';

-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'PROVISIONING';
ALTER TYPE "OrderStatus" ADD VALUE 'ACTIVE';

-- DropIndex
DROP INDEX "plans_productType_isActive_displayOrder_idx";

-- AlterTable
ALTER TABLE "operating_systems" ADD COLUMN     "priceModifierPaise" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "discountPaise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "hostname" TEXT,
ADD COLUMN     "osPricePaise" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "taxRateBps" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "plan_prices" ADD COLUMN     "discountPaise" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "plans" ADD COLUMN     "availabilityStatus" "PlanAvailabilityStatus" NOT NULL DEFAULT 'AVAILABLE',
ADD COLUMN     "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "ipv4Count" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "isFeatured" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "orders_userId_idempotencyKey_key" ON "orders"("userId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "plans_productType_isActive_isFeatured_availabilityStatus_di_idx" ON "plans"("productType", "isActive", "isFeatured", "availabilityStatus", "displayOrder");

-- Phase 5 Security & Monetary Integrity Constraints
ALTER TABLE "plans" ADD CONSTRAINT "plans_ipv4_count_check" CHECK ("ipv4Count" > 0);
ALTER TABLE "plan_prices" ADD CONSTRAINT "plan_prices_discount_check" CHECK ("discountPaise" >= 0 AND "discountPaise" <= "amountPaise");
ALTER TABLE "operating_systems" ADD CONSTRAINT "operating_systems_price_modifier_check" CHECK ("priceModifierPaise" >= 0);
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_extra_amounts_check" CHECK ("osPricePaise" >= 0 AND "discountPaise" >= 0);
ALTER TABLE "orders" ADD CONSTRAINT "orders_tax_rate_bps_check" CHECK ("taxRateBps" >= 0);
