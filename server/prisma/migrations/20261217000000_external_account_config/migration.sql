-- 외부 계정마다 다른 추가 정보 (키움 회사코드, 오케이포스 접속 사이트 kis·nice 등)
ALTER TABLE "ExternalAccount" ADD COLUMN "config" JSONB;
