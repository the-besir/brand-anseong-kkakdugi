-- AI 사용량: 캐시 쓰기 토큰 · API 요금 환산(맥미니 Claude Code 가 계산한 값) · 걸린 시간
ALTER TABLE "AiUsage" ADD COLUMN "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "AiUsage" ADD COLUMN "costUsd" DOUBLE PRECISION;
ALTER TABLE "AiUsage" ADD COLUMN "ms" INTEGER;
