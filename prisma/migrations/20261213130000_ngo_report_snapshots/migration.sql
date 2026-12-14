CREATE TABLE "EnterpriseNgoReportSnapshot" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "projectId" TEXT, "programId" TEXT,
 "scopeKind" TEXT NOT NULL, "scopeId" TEXT NOT NULL, "reference" TEXT NOT NULL, "version" INTEGER NOT NULL,
 "idempotencyKey" TEXT NOT NULL, "periodStart" DATE NOT NULL, "periodEnd" DATE NOT NULL,
 "scopeReference" TEXT NOT NULL, "scopeName" TEXT NOT NULL, "reason" TEXT NOT NULL,
 "csvFr" TEXT NOT NULL, "csvEn" TEXT NOT NULL, "fingerprint" TEXT NOT NULL,
 "createdByUserId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "NgoReport_project_fkey" FOREIGN KEY("organizationId","projectId") REFERENCES "EnterpriseProject"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoReport_program_fkey" FOREIGN KEY("organizationId","programId") REFERENCES "EnterpriseNgoProgram"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoReport_scope_check" CHECK(("scopeKind"='PROJECT' AND "projectId" IS NOT NULL AND "projectId"="scopeId" AND "programId" IS NULL) OR ("scopeKind"='PROGRAM' AND "programId" IS NOT NULL AND "programId"="scopeId" AND "projectId" IS NULL)),
 CONSTRAINT "NgoReport_content_check" CHECK("version">0 AND "periodStart"<="periodEnd" AND length(btrim("reason")) BETWEEN 5 AND 500 AND "fingerprint" ~ '^[a-f0-9]{64}$' AND octet_length("csvFr") BETWEEN 1 AND 2097152 AND octet_length("csvEn") BETWEEN 1 AND 2097152)
);
CREATE UNIQUE INDEX "NgoReport_reference_key" ON "EnterpriseNgoReportSnapshot"("organizationId","reference");
CREATE UNIQUE INDEX "NgoReport_request_key" ON "EnterpriseNgoReportSnapshot"("organizationId","scopeKind","scopeId","idempotencyKey");
CREATE UNIQUE INDEX "NgoReport_version_key" ON "EnterpriseNgoReportSnapshot"("organizationId","scopeKind","scopeId","periodStart","periodEnd","version");
CREATE INDEX "NgoReport_scope_idx" ON "EnterpriseNgoReportSnapshot"("organizationId","scopeKind","scopeId","createdAt");
-- Snapshot contents are append-only even if an application path accidentally tries an update.
CREATE FUNCTION "NgoReport_reject_update"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'NGO report snapshot is immutable'; END;
$$;
CREATE TRIGGER "NgoReport_immutable" BEFORE UPDATE ON "EnterpriseNgoReportSnapshot" FOR EACH ROW EXECUTE FUNCTION "NgoReport_reject_update"();
