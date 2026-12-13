CREATE UNIQUE INDEX "NgoMeeting_tenant_id_key" ON "EnterpriseMeeting"("organizationId","id");
CREATE TABLE "EnterpriseNgoStatutoryMeeting" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "meetingId" TEXT NOT NULL,
 "kind" TEXT NOT NULL, "statutoryReference" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'RECORDED',
 "revision" INTEGER NOT NULL DEFAULT 1, "createdByUserId" TEXT NOT NULL,
 "withdrawnByUserId" TEXT, "withdrawnAt" TIMESTAMP(3), "withdrawalReason" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoStatMeeting_kind_check" CHECK ("kind" IN ('ORDINARY_ASSEMBLY','EXTRAORDINARY_ASSEMBLY','BOARD','OTHER')),
 CONSTRAINT "NgoStatMeeting_ref_check" CHECK (length(trim("statutoryReference")) BETWEEN 3 AND 160 AND "revision">0),
 CONSTRAINT "NgoStatMeeting_state_check" CHECK (("status"='RECORDED' AND "withdrawnByUserId" IS NULL AND "withdrawnAt" IS NULL AND "withdrawalReason" IS NULL) OR ("status"='WITHDRAWN' AND "withdrawnByUserId" IS NOT NULL AND "withdrawnAt" IS NOT NULL AND "withdrawalReason" IS NOT NULL)),
 CONSTRAINT "NgoStatMeeting_meeting_fkey" FOREIGN KEY ("organizationId","meetingId") REFERENCES "EnterpriseMeeting"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoStatMeeting_meeting_key" ON "EnterpriseNgoStatutoryMeeting"("organizationId","meetingId");
CREATE INDEX "NgoStatMeeting_status_idx" ON "EnterpriseNgoStatutoryMeeting"("organizationId","status","createdAt");
