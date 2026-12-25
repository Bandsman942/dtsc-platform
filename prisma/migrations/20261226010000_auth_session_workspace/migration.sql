-- #1401: the session registry keeps the workspace chosen last and the time of the last MFA proof.
-- Additive: sessions already open keep revision 0 and go on with the workspace of their cookie.
ALTER TABLE "AuthSession"
  ADD COLUMN "activeContext" TEXT,
  ADD COLUMN "activeOrganizationId" TEXT,
  ADD COLUMN "contextRevision" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "mfaVerifiedAt" TIMESTAMP(3);
