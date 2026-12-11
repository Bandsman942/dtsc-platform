CREATE TABLE "EnterpriseMeetingMediaGrant" (
 "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "meetingId" TEXT NOT NULL, "userId" TEXT NOT NULL, "callId" TEXT NOT NULL, "roomName" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'ISSUED', "issuedAt" TIMESTAMP(3) NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL, "nextCheckAt" TIMESTAMP(3) NOT NULL,
 "revocationRequestedAt" TIMESTAMP(3), "providerConfirmedAt" TIMESTAMP(3), "leaseId" TEXT, "leaseUntil" TIMESTAMP(3), "attemptCount" INTEGER NOT NULL DEFAULT 0,
 CONSTRAINT "EnterpriseMeetingMediaGrant_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "EnterpriseMeetingMediaGrant_state_check" CHECK ("status" IN ('ISSUED','REVOKE_PENDING','REVOKED') AND "attemptCount" >= 0 AND "expiresAt" > "issuedAt" AND ("leaseId" IS NULL) = ("leaseUntil" IS NULL) AND (("status" = 'ISSUED' AND "revocationRequestedAt" IS NULL AND "providerConfirmedAt" IS NULL) OR ("status" = 'REVOKE_PENDING' AND "revocationRequestedAt" IS NOT NULL AND "providerConfirmedAt" IS NULL) OR ("status" = 'REVOKED' AND "revocationRequestedAt" IS NOT NULL AND "providerConfirmedAt" IS NOT NULL AND "leaseId" IS NULL)))
);
CREATE UNIQUE INDEX "EnterpriseMeetingMediaGrant_scope_key" ON "EnterpriseMeetingMediaGrant"("organizationId","meetingId","userId");
CREATE INDEX "EnterpriseMeetingMediaGrant_queue_idx" ON "EnterpriseMeetingMediaGrant"("status","nextCheckAt");
