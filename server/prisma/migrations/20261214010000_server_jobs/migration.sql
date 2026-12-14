-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('QUEUED', 'LEASED', 'RUNNING', 'DONE', 'FAILED', 'CANCELED');

-- AlterEnum
ALTER TYPE "StoreStatus" ADD VALUE 'CHECK';

-- DropForeignKey
ALTER TABLE "AgentJob" DROP CONSTRAINT "AgentJob_nodeId_fkey";

-- AlterTable
ALTER TABLE "AiUsage" ALTER COLUMN "executor" SET DEFAULT 'server';

-- AlterTable
ALTER TABLE "ExternalAccount" DROP COLUMN "vaultRef",
ADD COLUMN     "secret" TEXT;

-- DropTable
DROP TABLE "AgentJob";

-- DropTable
DROP TABLE "AgentNode";

-- DropEnum
DROP TYPE "AgentJobStatus";

-- CreateTable
CREATE TABLE "Job" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "scope" TEXT,
    "params" JSONB NOT NULL,
    "dedupeKey" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 5,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "worker" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "runAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "result" JSONB,
    "error" TEXT,
    "artifacts" TEXT[],
    "routineRunId" TEXT,
    "approvalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Job_dedupeKey_key" ON "Job"("dedupeKey");

-- CreateIndex
CREATE INDEX "Job_status_runAfter_priority_idx" ON "Job"("status", "runAfter", "priority");

-- 새 테이블도 Supabase Data API 에서 막는다
ALTER TABLE "Job" ENABLE ROW LEVEL SECURITY;
