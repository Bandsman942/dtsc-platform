CREATE TABLE "EnterpriseMeetingLobbyEntry" (
 "id" TEXT NOT NULL,
 "organizationId" TEXT NOT NULL,
 "meetingId" TEXT NOT NULL,
 "userId" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'WAITING',
 "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "decidedAt" TIMESTAMP(3),
 "decidedByUserId" TEXT,
 CONSTRAINT "EnterpriseMeetingLobbyEntry_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "EnterpriseMeetingLobbyEntry_status_check" CHECK ("status" IN ('WAITING','ADMITTED','DENIED','CLOSED')),
 CONSTRAINT "EnterpriseMeetingLobbyEntry_meeting_fkey" FOREIGN KEY ("meetingId") REFERENCES "EnterpriseMeeting"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "EnterpriseMeetingLobbyEntry_scope_key" ON "EnterpriseMeetingLobbyEntry"("organizationId","meetingId","userId");
CREATE INDEX "EnterpriseMeetingLobbyEntry_queue_idx" ON "EnterpriseMeetingLobbyEntry"("organizationId","meetingId","status","requestedAt");
