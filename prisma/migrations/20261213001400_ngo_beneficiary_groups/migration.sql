-- Pseudonymous operational groups; no names, addresses, kinship or health information.
CREATE TABLE "EnterpriseNgoBeneficiaryGroup" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "reference" TEXT NOT NULL,
 "registrationKey" TEXT NOT NULL, "kind" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'ACTIVE',
 "revision" INTEGER NOT NULL DEFAULT 1, "createdByUserId" TEXT NOT NULL, "updatedByUserId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoGroup_kind_check" CHECK ("kind" IN ('HOUSEHOLD','COMMUNITY')),
 CONSTRAINT "NgoGroup_state_check" CHECK ("status" IN ('ACTIVE','INACTIVE') AND "revision">0)
);
CREATE UNIQUE INDEX "NgoGroup_tenant_id_key" ON "EnterpriseNgoBeneficiaryGroup"("organizationId","id");
CREATE UNIQUE INDEX "NgoGroup_reference_key" ON "EnterpriseNgoBeneficiaryGroup"("organizationId","reference");
CREATE UNIQUE INDEX "NgoGroup_registration_key" ON "EnterpriseNgoBeneficiaryGroup"("organizationId","registrationKey");
CREATE INDEX "NgoGroup_kind_status_idx" ON "EnterpriseNgoBeneficiaryGroup"("organizationId","kind","status","createdAt");
CREATE TABLE "EnterpriseNgoGroupMembership" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "groupId" TEXT NOT NULL, "beneficiaryId" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'ACTIVE', "revision" INTEGER NOT NULL DEFAULT 1,
 "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "endedAt" TIMESTAMP(3), "endReason" TEXT,
 "createdByUserId" TEXT NOT NULL, "updatedByUserId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoGroupMember_group_fkey" FOREIGN KEY ("organizationId","groupId") REFERENCES "EnterpriseNgoBeneficiaryGroup"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoGroupMember_profile_fkey" FOREIGN KEY ("organizationId","beneficiaryId") REFERENCES "EnterpriseNgoBeneficiaryProfile"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoGroupMember_revision_check" CHECK ("revision">0),
 CONSTRAINT "NgoGroupMember_state_check" CHECK (
   ("status"='ACTIVE' AND "endedAt" IS NULL AND "endReason" IS NULL)
   OR ("status"='CLOSED' AND "endedAt" IS NOT NULL AND "endReason" IS NOT NULL AND "endReason" IN ('WITHDRAWN','MOVED','ENTRY_ERROR','OTHER'))
 )
);
CREATE UNIQUE INDEX "NgoGroupMember_scope_key" ON "EnterpriseNgoGroupMembership"("organizationId","groupId","beneficiaryId");
CREATE INDEX "NgoGroupMember_profile_idx" ON "EnterpriseNgoGroupMembership"("organizationId","beneficiaryId","status");
CREATE INDEX "NgoGroupMember_group_idx" ON "EnterpriseNgoGroupMembership"("organizationId","groupId","status");
