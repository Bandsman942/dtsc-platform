-- A visitor may leave a phone number instead of an email address (#1391).
ALTER TABLE "ContactMessage" ALTER COLUMN "email" DROP NOT NULL;
