-- 매장 지역 · 동네 (게시물 {지역} · {동네})
ALTER TABLE "Store" ADD COLUMN "region" TEXT;
ALTER TABLE "Store" ADD COLUMN "hoods" TEXT;
