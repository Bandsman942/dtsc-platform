-- Operational service declarations only; no stock, accounting or clinical data.
CREATE UNIQUE INDEX "NgoEnrollment_tenant_id_key" ON "EnterpriseNgoBeneficiaryEnrollment"("organizationId","id");
CREATE TABLE "EnterpriseNgoFieldIntervention" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "enrollmentId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "occurredOn" DATE NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'REPORTED',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdByUserId" TEXT NOT NULL,
  "verifiedAt" TIMESTAMP(3),
  "verifiedByUserId" TEXT,
  "voidedAt" TIMESTAMP(3),
  "voidedByUserId" TEXT,
  "voidReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EnterpriseNgoFieldIntervention_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NgoIntervention_kind_check" CHECK ("kind" IN ('AWARENESS','TRAINING','ACCOMPANIMENT','REFERRAL','FOLLOW_UP')),
  CONSTRAINT "NgoIntervention_revision_check" CHECK ("revision" >= 1),
  CONSTRAINT "NgoIntervention_verification_check" CHECK (
    ("verifiedAt" IS NULL AND "verifiedByUserId" IS NULL)
    OR ("verifiedAt" IS NOT NULL AND "verifiedByUserId" IS NOT NULL AND "verifiedByUserId" <> "createdByUserId")
  ),
  CONSTRAINT "NgoIntervention_status_check" CHECK (
    ("status" = 'REPORTED' AND "verifiedAt" IS NULL AND "voidedAt" IS NULL AND "voidedByUserId" IS NULL AND "voidReason" IS NULL)
    OR ("status" = 'VERIFIED' AND "verifiedAt" IS NOT NULL AND "voidedAt" IS NULL AND "voidedByUserId" IS NULL AND "voidReason" IS NULL)
    OR ("status" = 'VOIDED' AND "voidedAt" IS NOT NULL AND "voidedByUserId" IS NOT NULL AND "voidReason" IS NOT NULL AND "voidReason" IN ('ENTRY_ERROR','DUPLICATE','NOT_DELIVERED','OTHER'))
  ),
  CONSTRAINT "NgoIntervention_enrollment_fkey" FOREIGN KEY ("organizationId","enrollmentId") REFERENCES "EnterpriseNgoBeneficiaryEnrollment"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoIntervention_reference_key" ON "EnterpriseNgoFieldIntervention"("organizationId","reference");
CREATE UNIQUE INDEX "NgoIntervention_idempotency_key" ON "EnterpriseNgoFieldIntervention"("organizationId","idempotencyKey");
CREATE INDEX "NgoIntervention_enrollment_date_idx" ON "EnterpriseNgoFieldIntervention"("organizationId","enrollmentId","occurredOn");
CREATE INDEX "NgoIntervention_status_date_idx" ON "EnterpriseNgoFieldIntervention"("organizationId","status","occurredOn");
