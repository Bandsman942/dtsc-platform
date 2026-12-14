CREATE TABLE "EnterpriseNgoMembershipRenewal" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "affiliationId" TEXT NOT NULL,
 "affiliationRevision" INTEGER NOT NULL, "renewalOn" TEXT NOT NULL, "nextDueOn" TEXT NOT NULL,
 "justification" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING', "revision" INTEGER NOT NULL DEFAULT 1,
 "requestedByUserId" TEXT NOT NULL, "decidedByUserId" TEXT, "decisionReason" TEXT, "decidedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoRenewal_affiliation_fkey" FOREIGN KEY ("organizationId","affiliationId") REFERENCES "EnterpriseNgoAssociationAffiliation"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoRenewal_state_check" CHECK (
  "affiliationRevision">0 AND "revision">0 AND "renewalOn" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  AND "nextDueOn" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND "nextDueOn">"renewalOn"
  AND length(btrim("justification")) BETWEEN 5 AND 1000
  AND (("status"='PENDING' AND "decidedByUserId" IS NULL AND "decisionReason" IS NULL AND "decidedAt" IS NULL)
   OR ("status" IN ('APPROVED','REJECTED','WITHDRAWN') AND "decidedByUserId" IS NOT NULL AND "decidedAt" IS NOT NULL
    AND "decisionReason" IS NOT NULL AND length(btrim("decisionReason")) BETWEEN 5 AND 1000
    AND (("status"='WITHDRAWN' AND "decidedByUserId"="requestedByUserId") OR ("status"<>'WITHDRAWN' AND "decidedByUserId"<>"requestedByUserId"))))
 )
);
CREATE INDEX "NgoRenewal_history_idx" ON "EnterpriseNgoMembershipRenewal"("organizationId","affiliationId","createdAt");
CREATE UNIQUE INDEX "NgoRenewal_one_pending_key" ON "EnterpriseNgoMembershipRenewal"("organizationId","affiliationId") WHERE "status"='PENDING';
