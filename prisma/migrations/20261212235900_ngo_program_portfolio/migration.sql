-- Additive: existing projects remain unattached; no destructive changes.
CREATE TABLE "EnterpriseNgoProgram" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EnterpriseNgoProgram_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EnterpriseNgoProgram_organizationId_id_key" ON "EnterpriseNgoProgram"("organizationId", "id");
CREATE UNIQUE INDEX "EnterpriseNgoProgram_organizationId_reference_key" ON "EnterpriseNgoProgram"("organizationId", "reference");
CREATE INDEX "EnterpriseNgoProgram_organizationId_name_idx" ON "EnterpriseNgoProgram"("organizationId", "name");
ALTER TABLE "EnterpriseProject" ADD COLUMN "programId" TEXT;
CREATE INDEX "EnterpriseProject_organizationId_programId_idx" ON "EnterpriseProject"("organizationId", "programId");
ALTER TABLE "EnterpriseProject" ADD CONSTRAINT "EnterpriseProject_organizationId_programId_fkey" FOREIGN KEY ("organizationId", "programId") REFERENCES "EnterpriseNgoProgram"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
