-- Statutory mandate register. No authorization, employment, salary, or voting entitlement is inferred.
CREATE UNIQUE INDEX "NgoAffiliation_tenant_id_key" ON "EnterpriseNgoAssociationAffiliation"("organizationId","id");
CREATE TABLE "EnterpriseNgoAssociationMandate" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "affiliationId" TEXT NOT NULL,
 "reference" TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL, "role" TEXT NOT NULL,
 "validFrom" DATE NOT NULL, "validUntil" DATE NOT NULL, "status" TEXT NOT NULL DEFAULT 'RECORDED',
 "revision" INTEGER NOT NULL DEFAULT 1, "createdByUserId" TEXT NOT NULL,
 "revokedAt" TIMESTAMP(3), "revokedByUserId" TEXT, "revokeReason" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoMandate_affiliation_fkey" FOREIGN KEY ("organizationId","affiliationId") REFERENCES "EnterpriseNgoAssociationAffiliation"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoMandate_dates_check" CHECK ("validUntil" >= "validFrom" AND "revision" > 0),
 CONSTRAINT "NgoMandate_role_check" CHECK ("role" IN ('PRESIDENT','VICE_PRESIDENT','SECRETARY','TREASURER','BOARD_MEMBER','OTHER')),
 CONSTRAINT "NgoMandate_state_check" CHECK (
   ("status"='RECORDED' AND "revokedAt" IS NULL AND "revokedByUserId" IS NULL AND "revokeReason" IS NULL)
   OR ("status"='REVOKED' AND "revokedAt" IS NOT NULL AND "revokedByUserId" IS NOT NULL AND "revokeReason" IS NOT NULL AND "revokeReason" IN ('RESIGNED','REMOVED','ENTRY_ERROR','OTHER'))
 )
);
CREATE UNIQUE INDEX "NgoMandate_reference_key" ON "EnterpriseNgoAssociationMandate"("organizationId","reference");
CREATE UNIQUE INDEX "NgoMandate_idempotency_key" ON "EnterpriseNgoAssociationMandate"("organizationId","idempotencyKey");
CREATE INDEX "NgoMandate_affiliation_idx" ON "EnterpriseNgoAssociationMandate"("organizationId","affiliationId","status","validUntil");
