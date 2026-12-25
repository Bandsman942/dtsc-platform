-- Messages from the public site: who handled them, and whether their email left (#1393).
-- Additive only. Earlier messages keep a null "emailStatus": their delivery was never recorded.
ALTER TABLE "ContactMessage"
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'NEW',
  ADD COLUMN "handledAt" TIMESTAMP(3),
  ADD COLUMN "handledById" TEXT,
  ADD COLUMN "handledNote" TEXT,
  ADD COLUMN "emailStatus" TEXT,
  ADD COLUMN "emailError" TEXT,
  ADD COLUMN "emailAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "emailTriedAt" TIMESTAMP(3);

CREATE INDEX "ContactMessage_status_createdAt_idx" ON "ContactMessage"("status", "createdAt");
CREATE INDEX "ContactMessage_emailStatus_emailTriedAt_idx" ON "ContactMessage"("emailStatus", "emailTriedAt");
