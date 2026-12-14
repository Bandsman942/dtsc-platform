-- Evidence of an already reconciled outgoing bank transfer; no payment or journal creation.
CREATE TABLE "EnterpriseNgoBankReturnLink" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "contractId" TEXT NOT NULL,
 "bankStatementLineId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'LINKED',
 "revision" INTEGER NOT NULL DEFAULT 1, "justification" TEXT NOT NULL,
 "createdByUserId" TEXT NOT NULL, "updatedByUserId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoReturn_contract_fkey" FOREIGN KEY ("organizationId","contractId") REFERENCES "EnterpriseContract"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoReturn_bank_line_fkey" FOREIGN KEY ("organizationId","bankStatementLineId") REFERENCES "EnterpriseBankStatementLine"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoReturn_state_check" CHECK ("status" IN ('LINKED','RELEASED') AND "revision">0 AND length(btrim("justification")) BETWEEN 3 AND 2000)
);
CREATE UNIQUE INDEX "NgoReturn_bank_line_key" ON "EnterpriseNgoBankReturnLink"("organizationId","bankStatementLineId");
CREATE INDEX "NgoReturn_contract_idx" ON "EnterpriseNgoBankReturnLink"("organizationId","contractId","status");
