-- Forecast financing sources of existing approved budget lines. No budget commitment or cash effect.
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseBudgetLine_organizationId_id_key" ON "EnterpriseBudgetLine"("organizationId","id");
CREATE TABLE "EnterpriseNgoBudgetAllocation" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "contractId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "budgetLineId" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "justification" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EnterpriseNgoBudgetAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NgoBudgetAlloc_amount_check" CHECK ("amount" >= 0),
  CONSTRAINT "NgoBudgetAlloc_revision_check" CHECK ("revision" >= 1),
  CONSTRAINT "NgoBudgetAlloc_justification_check" CHECK (length(btrim("justification")) BETWEEN 3 AND 2000),
  CONSTRAINT "NgoBudgetAlloc_parent_fkey" FOREIGN KEY ("organizationId","contractId","projectId") REFERENCES "EnterpriseNgoProjectAllocation"("organizationId","contractId","projectId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "NgoBudgetAlloc_line_fkey" FOREIGN KEY ("organizationId","budgetLineId") REFERENCES "EnterpriseBudgetLine"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoBudgetAlloc_scope_key" ON "EnterpriseNgoBudgetAllocation"("organizationId","contractId","projectId","budgetLineId");
CREATE INDEX "NgoBudgetAlloc_line_idx" ON "EnterpriseNgoBudgetAllocation"("organizationId","budgetLineId");
