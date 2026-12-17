-- AI 리뷰 분류 (긍정 · 부정 · 아쉬움 · 중립, 주제, 불만 요지)
ALTER TABLE "Review" ADD COLUMN "aiSent" TEXT;
ALTER TABLE "Review" ADD COLUMN "aiTopics" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Review" ADD COLUMN "aiNote" TEXT;
