CREATE TABLE "EnterpriseMeetingMediaRoom" (
 "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "meetingId" TEXT NOT NULL, "callId" TEXT NOT NULL, "roomName" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'OPEN', "scheduledEndAt" TIMESTAMP(3) NOT NULL, "nextCheckAt" TIMESTAMP(3) NOT NULL,
 "closeRequestedAt" TIMESTAMP(3), "providerClosedAt" TIMESTAMP(3), "leaseId" TEXT, "leaseUntil" TIMESTAMP(3), "attemptCount" INTEGER NOT NULL DEFAULT 0,
 CONSTRAINT "EnterpriseMeetingMediaRoom_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "EnterpriseMeetingMediaRoom_state_check" CHECK ("status" IN ('OPEN','CLOSE_PENDING','CLOSED') AND "attemptCount" >= 0 AND ("leaseId" IS NULL) = ("leaseUntil" IS NULL) AND (("status" = 'OPEN' AND "closeRequestedAt" IS NULL AND "providerClosedAt" IS NULL) OR ("status" = 'CLOSE_PENDING' AND "closeRequestedAt" IS NOT NULL AND "providerClosedAt" IS NULL) OR ("status" = 'CLOSED' AND "closeRequestedAt" IS NOT NULL AND "providerClosedAt" IS NOT NULL AND "leaseId" IS NULL)))
);
CREATE UNIQUE INDEX "EnterpriseMeetingMediaRoom_scope_key" ON "EnterpriseMeetingMediaRoom"("organizationId","meetingId");
CREATE INDEX "EnterpriseMeetingMediaRoom_queue_idx" ON "EnterpriseMeetingMediaRoom"("status","nextCheckAt");
