-- Additive; nullable to preserve historical records.
ALTER TABLE "EnterpriseMeeting" ADD COLUMN "collaborationGroupId" TEXT;
CREATE INDEX "EnterpriseMeeting_organizationId_collaborationGroupId_startAt_idx" ON "EnterpriseMeeting"("organizationId", "collaborationGroupId", "startAt");
