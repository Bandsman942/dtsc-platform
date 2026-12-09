CREATE TABLE "AssistantPrivateResearchCheckpoint" (
  "enterpriseMessageId" TEXT PRIMARY KEY REFERENCES "EnterpriseAiMessage"("id") ON DELETE CASCADE,
  "organizationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "checkpoint" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AssistantPrivateResearchCheckpoint_owner_idx" ON "AssistantPrivateResearchCheckpoint"("organizationId","userId");
