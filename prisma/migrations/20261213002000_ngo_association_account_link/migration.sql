-- A person can be both member and volunteer; use one canonical party-to-membership link.
CREATE TABLE "EnterpriseNgoAssociationAccount" (
 "id" TEXT PRIMARY KEY,
 "organizationId" TEXT NOT NULL,
 "businessPartyId" TEXT NOT NULL,
 "organizationMemberId" TEXT NOT NULL,
 "createdByUserId" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "NgoAssocAccount_party_fkey" FOREIGN KEY ("organizationId","businessPartyId") REFERENCES "EnterpriseBusinessParty"("organizationId","id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "NgoAssocAccount_member_fkey" FOREIGN KEY ("organizationId","organizationMemberId") REFERENCES "OrganizationMember"("organizationId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoAssocAccount_party_key" ON "EnterpriseNgoAssociationAccount"("organizationId","businessPartyId");
CREATE UNIQUE INDEX "NgoAssocAccount_member_key" ON "EnterpriseNgoAssociationAccount"("organizationId","organizationMemberId");
