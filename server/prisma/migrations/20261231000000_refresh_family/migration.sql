-- 갱신 토큰 묶음(로그인 한 번 = 기기 하나) · 다음 토큰: 응답을 못 받아 헌 토큰이 다시 와도 로그인을 끊지 않고, 진짜 도난이면 그 기기만 끊는다
ALTER TABLE "RefreshToken" ADD COLUMN "familyId" TEXT;
ALTER TABLE "RefreshToken" ADD COLUMN "replacedById" TEXT;

CREATE INDEX "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");
