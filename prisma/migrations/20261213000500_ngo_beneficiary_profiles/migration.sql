-- Minimal pseudonymous operational registry. No identity attributes or health data.
CREATE TABLE "EnterpriseNgoBeneficiaryProfile" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "businessPartyId" TEXT NOT NULL,
  "registrationKey" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EnterpriseNgoBeneficiaryProfile_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NgoBeneficiary_status_check" CHECK ("status" IN ('ACTIVE','INACTIVE')),
  CONSTRAINT "NgoBeneficiary_revision_check" CHECK ("revision" >= 1),
  CONSTRAINT "NgoBeneficiary_party_fkey" FOREIGN KEY ("organizationId","businessPartyId") REFERENCES "EnterpriseBusinessParty"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoBeneficiary_party_key" ON "EnterpriseNgoBeneficiaryProfile"("organizationId","businessPartyId");
CREATE UNIQUE INDEX "NgoBeneficiary_registration_key" ON "EnterpriseNgoBeneficiaryProfile"("organizationId","registrationKey");
CREATE INDEX "NgoBeneficiary_status_idx" ON "EnterpriseNgoBeneficiaryProfile"("organizationId","status","createdAt");
