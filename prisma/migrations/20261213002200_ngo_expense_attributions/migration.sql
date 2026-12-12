CREATE TABLE "EnterpriseNgoExpenseAttribution" (
 "id" TEXT PRIMARY KEY,
 "organizationId" TEXT NOT NULL,
 "contractId" TEXT NOT NULL,
 "projectId" TEXT NOT NULL,
 "budgetLineId" TEXT NOT NULL,
 "expenseId" TEXT NOT NULL,
 "amount" DECIMAL(18,2) NOT NULL,
 "currencyCode" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'LINKED',
 "justification" TEXT NOT NULL,
 "revision" INTEGER NOT NULL DEFAULT 1,
 "createdByUserId" TEXT NOT NULL,
 "updatedByUserId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoExpenseAttr_amount_check" CHECK ("amount">0 AND "revision">0 AND "currencyCode" ~ '^[A-Z]{3}$'),
 CONSTRAINT "NgoExpenseAttr_status_check" CHECK ("status" IN ('LINKED','RELEASED')),
 CONSTRAINT "NgoExpenseAttr_alloc_fkey" FOREIGN KEY ("organizationId","contractId","projectId","budgetLineId") REFERENCES "EnterpriseNgoBudgetAllocation"("organizationId","contractId","projectId","budgetLineId") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoExpenseAttr_expense_fkey" FOREIGN KEY ("organizationId","expenseId") REFERENCES "EnterpriseExpense"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoExpenseAttr_expense_key" ON "EnterpriseNgoExpenseAttribution"("organizationId","expenseId");
CREATE INDEX "NgoExpenseAttr_scope_idx" ON "EnterpriseNgoExpenseAttribution"("organizationId","contractId","projectId","budgetLineId","status");
