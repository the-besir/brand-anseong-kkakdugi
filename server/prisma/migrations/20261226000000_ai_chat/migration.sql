-- AI 비서 대화
CREATE TABLE "AiChat" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "answer" TEXT,
    "action" JSONB,
    "link" TEXT,
    "sources" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMP(3),

    CONSTRAINT "AiChat_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiChat_userId_createdAt_idx" ON "AiChat"("userId", "createdAt");
