-- 점주 로그인을 매장 + PIN 에서 아이디 + 비밀번호로 바꾼다. 기존 PIN 은 버리고, 본사가 점주마다 아이디·비밀번호를 새로 만들어 준다

-- AlterTable
ALTER TABLE "User" DROP COLUMN "pinHash",
ADD COLUMN     "username" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- PIN 발급 요청 → 계정 요청 (RLS 설정은 테이블에 붙어 있어 그대로 간다)
ALTER TABLE "PinRequest" RENAME TO "AccountRequest";
ALTER TABLE "AccountRequest" RENAME CONSTRAINT "PinRequest_pkey" TO "AccountRequest_pkey";
ALTER INDEX "PinRequest_status_createdAt_idx" RENAME TO "AccountRequest_status_createdAt_idx";
