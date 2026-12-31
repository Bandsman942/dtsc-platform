-- Historical useCompanyContext is deliberately not treated as consent.
ALTER TABLE "ChatConversationPreference"
  ADD COLUMN "useAccountProfile" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "useProfessionalProfile" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "usePersonalActivities" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "useHistory" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "useConnectedApps" BOOLEAN NOT NULL DEFAULT TRUE;
