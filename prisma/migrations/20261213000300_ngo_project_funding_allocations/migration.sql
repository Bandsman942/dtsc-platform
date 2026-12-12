-- Contractual allocation envelope only; neither budget commitment nor cash receipt.
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProject_organizationId_id_key" ON "EnterpriseProject"("organizationId", "id");
CREATE TABLE "EnterpriseNgoProjectAllocation" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "contractId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "justification" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EnterpriseNgoProjectAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NgoProjectAllocation_amount_check" CHECK ("amount" >= 0),
  CONSTRAINT "NgoProjectAllocation_revision_check" CHECK ("revision" >= 1),
  CONSTRAINT "NgoProjectAllocation_justification_check" CHECK (length(btrim("justification")) BETWEEN 3 AND 2000)
);
CREATE UNIQUE INDEX "NgoProjectAllocation_contract_project_key" ON "EnterpriseNgoProjectAllocation"("organizationId", "contractId", "projectId");
CREATE INDEX "NgoProjectAllocation_project_idx" ON "EnterpriseNgoProjectAllocation"("organizationId", "projectId");
ALTER TABLE "EnterpriseNgoProjectAllocation" ADD CONSTRAINT "EnterpriseNgoProjectAllocation_organizationId_contractId_fkey" FOREIGN KEY ("organizationId","contractId") REFERENCES "EnterpriseContract"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EnterpriseNgoProjectAllocation" ADD CONSTRAINT "EnterpriseNgoProjectAllocation_organizationId_projectId_fkey" FOREIGN KEY ("organizationId","projectId") REFERENCES "EnterpriseProject"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
