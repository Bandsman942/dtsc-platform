-- Keep legacy COO and general calls distinct from ERP occurrences.
ALTER TABLE "EnterpriseMeeting" ADD COLUMN "conferenceMode" TEXT;
ALTER TABLE "CollaborationGroupCall" ADD COLUMN "enterpriseMeetingId" TEXT;
CREATE UNIQUE INDEX "CollaborationGroupCall_enterpriseMeetingId_key" ON "CollaborationGroupCall"("enterpriseMeetingId");
ALTER TABLE "CollaborationGroupCall" ADD CONSTRAINT "CollaborationGroupCall_single_meeting_domain" CHECK ("enterpriseMeetingId" IS NULL OR "meetingId" IS NULL);
