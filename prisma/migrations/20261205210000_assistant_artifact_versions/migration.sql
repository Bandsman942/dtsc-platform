-- Additive private working-copy versions, tied to canonical message lifetimes.
CREATE TABLE "AssistantArtifactVersion" (
    "id" TEXT NOT NULL,
    "personalMessageId" TEXT,
    "enterpriseMessageId" TEXT,
    "organizationId" TEXT,
    "revision" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssistantArtifactVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AssistantArtifactVersion_one_source" CHECK (
      ("personalMessageId" IS NOT NULL AND "enterpriseMessageId" IS NULL)
      OR ("personalMessageId" IS NULL AND "enterpriseMessageId" IS NOT NULL AND "organizationId" IS NOT NULL)
    ),
    CONSTRAINT "AssistantArtifactVersion_revision_bound" CHECK ("revision" BETWEEN 1 AND 30)
);
CREATE UNIQUE INDEX "AssistantArtifactVersion_personalMessageId_revision_key" ON "AssistantArtifactVersion"("personalMessageId", "revision");
CREATE UNIQUE INDEX "AssistantArtifactVersion_enterpriseMessageId_revision_key" ON "AssistantArtifactVersion"("enterpriseMessageId", "revision");
ALTER TABLE "AssistantArtifactVersion" ADD CONSTRAINT "AssistantArtifactVersion_personalMessageId_fkey" FOREIGN KEY ("personalMessageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantArtifactVersion" ADD CONSTRAINT "AssistantArtifactVersion_enterpriseMessageId_fkey" FOREIGN KEY ("enterpriseMessageId") REFERENCES "EnterpriseAiMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
