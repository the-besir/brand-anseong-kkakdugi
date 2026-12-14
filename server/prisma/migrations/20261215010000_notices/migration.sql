-- AlterTable
ALTER TABLE "Notice" ADD COLUMN     "consentKind" TEXT,
ADD COLUMN     "meeting" TEXT,
ADD COLUMN     "meta" JSONB,
ADD COLUMN     "result" TEXT,
ADD COLUMN     "resultAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "NoticeAck" ADD COLUMN     "disagreeReason" TEXT,
ADD COLUMN     "disagreedAt" TIMESTAMP(3),
ADD COLUMN     "opinion" TEXT,
ADD COLUMN     "opinionAt" TIMESTAMP(3),
ADD COLUMN     "signature" TEXT,
ADD COLUMN     "signerBirth" TEXT,
ADD COLUMN     "signerName" TEXT,
ADD COLUMN     "signerPhone" TEXT;

-- AlterTable
ALTER TABLE "OwnerRequest" ADD COLUMN     "answeredAt" TIMESTAMP(3);

