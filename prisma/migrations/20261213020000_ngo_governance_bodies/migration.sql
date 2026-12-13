CREATE TABLE "EnterpriseNgoGovernanceBody" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "reference" TEXT NOT NULL,
 "name" TEXT NOT NULL, "normalizedName" TEXT NOT NULL, "statutoryReference" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'ACTIVE', "revision" INTEGER NOT NULL DEFAULT 1,
 "createdByUserId" TEXT NOT NULL, "updatedByUserId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoBody_state_check" CHECK ("status" IN ('ACTIVE','ARCHIVED') AND "revision">0
  AND length(btrim("name")) BETWEEN 2 AND 160 AND length(btrim("normalizedName"))>0
  AND length(btrim("statutoryReference")) BETWEEN 3 AND 160)
);
CREATE UNIQUE INDEX "NgoBody_tenant_id_key" ON "EnterpriseNgoGovernanceBody"("organizationId","id");
CREATE UNIQUE INDEX "NgoBody_reference_key" ON "EnterpriseNgoGovernanceBody"("organizationId","reference");
CREATE UNIQUE INDEX "NgoBody_name_key" ON "EnterpriseNgoGovernanceBody"("organizationId","normalizedName");
CREATE INDEX "NgoBody_status_name_idx" ON "EnterpriseNgoGovernanceBody"("organizationId","status","name");
ALTER TABLE "EnterpriseNgoAssociationMandate" ADD COLUMN "governanceBodyId" TEXT;
ALTER TABLE "EnterpriseNgoAssociationMandate" ADD CONSTRAINT "NgoMandate_body_fkey"
 FOREIGN KEY ("organizationId","governanceBodyId") REFERENCES "EnterpriseNgoGovernanceBody"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "NgoMandate_body_idx" ON "EnterpriseNgoAssociationMandate"("organizationId","governanceBodyId","status","validUntil");
ALTER TABLE "EnterpriseNgoStatutoryMeeting" ADD COLUMN "governanceBodyId" TEXT;
ALTER TABLE "EnterpriseNgoStatutoryMeeting" ADD CONSTRAINT "NgoStatMeeting_body_fkey"
 FOREIGN KEY ("organizationId","governanceBodyId") REFERENCES "EnterpriseNgoGovernanceBody"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "NgoStatMeeting_body_idx" ON "EnterpriseNgoStatutoryMeeting"("organizationId","governanceBodyId");
