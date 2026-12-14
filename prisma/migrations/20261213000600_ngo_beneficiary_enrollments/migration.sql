-- Participation registry, not evidence of a delivered intervention.
CREATE UNIQUE INDEX "NgoBeneficiary_tenant_id_key" ON "EnterpriseNgoBeneficiaryProfile"("organizationId","id");
CREATE TABLE "EnterpriseNgoBeneficiaryEnrollment" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "beneficiaryId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  "closureReason" TEXT,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EnterpriseNgoBeneficiaryEnrollment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NgoEnrollment_revision_check" CHECK ("revision" >= 1),
  CONSTRAINT "NgoEnrollment_state_check" CHECK (
    ("status" = 'ACTIVE' AND "closedAt" IS NULL AND "closureReason" IS NULL)
    OR ("status" = 'CLOSED' AND "closedAt" IS NOT NULL AND "closureReason" IS NOT NULL AND "closureReason" IN ('COMPLETED','WITHDRAWN','PROJECT_CLOSED','OTHER'))
  ),
  CONSTRAINT "NgoEnrollment_beneficiary_fkey" FOREIGN KEY ("organizationId","beneficiaryId") REFERENCES "EnterpriseNgoBeneficiaryProfile"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "NgoEnrollment_project_fkey" FOREIGN KEY ("organizationId","projectId") REFERENCES "EnterpriseProject"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoEnrollment_scope_key" ON "EnterpriseNgoBeneficiaryEnrollment"("organizationId","beneficiaryId","projectId");
CREATE INDEX "NgoEnrollment_project_status_idx" ON "EnterpriseNgoBeneficiaryEnrollment"("organizationId","projectId","status");
CREATE INDEX "NgoEnrollment_beneficiary_status_idx" ON "EnterpriseNgoBeneficiaryEnrollment"("organizationId","beneficiaryId","status");
