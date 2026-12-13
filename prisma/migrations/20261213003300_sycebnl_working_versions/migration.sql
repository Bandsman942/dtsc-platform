CREATE TABLE "EnterpriseSycebnlWorkingVersion" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "reviewId" TEXT NOT NULL, "kind" TEXT NOT NULL,
 "version" INTEGER NOT NULL, "sourceFingerprint" TEXT NOT NULL, "payloadJson" JSONB NOT NULL,
 "createdByUserId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "SycebnlWorkingVersion_review_fkey" FOREIGN KEY ("organizationId","reviewId") REFERENCES "EnterpriseSycebnlMigrationReview"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "SycebnlWorkingVersion_check" CHECK ("kind" IN ('NOTES','CASH_FLOW') AND "version">0 AND "sourceFingerprint" ~ '^[a-f0-9]{64}$')
);
CREATE UNIQUE INDEX "SycebnlWorkingVersion_revision_key" ON "EnterpriseSycebnlWorkingVersion"("organizationId","reviewId","kind","version");
