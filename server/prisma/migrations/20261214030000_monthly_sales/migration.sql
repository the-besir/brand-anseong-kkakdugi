-- CreateTable
CREATE TABLE "MonthlySales" (
    "storeId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "amount" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "note" TEXT,

    CONSTRAINT "MonthlySales_pkey" PRIMARY KEY ("storeId","month")
);

ALTER TABLE "MonthlySales" ENABLE ROW LEVEL SECURITY;
