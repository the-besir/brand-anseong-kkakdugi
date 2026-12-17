-- AI 사용량: 누가 시켰는지 (자동 · 루틴은 비움)
ALTER TABLE "AiUsage" ADD COLUMN "userId" TEXT;
CREATE INDEX "AiUsage_userId_idx" ON "AiUsage"("userId");

-- 예전 기록: 대화 · 상담 · 업무 지시는 그 주인으로 채운다
UPDATE "AiUsage" u SET "userId" = c."userId" FROM "AiChat" c WHERE u."refType" = 'AiChat' AND u."refId" = c."id" AND u."userId" IS NULL;
UPDATE "AiUsage" u SET "userId" = c."userId" FROM "AiConsult" c WHERE u."refType" = 'AiConsult' AND u."refId" = c."id" AND u."userId" IS NULL;
UPDATE "AiUsage" u SET "userId" = o."byId" FROM "OfficeTask" o WHERE u."refType" = 'OfficeTask' AND u."refId" = o."id" AND u."userId" IS NULL;
UPDATE "AiUsage" u SET "userId" = c."byId" FROM "OfficeComment" c WHERE u."refType" = 'OfficeComment' AND u."refId" = c."id" AND u."userId" IS NULL;
