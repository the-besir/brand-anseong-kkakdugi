-- POS 종류는 소문자(okpos · kiwoom)로 통일. 매장 관리 2차 화면이 대문자(OKPOS · KIWOOM)로 저장해
-- 12/31 밤부터 POS 일매출 · 실시간 매출 루틴이 매장을 못 찾고 '할 일 없음'으로 끝났다
UPDATE "Store" SET "posVendor" = lower(trim("posVendor")) WHERE "posVendor" IS NOT NULL AND "posVendor" <> lower(trim("posVendor"));
