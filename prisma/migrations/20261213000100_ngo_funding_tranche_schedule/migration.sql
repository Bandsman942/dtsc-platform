-- Scheduled contractual commitments, not treasury receipts or ledger postings.
-- Historical CRM SQL has only the id primary key, despite the Prisma compound unique declaration.
-- id is already globally unique; this additive index cannot introduce duplicate tenant/id pairs.
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseContract_organizationId_id_key" ON "EnterpriseContract"("organizationId", "id");
CREATE TABLE "EnterpriseNgoFundingTranche" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "contractId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "dueDate" DATE NOT NULL,
  "conditionNote" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PLANNED',
  "cancellationReason" TEXT,
  "cancelledAt" TIMESTAMP(3),
  "createdByUserId" TEXT NOT NULL,
  "cancelledByUserId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EnterpriseNgoFundingTranche_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NgoFundingTranche_amount_positive" CHECK ("amount" > 0),
  CONSTRAINT "NgoFundingTranche_status_valid" CHECK ("status" IN ('PLANNED','CANCELLED')),
  CONSTRAINT "NgoFundingTranche_cancel_consistency" CHECK (("status" = 'PLANNED' AND "cancelledAt" IS NULL AND "cancelledByUserId" IS NULL AND "cancellationReason" IS NULL) OR ("status" = 'CANCELLED' AND "cancelledAt" IS NOT NULL AND "cancelledByUserId" IS NOT NULL AND "cancellationReason" IS NOT NULL))
);
CREATE UNIQUE INDEX "EnterpriseNgoFundingTranche_organizationId_id_key" ON "EnterpriseNgoFundingTranche"("organizationId", "id");
CREATE UNIQUE INDEX "EnterpriseNgoFundingTranche_organizationId_reference_key" ON "EnterpriseNgoFundingTranche"("organizationId", "reference");
CREATE UNIQUE INDEX "NgoFundingTranche_idempotency_key" ON "EnterpriseNgoFundingTranche"("organizationId", "contractId", "idempotencyKey");
CREATE INDEX "NgoFundingTranche_contract_status_due_idx" ON "EnterpriseNgoFundingTranche"("organizationId", "contractId", "status", "dueDate");
ALTER TABLE "EnterpriseNgoFundingTranche" ADD CONSTRAINT "EnterpriseNgoFundingTranche_organizationId_contractId_fkey" FOREIGN KEY ("organizationId", "contractId") REFERENCES "EnterpriseContract"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
