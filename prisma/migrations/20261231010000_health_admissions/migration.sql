CREATE TABLE "HealthAdmission" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "requestKey" TEXT NOT NULL,
  "admissionType" TEXT NOT NULL CHECK ("admissionType" IN ('AMBULATORY','INPATIENT','EMERGENCY')),
  "status" TEXT NOT NULL DEFAULT 'OPEN' CHECK ("status" IN ('OPEN','DISCHARGED','CANCELLED')),
  "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
  "admittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  "createdById" TEXT NOT NULL,
  "closedById" TEXT,
  CONSTRAINT "HealthAdmission_closure_check" CHECK (
    ("status" = 'OPEN' AND "closedAt" IS NULL AND "closedById" IS NULL)
    OR ("status" <> 'OPEN' AND "closedAt" IS NOT NULL AND "closedById" IS NOT NULL AND "closedAt" >= "admittedAt")
  ),
  CONSTRAINT "HealthAdmission_organizationId_patientId_fkey" FOREIGN KEY ("organizationId","patientId") REFERENCES "HealthPatient"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "HealthAdmission_organizationId_patientId_requestKey_key" ON "HealthAdmission"("organizationId","patientId","requestKey");
CREATE INDEX "HealthAdmission_organizationId_patientId_admittedAt_id_idx" ON "HealthAdmission"("organizationId","patientId","admittedAt","id");
CREATE UNIQUE INDEX "HealthAdmission_one_open_per_patient" ON "HealthAdmission"("organizationId","patientId") WHERE "status" = 'OPEN';
