CREATE TABLE "EnterpriseSycebnlMigrationReview" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL,
 "dateFrom" TEXT NOT NULL, "dateTo" TEXT NOT NULL, "reference" TEXT NOT NULL,
 "referenceRevision" INTEGER NOT NULL, "sourceFingerprint" TEXT NOT NULL,
 "snapshotJson" JSONB NOT NULL, "rowCount" INTEGER NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'SUBMITTED', "revision" INTEGER NOT NULL DEFAULT 1,
 "submittedByUserId" TEXT NOT NULL, "reviewedByUserId" TEXT, "decisionReason" TEXT, "reviewedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "SycebnlMigrationReview_check" CHECK (
  "rowCount" BETWEEN 1 AND 2000 AND "referenceRevision">0 AND "revision">0
  AND "sourceFingerprint" ~ '^[a-f0-9]{64}$'
  AND "dateFrom" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND "dateTo" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  AND "dateFrom"<="dateTo"
  AND (("status"='SUBMITTED' AND "reviewedByUserId" IS NULL AND "reviewedAt" IS NULL AND "decisionReason" IS NULL)
    OR ("status" IN ('REVIEWED','RETURNED') AND "reviewedByUserId" IS NOT NULL AND "reviewedByUserId"<>"submittedByUserId"
        AND "reviewedAt" IS NOT NULL AND "decisionReason" IS NOT NULL AND length(btrim("decisionReason")) BETWEEN 5 AND 1000))
 )
);
CREATE UNIQUE INDEX "EnterpriseSycebnlMigrationReview_organizationId_id_key" ON "EnterpriseSycebnlMigrationReview"("organizationId","id");
CREATE INDEX "SycebnlMigrationReview_period_idx" ON "EnterpriseSycebnlMigrationReview"("organizationId","dateFrom","dateTo","createdAt");
