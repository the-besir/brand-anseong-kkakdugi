-- AlterEnum
ALTER TYPE "StoreType" ADD VALUE 'PARTNER';

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "aliases" TEXT[],
ADD COLUMN     "profile" JSONB;
