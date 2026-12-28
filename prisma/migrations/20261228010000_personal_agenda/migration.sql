ALTER TABLE "ChatConversationPreference"
  ADD COLUMN "usePersonalMemory" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "usePersonalAgenda" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "focusDocumentId" TEXT;

-- A personal appointment is never an internal calendar event.
CREATE TABLE "PersonalAgendaEntry" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PersonalAgendaEntry_interval" CHECK ("endsAt" > "startsAt")
);
CREATE INDEX "PersonalAgendaEntry_userId_cancelledAt_startsAt_idx"
  ON "PersonalAgendaEntry"("userId", "cancelledAt", "startsAt");
