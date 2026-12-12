-- Offers target exactly one existing project OR one existing program.
ALTER TABLE "EnterpriseNgoAdmissionOffer" ALTER COLUMN "projectId" DROP NOT NULL, ADD COLUMN "programId" TEXT;
ALTER TABLE "EnterpriseNgoAdmissionOffer" ADD CONSTRAINT "NgoAdmissionOffer_target_check" CHECK (("projectId" IS NULL) <> ("programId" IS NULL));
ALTER TABLE "EnterpriseNgoAdmissionOffer" ADD CONSTRAINT "NgoAdmissionOffer_program_fkey" FOREIGN KEY ("organizationId","programId") REFERENCES "EnterpriseNgoProgram"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "NgoAdmissionOffer_program_key" ON "EnterpriseNgoAdmissionOffer"("organizationId","programId");
CREATE TABLE "EnterpriseNgoProgramEnrollment" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "beneficiaryId" TEXT NOT NULL, "programId" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'ACTIVE', "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "closedAt" TIMESTAMP(3), "closureReason" TEXT,
 "revision" INTEGER NOT NULL DEFAULT 1, "createdByUserId" TEXT NOT NULL, "updatedByUserId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoProgramEnrollment_beneficiary_fkey" FOREIGN KEY ("organizationId","beneficiaryId") REFERENCES "EnterpriseNgoBeneficiaryProfile"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoProgramEnrollment_program_fkey" FOREIGN KEY ("organizationId","programId") REFERENCES "EnterpriseNgoProgram"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoProgramEnrollment_revision_check" CHECK ("revision">0),
 CONSTRAINT "NgoProgramEnrollment_state_check" CHECK (("status"='ACTIVE' AND "closedAt" IS NULL AND "closureReason" IS NULL) OR ("status"='CLOSED' AND "closedAt" IS NOT NULL AND "closureReason" IS NOT NULL AND "closureReason" IN ('COMPLETED','WITHDRAWN','PROGRAM_CLOSED','OTHER')))
);
CREATE UNIQUE INDEX "NgoProgramEnrollment_scope_key" ON "EnterpriseNgoProgramEnrollment"("organizationId","beneficiaryId","programId");
CREATE INDEX "NgoProgramEnrollment_program_idx" ON "EnterpriseNgoProgramEnrollment"("organizationId","programId","status");
CREATE INDEX "NgoProgramEnrollment_profile_idx" ON "EnterpriseNgoProgramEnrollment"("organizationId","beneficiaryId","status");
