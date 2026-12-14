-- AlterEnum
ALTER TYPE "BillingKind" ADD VALUE 'OPEN';

-- DropIndex
DROP INDEX "Billing_kind_storeId_period_key";

-- AlterTable
ALTER TABLE "BillingItem" ADD COLUMN     "taxable" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "Billing_kind_storeId_period_idx" ON "Billing"("kind", "storeId", "period");

-- CreateIndex
CREATE INDEX "Billing_status_dueAt_idx" ON "Billing"("status", "dueAt");


-- 같은 종류 · 매장 · 기간 청구서는 한 장만 (취소한 것은 빼고)
CREATE UNIQUE INDEX "Billing_kind_storeId_period_live_key" ON "Billing"("kind", "storeId", "period") WHERE "status" <> 'CANCELED';
