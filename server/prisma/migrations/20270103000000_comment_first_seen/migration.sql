-- 댓글을 처음 가져온 시각 (자동 답글: 가져오고 10분 뒤 첫 확인에 단다). 예전 댓글은 쓴 시각으로 채운다
ALTER TABLE "Comment" ADD COLUMN "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "Comment" SET "firstSeenAt" = "writtenAt";
