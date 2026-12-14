-- Retain a user's withdrawal; a subsequent administrator action cannot override it.
ALTER TABLE "EnterpriseNgoAssociationAccount" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1,
 ADD COLUMN "revokedAt" TIMESTAMP(3),
 ADD CONSTRAINT "NgoAssocAccount_revision_check" CHECK ("revision">0);
