-- 앱 푸시: 기기가 어느 앱(본사 hq · 점주 owner)인지, APNs 시험 서버 기기인지
ALTER TABLE "PushDevice" ADD COLUMN "app" TEXT NOT NULL DEFAULT '';
ALTER TABLE "PushDevice" ADD COLUMN "sandbox" BOOLEAN NOT NULL DEFAULT false;
