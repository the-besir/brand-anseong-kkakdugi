-- 본사 비용
-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "memo" TEXT,
    "fixed" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Expense_period_idx" ON "Expense"("period");


-- Supabase Data API 차단 (20261213000100_lock_data_api 와 같은 규칙)
ALTER TABLE "Expense" ENABLE ROW LEVEL SECURITY;
