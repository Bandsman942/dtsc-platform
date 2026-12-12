-- Planned membership contributions only. No receivable, settlement or accounting recognition.
CREATE TABLE "EnterpriseNgoMembershipDue" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "affiliationId" TEXT NOT NULL,
 "reference" TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL,
 "periodStart" DATE NOT NULL, "periodEnd" DATE NOT NULL, "dueDate" DATE NOT NULL,
 "currencyCode" TEXT NOT NULL, "amount" DECIMAL(18,2) NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'PLANNED', "revision" INTEGER NOT NULL DEFAULT 1,
 "createdByUserId" TEXT NOT NULL, "cancelledAt" TIMESTAMP(3), "cancelledByUserId" TEXT, "cancellationReason" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoDue_affiliation_fkey" FOREIGN KEY ("organizationId","affiliationId") REFERENCES "EnterpriseNgoAssociationAffiliation"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoDue_amount_check" CHECK ("amount">0 AND "currencyCode" IN ('CDF','USD') AND "revision">0),
 CONSTRAINT "NgoDue_dates_check" CHECK ("periodEnd">="periodStart" AND "dueDate">="periodStart"),
 CONSTRAINT "NgoDue_state_check" CHECK (
 ("status"='PLANNED' AND "cancelledAt" IS NULL AND "cancelledByUserId" IS NULL AND "cancellationReason" IS NULL)
 OR ("status"='CANCELLED' AND "cancelledAt" IS NOT NULL AND "cancelledByUserId" IS NOT NULL AND "cancellationReason" IS NOT NULL AND length(btrim("cancellationReason"))>=3))
);
CREATE UNIQUE INDEX "NgoDue_reference_key" ON "EnterpriseNgoMembershipDue"("organizationId","reference");
CREATE UNIQUE INDEX "NgoDue_idempotency_key" ON "EnterpriseNgoMembershipDue"("organizationId","idempotencyKey");
CREATE INDEX "NgoDue_member_period_idx" ON "EnterpriseNgoMembershipDue"("organizationId","affiliationId","status","periodStart","periodEnd");
CREATE INDEX "NgoDue_status_currency_date_idx" ON "EnterpriseNgoMembershipDue"("organizationId","status","currencyCode","dueDate");
