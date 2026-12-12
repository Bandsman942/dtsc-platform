-- Classification only: legacy/non-ONG agreements remain NULL (not classified).
ALTER TABLE "EnterpriseContract" ADD COLUMN "ngoRestrictionType" TEXT, ADD COLUMN "ngoRestrictionNote" TEXT;
ALTER TABLE "EnterpriseContract" ADD CONSTRAINT "EnterpriseContract_ngo_restriction_check" CHECK (
  ("ngoRestrictionType" IS NULL AND "ngoRestrictionNote" IS NULL)
  OR (
    "contractType" IN ('NGO_GRANT_AGREEMENT','NGO_DONATION_AGREEMENT')
    AND "ngoRestrictionType" IS NOT NULL
    AND (
      ("ngoRestrictionType" = 'RESTRICTED' AND "ngoRestrictionNote" IS NOT NULL AND length(btrim("ngoRestrictionNote")) BETWEEN 3 AND 4000)
      OR ("ngoRestrictionType" = 'UNRESTRICTED' AND "ngoRestrictionNote" IS NULL)
    )
  )
);
