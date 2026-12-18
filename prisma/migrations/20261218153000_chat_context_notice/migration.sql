-- Server-authored notice metadata. Existing messages remain unchanged.
ALTER TABLE "Message" ADD COLUMN "noticeCode" TEXT;
