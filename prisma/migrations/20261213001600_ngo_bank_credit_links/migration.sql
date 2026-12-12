-- Attribution of imported bank evidence only, not an accounting posting or new receipt.
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseBankStatementLine_organizationId_id_key" ON "EnterpriseBankStatementLine"("organizationId","id");
CREATE TABLE "EnterpriseNgoBankCreditLink" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "contractId" TEXT NOT NULL,
 "bankStatementLineId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'LINKED',
 "revision" INTEGER NOT NULL DEFAULT 1, "justification" TEXT NOT NULL,
 "createdByUserId" TEXT NOT NULL, "updatedByUserId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoCredit_contract_fkey" FOREIGN KEY ("organizationId","contractId") REFERENCES "EnterpriseContract"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoCredit_bank_line_fkey" FOREIGN KEY ("organizationId","bankStatementLineId") REFERENCES "EnterpriseBankStatementLine"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoCredit_state_check" CHECK ("status" IN ('LINKED','RELEASED') AND "revision">0 AND length(btrim("justification")) BETWEEN 3 AND 2000)
);
CREATE UNIQUE INDEX "NgoCredit_bank_line_key" ON "EnterpriseNgoBankCreditLink"("organizationId","bankStatementLineId");
CREATE INDEX "NgoCredit_contract_idx" ON "EnterpriseNgoBankCreditLink"("organizationId","contractId","status");
