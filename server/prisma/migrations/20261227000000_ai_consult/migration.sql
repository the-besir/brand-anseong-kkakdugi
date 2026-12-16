-- 깍두기 상담
CREATE TABLE "AiConsult" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "files" JSONB,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "answer" TEXT,
    "sources" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMP(3),

    CONSTRAINT "AiConsult_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiConsult_userId_topic_createdAt_idx" ON "AiConsult"("userId", "topic", "createdAt");
