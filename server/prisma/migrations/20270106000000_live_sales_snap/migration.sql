-- 오늘 시간대 매출: 실시간 수집 때마다 누적값을 남긴다 (3일 지난 것은 지운다)
CREATE TABLE "LiveSalesSnap" (
    "storeId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "date" DATE NOT NULL,
    "total" INTEGER NOT NULL,
    "orders" INTEGER NOT NULL,

    CONSTRAINT "LiveSalesSnap_pkey" PRIMARY KEY ("storeId","at")
);

CREATE INDEX "LiveSalesSnap_date_idx" ON "LiveSalesSnap"("date");
