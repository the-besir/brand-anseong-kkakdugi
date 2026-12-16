-- AI 연결(MCP 커넥터 로그인) · AI 본사 업무 지시 · 코멘트 · AI 요약
-- CreateEnum
CREATE TYPE "OfficeTaskStatus" AS ENUM ('QUEUED', 'RUNNING', 'REVIEW', 'DONE', 'CANCELED');

-- CreateTable
CREATE TABLE "McpClient" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "info" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "McpCode" (
    "codeHash" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "resource" TEXT,
    "scopes" TEXT[],
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpCode_pkey" PRIMARY KEY ("codeHash")
);

-- CreateTable
CREATE TABLE "McpGrant" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "scopes" TEXT[],
    "resource" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfficeTask" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "team" TEXT,
    "role" TEXT,
    "status" "OfficeTaskStatus" NOT NULL DEFAULT 'QUEUED',
    "result" TEXT,
    "by" TEXT NOT NULL,
    "byId" TEXT,
    "worker" TEXT,
    "files" JSONB,
    "startedAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfficeTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfficeComment" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "by" TEXT NOT NULL,
    "byId" TEXT,
    "work" BOOLEAN NOT NULL DEFAULT false,
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfficeComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiNote" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "by" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "McpGrant_tokenHash_key" ON "McpGrant"("tokenHash");

-- CreateIndex
CREATE INDEX "McpGrant_userId_idx" ON "McpGrant"("userId");

-- CreateIndex
CREATE INDEX "OfficeTask_status_createdAt_idx" ON "OfficeTask"("status", "createdAt");

-- CreateIndex
CREATE INDEX "OfficeComment_ref_idx" ON "OfficeComment"("ref");

-- CreateIndex
CREATE INDEX "OfficeComment_work_doneAt_idx" ON "OfficeComment"("work", "doneAt");

-- CreateIndex
CREATE INDEX "AiNote_kind_date_idx" ON "AiNote"("kind", "date");


-- Supabase Data API 차단
ALTER TABLE "McpClient" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "McpCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "McpGrant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OfficeTask" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OfficeComment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiNote" ENABLE ROW LEVEL SECURITY;
