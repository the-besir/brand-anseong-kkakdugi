-- POS 영수증 집계: 영수증 단가 분포 · 결제 카드 유형 (고객 분석)
CREATE TABLE "ReceiptDaily" (
    "storeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "receipts" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "buckets" INTEGER[],
    "cards" JSONB,
    "source" TEXT NOT NULL,
    "collectedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReceiptDaily_pkey" PRIMARY KEY ("storeId","date")
);
