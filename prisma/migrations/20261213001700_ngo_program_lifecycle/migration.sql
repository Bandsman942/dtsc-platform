ALTER TABLE "EnterpriseNgoProgram" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ACTIVE', ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1, ADD COLUMN "updatedByUserId" TEXT;
ALTER TABLE "EnterpriseNgoProgram" ADD CONSTRAINT "NgoProgram_lifecycle_check" CHECK ("status" IN ('ACTIVE','CLOSED') AND "revision">0);
