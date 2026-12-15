-- 전자계약: 양식 본문 · 본사 항목 · 문서 지문 · 서명자 역할 · 암호화한 입력값 · 서명 이미지
-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "body" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "createdBy" TEXT,
ADD COLUMN     "docHash" TEXT,
ADD COLUMN     "events" JSONB,
ADD COLUMN     "fields" JSONB,
ADD COLUMN     "tpl" TEXT,
ADD COLUMN     "voidReason" TEXT;

-- AlterTable
ALTER TABLE "ContractSigner" ADD COLUMN     "email" TEXT,
ADD COLUMN     "inputs" TEXT,
ADD COLUMN     "role" TEXT NOT NULL DEFAULT '을',
ADD COLUMN     "signature" TEXT,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tokenEnc" TEXT,
ALTER COLUMN "phone" DROP NOT NULL,
ALTER COLUMN "tokenHash" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "ContractSigner_contractId_idx" ON "ContractSigner"("contractId");

