-- 인스타 위치 태그: 계정마다 장소(주소가 있는 페이스북 페이지) 또는 안 붙임
ALTER TABLE "SocialAccount" ADD COLUMN "location" JSONB;
