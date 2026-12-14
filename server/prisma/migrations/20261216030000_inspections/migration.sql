-- AlterTable
ALTER TABLE "Inspection" DROP COLUMN "results",
ADD COLUMN     "createdBy" TEXT,
ADD COLUMN     "memos" JSONB NOT NULL,
ADD COLUMN     "scores" JSONB NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ALTER COLUMN "visitedAt" SET DATA TYPE DATE;

-- CreateTable
CREATE TABLE "InspectionAction" (
    "id" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "dueAt" DATE NOT NULL,
    "doneAt" TIMESTAMP(3),
    "doneBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InspectionAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionPhoto" (
    "id" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InspectionPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InspectionAction_storeId_doneAt_idx" ON "InspectionAction"("storeId", "doneAt");

-- CreateIndex
CREATE INDEX "InspectionPhoto_inspectionId_idx" ON "InspectionPhoto"("inspectionId");

-- AddForeignKey
ALTER TABLE "InspectionAction" ADD CONSTRAINT "InspectionAction_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionPhoto" ADD CONSTRAINT "InspectionPhoto_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Supabase Data API 차단 (모든 테이블 공통)
ALTER TABLE "InspectionAction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InspectionPhoto" ENABLE ROW LEVEL SECURITY;
