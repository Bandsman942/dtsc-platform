-- Preserve existing full attributions as their original source snapshots.
ALTER TABLE "EnterpriseNgoExpenseAttribution" ADD COLUMN "sourceAmount" DECIMAL(18,2);
UPDATE "EnterpriseNgoExpenseAttribution" SET "sourceAmount"="amount";
ALTER TABLE "EnterpriseNgoExpenseAttribution" ALTER COLUMN "sourceAmount" SET NOT NULL,
 ADD CONSTRAINT "NgoExpenseAttr_source_amount_check" CHECK ("sourceAmount">= "amount");
CREATE UNIQUE INDEX "NgoExpenseAttr_expense_contract_key" ON "EnterpriseNgoExpenseAttribution"("organizationId","expenseId","contractId");
DROP INDEX "NgoExpenseAttr_expense_key";
