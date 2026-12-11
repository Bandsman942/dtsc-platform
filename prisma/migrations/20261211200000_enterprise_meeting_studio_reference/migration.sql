-- Private references only. Source content and revision remain in Studio.
CREATE TABLE "EnterpriseMeetingStudioReference" (
  "organizationId" TEXT NOT NULL,
  "meetingId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "artifactVersionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MeetingStudioReference_pkey" PRIMARY KEY ("organizationId", "meetingId", "userId", "artifactVersionId")
);
CREATE INDEX "MeetingStudioReference_artifact_idx" ON "EnterpriseMeetingStudioReference"("artifactVersionId");
CREATE INDEX "MeetingStudioReference_meeting_idx" ON "EnterpriseMeetingStudioReference"("meetingId");
ALTER TABLE "EnterpriseMeetingStudioReference" ADD CONSTRAINT "EnterpriseMeetingStudioReference_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "EnterpriseMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EnterpriseMeetingStudioReference" ADD CONSTRAINT "EnterpriseMeetingStudioReference_artifactVersionId_fkey" FOREIGN KEY ("artifactVersionId") REFERENCES "AssistantArtifactVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
