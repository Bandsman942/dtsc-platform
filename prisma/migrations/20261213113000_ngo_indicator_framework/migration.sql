-- Logical framework documentation and a frozen, prior-period output baseline.
-- Existing targets have no inferred baseline or invented framework.
ALTER TABLE "EnterpriseNgoProjectIndicator"
 ADD COLUMN "outputStatement" TEXT,
 ADD COLUMN "expectedOutcome" TEXT,
 ADD COLUMN "assumptions" TEXT,
 ADD COLUMN "baselinePeriodStart" DATE,
 ADD COLUMN "baselinePeriodEnd" DATE,
 ADD COLUMN "baselineValue" INTEGER,
 ADD COLUMN "baselineCapturedAt" TIMESTAMP(3);
ALTER TABLE "EnterpriseNgoProjectIndicator" ADD CONSTRAINT "NgoIndicator_framework_check" CHECK (
 (("outputStatement" IS NULL AND "expectedOutcome" IS NULL AND "assumptions" IS NULL)
 OR ("outputStatement" IS NOT NULL AND "expectedOutcome" IS NOT NULL AND "assumptions" IS NOT NULL
 AND length(btrim("outputStatement")) BETWEEN 5 AND 500
 AND length(btrim("expectedOutcome")) BETWEEN 5 AND 500
 AND length(btrim("assumptions")) BETWEEN 5 AND 1000))
 AND (("baselinePeriodStart" IS NULL AND "baselinePeriodEnd" IS NULL AND "baselineValue" IS NULL AND "baselineCapturedAt" IS NULL)
 OR ("outputStatement" IS NOT NULL AND "baselinePeriodStart" IS NOT NULL AND "baselinePeriodEnd" IS NOT NULL
 AND "baselineValue" IS NOT NULL AND "baselineCapturedAt" IS NOT NULL AND "baselineValue">=0
 AND "baselinePeriodStart"<="baselinePeriodEnd" AND "baselinePeriodEnd"<"periodStart"))
);
