-- Measurable output targets, not claimed social impact.
CREATE TABLE "EnterpriseNgoProjectIndicator" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "projectId" TEXT NOT NULL,
 "reference" TEXT NOT NULL, "metric" TEXT NOT NULL, "periodStart" DATE NOT NULL, "periodEnd" DATE NOT NULL,
 "target" INTEGER NOT NULL, "status" TEXT NOT NULL DEFAULT 'ACTIVE', "revision" INTEGER NOT NULL DEFAULT 1,
 "createdByUserId" TEXT NOT NULL, "updatedByUserId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoIndicator_project_fkey" FOREIGN KEY ("organizationId","projectId") REFERENCES "EnterpriseProject"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoIndicator_metric_check" CHECK ("metric" IN ('VERIFIED_INTERVENTIONS','DISTINCT_SERVED_PROFILES')),
 CONSTRAINT "NgoIndicator_state_check" CHECK ("status" IN ('ACTIVE','ARCHIVED') AND "revision">0 AND "target">0 AND "target"<=1000000000 AND "periodEnd">="periodStart")
);
CREATE UNIQUE INDEX "NgoIndicator_reference_key" ON "EnterpriseNgoProjectIndicator"("organizationId","reference");
CREATE UNIQUE INDEX "NgoIndicator_scope_key" ON "EnterpriseNgoProjectIndicator"("organizationId","projectId","metric","periodStart","periodEnd");
CREATE INDEX "NgoIndicator_project_idx" ON "EnterpriseNgoProjectIndicator"("organizationId","projectId","status","periodStart");
