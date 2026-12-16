-- User-owned inbox state; no historical backfill and no business-record mutation.
ALTER TABLE "Notification" ADD COLUMN "archivedAt" TIMESTAMP(3), ADD COLUMN "favoriteAt" TIMESTAMP(3);
CREATE INDEX "Notification_userId_organizationId_archivedAt_createdAt_idx" ON "Notification"("userId", "organizationId", "archivedAt", "createdAt");
