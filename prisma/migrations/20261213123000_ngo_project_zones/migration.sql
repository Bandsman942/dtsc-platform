-- Supplement the existing project.siteId with auditable operational zones.
CREATE TABLE "EnterpriseNgoProjectZone" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "projectId" TEXT NOT NULL, "siteId" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'ACTIVE', "revision" INTEGER NOT NULL DEFAULT 1, "reason" TEXT NOT NULL,
 "createdByUserId" TEXT NOT NULL, "updatedByUserId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoProjectZone_project_fkey" FOREIGN KEY("organizationId","projectId") REFERENCES "EnterpriseProject"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoProjectZone_site_fkey" FOREIGN KEY("organizationId","siteId") REFERENCES "EnterpriseSite"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoProjectZone_state_check" CHECK("status" IN ('ACTIVE','INACTIVE') AND "revision">0 AND length(btrim("reason")) BETWEEN 5 AND 500)
);
CREATE UNIQUE INDEX "NgoProjectZone_scope_key" ON "EnterpriseNgoProjectZone"("organizationId","projectId","siteId");
CREATE INDEX "NgoProjectZone_site_idx" ON "EnterpriseNgoProjectZone"("organizationId","siteId","status");
CREATE INDEX "NgoProjectZone_project_idx" ON "EnterpriseNgoProjectZone"("organizationId","projectId","status");
