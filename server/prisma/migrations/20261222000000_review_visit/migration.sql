-- 고객 분석: 네이버 방문자 리뷰의 몇 번째 방문 · 방문 키워드(예약 · 대기 · 목적 · 동행) · 인증 방식(영수증 · 결제내역)
ALTER TABLE "Review" ADD COLUMN "visitCount" INTEGER;
ALTER TABLE "Review" ADD COLUMN "visitTags" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Review" ADD COLUMN "origin" TEXT;
