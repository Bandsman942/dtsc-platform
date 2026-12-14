-- Statutory membership and volunteering are not employment or a platform account entitlement.
CREATE TABLE "EnterpriseNgoAssociationAffiliation" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "businessPartyId" TEXT NOT NULL,
 "kind" TEXT NOT NULL, "reference" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'ACTIVE',
 "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "endedAt" TIMESTAMP(3), "endReason" TEXT,
 "revision" INTEGER NOT NULL DEFAULT 1, "createdByUserId" TEXT NOT NULL, "updatedByUserId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoAffiliation_party_fkey" FOREIGN KEY ("organizationId","businessPartyId") REFERENCES "EnterpriseBusinessParty"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoAffiliation_kind_check" CHECK ("kind" IN ('MEMBER','VOLUNTEER')),
 CONSTRAINT "NgoAffiliation_revision_check" CHECK ("revision">0),
 CONSTRAINT "NgoAffiliation_state_check" CHECK (("status"='ACTIVE' AND "endedAt" IS NULL AND "endReason" IS NULL) OR ("status"='INACTIVE' AND "endedAt" IS NOT NULL AND "endReason" IS NOT NULL AND "endReason" IN ('RESIGNED','TERM_ENDED','SUSPENDED','OTHER')))
);
CREATE UNIQUE INDEX "NgoAffiliation_party_kind_key" ON "EnterpriseNgoAssociationAffiliation"("organizationId","businessPartyId","kind");
CREATE UNIQUE INDEX "NgoAffiliation_ref_key" ON "EnterpriseNgoAssociationAffiliation"("organizationId","reference");
CREATE INDEX "NgoAffiliation_kind_status_idx" ON "EnterpriseNgoAssociationAffiliation"("organizationId","kind","status");
