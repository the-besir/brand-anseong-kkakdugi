-- 상권: 확정 상태 · 영업지역 매장 · 지도에서 숨김
-- AlterEnum
ALTER TYPE "AreaStatus" ADD VALUE 'CONFIRMED';

-- AlterTable
ALTER TABLE "Area" ADD COLUMN     "createdBy" TEXT,
ADD COLUMN     "hidden" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "storeId" TEXT;

