-- A single imported line has exactly one target, even across grants and dues.
CREATE UNIQUE INDEX "NgoDue_tenant_id_key" ON "EnterpriseNgoMembershipDue"("organizationId","id");
ALTER TABLE "EnterpriseNgoBankCreditLink" ALTER COLUMN "contractId" DROP NOT NULL,
 ADD COLUMN "membershipDueId" TEXT,
 ADD CONSTRAINT "NgoCredit_target_check" CHECK (("contractId" IS NOT NULL) <> ("membershipDueId" IS NOT NULL)),
 ADD CONSTRAINT "NgoCredit_due_fkey" FOREIGN KEY ("organizationId","membershipDueId") REFERENCES "EnterpriseNgoMembershipDue"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "NgoCredit_due_idx" ON "EnterpriseNgoBankCreditLink"("organizationId","membershipDueId","status");
