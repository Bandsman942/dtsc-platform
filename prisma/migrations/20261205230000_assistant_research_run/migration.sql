CREATE TABLE "AssistantResearchRun" (
  "id" TEXT NOT NULL,
  "personalMessageId" TEXT,
  "enterpriseMessageId" TEXT,
  "organizationId" TEXT,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "plan" JSONB NOT NULL,
  "results" JSONB NOT NULL,
  "leaseUntil" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AssistantResearchRun_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantResearchRun_one_source" CHECK (
    ("personalMessageId" IS NOT NULL AND "enterpriseMessageId" IS NULL)
    OR ("personalMessageId" IS NULL AND "enterpriseMessageId" IS NOT NULL AND "organizationId" IS NOT NULL)
  ),
  CONSTRAINT "AssistantResearchRun_revision_check" CHECK ("revision" > 0)
);
CREATE UNIQUE INDEX "AssistantResearchRun_personalMessageId_key" ON "AssistantResearchRun"("personalMessageId");
CREATE UNIQUE INDEX "AssistantResearchRun_enterpriseMessageId_key" ON "AssistantResearchRun"("enterpriseMessageId");
ALTER TABLE "AssistantResearchRun" ADD CONSTRAINT "AssistantResearchRun_personalMessageId_fkey" FOREIGN KEY ("personalMessageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantResearchRun" ADD CONSTRAINT "AssistantResearchRun_enterpriseMessageId_fkey" FOREIGN KEY ("enterpriseMessageId") REFERENCES "EnterpriseAiMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
