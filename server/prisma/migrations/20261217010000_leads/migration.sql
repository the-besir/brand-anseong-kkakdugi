-- 가맹 개설: 기존 본사앱 단계(9개) · 정보공개서 숙려 기간 · 오픈 준비 체크리스트
-- AlterEnum
BEGIN;
CREATE TYPE "LeadStage_new" AS ENUM ('INQUIRY', 'CONSULTING', 'SITE_REVIEW', 'DISCLOSED', 'CONTRACTED', 'PREPARING', 'TRAINING', 'OPENED', 'ON_HOLD');
ALTER TABLE "public"."Lead" ALTER COLUMN "stage" DROP DEFAULT;
-- 예전 값은 가까운 단계로: CONTRACTING → CONTRACTED, DROPPED → ON_HOLD
ALTER TABLE "Lead" ALTER COLUMN "stage" TYPE "LeadStage_new" USING (
  CASE "stage"::text
    WHEN 'CONTRACTING' THEN 'CONTRACTED'
    WHEN 'DROPPED' THEN 'ON_HOLD'
    ELSE "stage"::text
  END
)::"LeadStage_new";
ALTER TYPE "LeadStage" RENAME TO "LeadStage_old";
ALTER TYPE "LeadStage_new" RENAME TO "LeadStage";
DROP TYPE "public"."LeadStage_old";
ALTER TABLE "Lead" ALTER COLUMN "stage" SET DEFAULT 'INQUIRY';
COMMIT;

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "address" TEXT,
ADD COLUMN     "advised" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "checklist" JSONB,
ADD COLUMN     "contractedAt" DATE,
ADD COLUMN     "disclosedAt" DATE,
ADD COLUMN     "disclosedHow" TEXT,
ADD COLUMN     "nearbyDoc" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "openTarget" DATE;

-- AlterTable
ALTER TABLE "LeadActivity" ALTER COLUMN "at" SET DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "LeadActivity_leadId_at_idx" ON "LeadActivity"("leadId", "at");

