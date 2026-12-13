-- AlterEnum
ALTER TYPE "NoticeType" ADD VALUE 'NEGOTIATION';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "pinHash" TEXT;

-- CreateTable
CREATE TABLE "LoginThrottle" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginThrottle_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "PinRequest" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "handledBy" TEXT,
    "handledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PinRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PinRequest_status_createdAt_idx" ON "PinRequest"("status", "createdAt");

-- 새 테이블도 Supabase Data API 에서 막는다 (20261213000100_lock_data_api 와 같은 원칙)
ALTER TABLE "LoginThrottle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PinRequest" ENABLE ROW LEVEL SECURITY;
