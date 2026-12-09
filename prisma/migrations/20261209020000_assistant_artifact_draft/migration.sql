CREATE TABLE "AssistantArtifactDraft" (
 "id" TEXT PRIMARY KEY,
 "personalMessageId" TEXT UNIQUE REFERENCES "Message"("id") ON DELETE CASCADE,
 "enterpriseMessageId" TEXT UNIQUE REFERENCES "EnterpriseAiMessage"("id") ON DELETE CASCADE,
 "organizationId" TEXT,
 "userId" TEXT NOT NULL,
 "baseRevision" INTEGER NOT NULL,
 "baseHash" TEXT NOT NULL,
 "revision" INTEGER NOT NULL DEFAULT 1,
 "title" TEXT NOT NULL,
 "content" TEXT NOT NULL,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AssistantArtifactDraft_source_check" CHECK (("personalMessageId" IS NULL) <> ("enterpriseMessageId" IS NULL))
);
CREATE INDEX "AssistantArtifactDraft_owner_idx" ON "AssistantArtifactDraft"("userId","organizationId");
