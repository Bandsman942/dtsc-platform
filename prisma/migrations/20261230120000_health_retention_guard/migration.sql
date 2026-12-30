-- #1476 (audit E4): an organization that still holds patients or health
-- documents cannot be hard-deleted, because 56 health and pharmacy tables
-- reference "Organization" with ON DELETE CASCADE. The application archives
-- organizations and never deletes them; this guard stops a manual DELETE from
-- erasing medical data. A deliberate purge sets, in the same transaction:
--   SET LOCAL dtsc.allow_health_purge = 'on';
CREATE OR REPLACE FUNCTION "dtsc_guard_organization_health_delete"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF coalesce(current_setting('dtsc.allow_health_purge', true), '') = 'on' THEN
    RETURN OLD;
  END IF;
  IF EXISTS (SELECT 1 FROM "HealthPatient" WHERE "organizationId" = OLD."id")
     OR EXISTS (SELECT 1 FROM "HealthDocument" WHERE "organizationId" = OLD."id") THEN
    RAISE EXCEPTION 'HEALTH_DATA_RETENTION: organization % still holds health records; archive it instead', OLD."id"
      USING ERRCODE = '23001', HINT = 'Archive the organization, or SET LOCAL dtsc.allow_health_purge = ''on'' for a deliberate purge.';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS "dtsc_guard_organization_health_delete" ON "Organization";
CREATE TRIGGER "dtsc_guard_organization_health_delete"
  BEFORE DELETE ON "Organization"
  FOR EACH ROW EXECUTE FUNCTION "dtsc_guard_organization_health_delete"();
