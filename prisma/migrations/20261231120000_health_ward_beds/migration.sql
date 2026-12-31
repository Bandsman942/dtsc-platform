CREATE UNIQUE INDEX "HealthAdmission_organizationId_id_key" ON "HealthAdmission"("organizationId","id");
CREATE INDEX "HealthAdmission_organizationId_status_admittedAt_id_idx" ON "HealthAdmission"("organizationId","status","admittedAt","id");
CREATE TABLE "HealthBed" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "departmentId" TEXT NOT NULL,
  "code" TEXT NOT NULL CHECK (length("code") BETWEEN 1 AND 40),
  "status" TEXT NOT NULL DEFAULT 'ACTIVE' CHECK ("status" IN ('ACTIVE','OUT_OF_SERVICE','ARCHIVED')),
  "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  CONSTRAINT "HealthBed_organizationId_departmentId_fkey" FOREIGN KEY ("organizationId","departmentId") REFERENCES "EnterpriseDepartment"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "HealthBed_organizationId_id_key" ON "HealthBed"("organizationId","id");
CREATE UNIQUE INDEX "HealthBed_organizationId_code_key" ON "HealthBed"("organizationId","code");
CREATE INDEX "HealthBed_organizationId_status_code_idx" ON "HealthBed"("organizationId","status","code");
CREATE INDEX "HealthBed_organizationId_departmentId_idx" ON "HealthBed"("organizationId","departmentId");

CREATE TABLE "HealthBedAssignment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "admissionId" TEXT NOT NULL,
  "bedId" TEXT NOT NULL,
  "requestKey" TEXT NOT NULL,
  "unitLabelFr" TEXT NOT NULL,
  "unitLabelEn" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "releasedAt" TIMESTAMP(3),
  "releaseReason" TEXT,
  "createdById" TEXT NOT NULL,
  "releasedById" TEXT,
  CONSTRAINT "HealthBedAssignment_release_check" CHECK (
    ("releasedAt" IS NULL AND "releaseReason" IS NULL AND "releasedById" IS NULL) OR
    ("releasedAt" IS NOT NULL AND "releasedAt" >= "startedAt" AND "releaseReason" IS NOT NULL AND "releaseReason" IN ('TRANSFERRED','DISCHARGED','CANCELLED') AND "releasedById" IS NOT NULL)
  ),
  CONSTRAINT "HealthBedAssignment_organizationId_admissionId_fkey" FOREIGN KEY ("organizationId","admissionId") REFERENCES "HealthAdmission"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "HealthBedAssignment_organizationId_bedId_fkey" FOREIGN KEY ("organizationId","bedId") REFERENCES "HealthBed"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "HealthBedAssignment_org_admission_request_key" ON "HealthBedAssignment"("organizationId","admissionId","requestKey");
CREATE INDEX "HealthBedAssignment_org_admission_started_idx" ON "HealthBedAssignment"("organizationId","admissionId","startedAt","id");
CREATE INDEX "HealthBedAssignment_org_bed_started_idx" ON "HealthBedAssignment"("organizationId","bedId","startedAt","id");
CREATE UNIQUE INDEX "HealthBedAssignment_one_open_per_bed" ON "HealthBedAssignment"("organizationId","bedId") WHERE "releasedAt" IS NULL;
CREATE UNIQUE INDEX "HealthBedAssignment_one_open_per_admission" ON "HealthBedAssignment"("organizationId","admissionId") WHERE "releasedAt" IS NULL;
