-- #1392: explicit choice, by the company administrator, of who sees every shop and the central accounts.
-- Additive: no existing row is read, changed or removed. The table starts empty: no person is named yet.
CREATE TABLE "EnterpriseFinanceMemberScope" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "decidedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EnterpriseFinanceMemberScope_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EnterpriseFinanceMemberScope_scope_check" CHECK ("scope" IN ('GLOBAL', 'SITES')),
  CONSTRAINT "EnterpriseFinanceMemberScope_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId")
    REFERENCES "OrganizationMember"("organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EnterpriseFinanceMemberScope_organizationId_userId_key" ON "EnterpriseFinanceMemberScope"("organizationId", "userId");
CREATE INDEX "EnterpriseFinanceMemberScope_organizationId_scope_idx" ON "EnterpriseFinanceMemberScope"("organizationId", "scope");
