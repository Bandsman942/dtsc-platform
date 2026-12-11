CREATE TABLE "EnterpriseMeetingMediaFact" (
 "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "meetingId" TEXT NOT NULL, "callId" TEXT NOT NULL, "roomSid" TEXT NOT NULL, "userId" TEXT, "participantSid" TEXT, "eventType" TEXT NOT NULL, "occurredAt" TIMESTAMP(3) NOT NULL, "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "EnterpriseMeetingMediaFact_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "EnterpriseMeetingMediaFact_type_check" CHECK (("eventType" = 'room_finished' AND "userId" IS NULL AND "participantSid" IS NULL) OR ("eventType" IN ('participant_joined','participant_left') AND "userId" IS NOT NULL AND "participantSid" IS NOT NULL))
);
CREATE INDEX "EnterpriseMeetingMediaFact_scope_idx" ON "EnterpriseMeetingMediaFact"("organizationId","meetingId","userId","occurredAt");
