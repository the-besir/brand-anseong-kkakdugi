-- 깍두기 호출(음성) 기록 · 인식률 시험
CREATE TABLE "VoiceLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "device" TEXT,
    "raw" TEXT,
    "fixed" TEXT,
    "expected" TEXT,
    "ok" BOOLEAN,
    "cer" DOUBLE PRECISION,
    "cerFixed" DOUBLE PRECISION,
    "ms" INTEGER,
    "runId" TEXT,
    "place" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VoiceLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VoiceLog_createdAt_idx" ON "VoiceLog"("createdAt");
CREATE INDEX "VoiceLog_userId_createdAt_idx" ON "VoiceLog"("userId", "createdAt");
CREATE INDEX "VoiceLog_runId_idx" ON "VoiceLog"("runId");
