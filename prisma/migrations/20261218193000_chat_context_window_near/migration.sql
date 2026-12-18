-- Nullable metadata for successful global-chat responses only; no backfill.
ALTER TABLE "Message" ADD COLUMN "contextWindowNear" BOOLEAN;
