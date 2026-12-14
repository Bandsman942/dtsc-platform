-- Documentary authorization only. No historical link is automatically approved.
CREATE UNIQUE INDEX "NgoReturn_contract_id_key" ON "EnterpriseNgoBankReturnLink"("organizationId","contractId","id");
CREATE TABLE "EnterpriseNgoReturnRequest" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "contractId" TEXT NOT NULL,
 "reference" TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL, "amount" DECIMAL(20,6) NOT NULL, "currencyCode" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'PENDING', "revision" INTEGER NOT NULL DEFAULT 1, "justification" TEXT NOT NULL,
 "requestedByUserId" TEXT NOT NULL, "approvedByUserId" TEXT, "approvedAt" TIMESTAMP(3),
 "lastDecisionByUserId" TEXT, "lastDecisionReason" TEXT, "lastDecisionAt" TIMESTAMP(3),
 "bankReturnLinkId" TEXT, "evidenceFingerprint" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoReturnRequest_contract_fkey" FOREIGN KEY("organizationId","contractId") REFERENCES "EnterpriseContract"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoReturnRequest_evidence_fkey" FOREIGN KEY("organizationId","contractId","bankReturnLinkId") REFERENCES "EnterpriseNgoBankReturnLink"("organizationId","contractId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoReturnRequest_amount_check" CHECK("amount">0 AND "currencyCode" ~ '^[A-Z]{3}$' AND "revision">0 AND length(btrim("justification")) BETWEEN 5 AND 1000),
 CONSTRAINT "NgoReturnRequest_status_check" CHECK(
  (("status" IN ('PENDING','REJECTED','WITHDRAWN') AND "approvedByUserId" IS NULL AND "approvedAt" IS NULL)
   OR ("status" IN ('APPROVED','EVIDENCE_LINKED','CANCELLED') AND "approvedByUserId" IS NOT NULL AND "approvedAt" IS NOT NULL AND "approvedByUserId"<>"requestedByUserId"))
  AND (("status"='EVIDENCE_LINKED' AND "bankReturnLinkId" IS NOT NULL AND "evidenceFingerprint" IS NOT NULL AND "evidenceFingerprint" ~ '^[a-f0-9]{64}$')
    OR ("status"<>'EVIDENCE_LINKED' AND "bankReturnLinkId" IS NULL AND "evidenceFingerprint" IS NULL))
  AND (("status"='PENDING' AND "lastDecisionByUserId" IS NULL AND "lastDecisionReason" IS NULL AND "lastDecisionAt" IS NULL)
    OR ("status"<>'PENDING' AND "lastDecisionByUserId" IS NOT NULL AND "lastDecisionReason" IS NOT NULL AND length(btrim("lastDecisionReason")) BETWEEN 5 AND 1000 AND "lastDecisionAt" IS NOT NULL))
 )
);
CREATE UNIQUE INDEX "NgoReturnRequest_reference_key" ON "EnterpriseNgoReturnRequest"("organizationId","reference");
CREATE UNIQUE INDEX "NgoReturnRequest_idempotency_key" ON "EnterpriseNgoReturnRequest"("organizationId","contractId","idempotencyKey");
CREATE UNIQUE INDEX "NgoReturnRequest_evidence_key" ON "EnterpriseNgoReturnRequest"("organizationId","contractId","bankReturnLinkId");
CREATE INDEX "NgoReturnRequest_contract_idx" ON "EnterpriseNgoReturnRequest"("organizationId","contractId","status","createdAt");
