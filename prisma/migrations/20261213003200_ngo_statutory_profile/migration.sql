ALTER TABLE "EnterpriseNgoAssociationAffiliation"
 ADD COLUMN "statutoryCategory" TEXT,
 ADD COLUMN "renewalDueOn" TEXT,
 ADD COLUMN "lastRenewalOn" TEXT;
ALTER TABLE "EnterpriseNgoAssociationAffiliation" ADD CONSTRAINT "NgoAffiliation_statutory_profile_check" CHECK (
 ("kind"='MEMBER' OR ("statutoryCategory" IS NULL AND "renewalDueOn" IS NULL AND "lastRenewalOn" IS NULL))
 AND ("statutoryCategory" IS NULL OR length(btrim("statutoryCategory")) BETWEEN 2 AND 100)
 AND ("renewalDueOn" IS NULL OR "renewalDueOn" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
 AND ("lastRenewalOn" IS NULL OR "lastRenewalOn" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
 AND ("renewalDueOn" IS NULL OR "lastRenewalOn" IS NULL OR "renewalDueOn">"lastRenewalOn")
);
