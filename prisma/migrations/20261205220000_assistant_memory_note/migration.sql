CREATE TABLE "AssistantMemoryNote" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT,
    "scope" TEXT NOT NULL,
    "contextKey" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AssistantMemoryNote_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AssistantMemoryNote_scope_check" CHECK ("scope" IN ('personal','enterprise') AND ("scope" <> 'enterprise' OR "organizationId" IS NOT NULL)),
    CONSTRAINT "AssistantMemoryNote_context_check" CHECK ("contextKey" = "scope" || ':' || CASE WHEN "organizationId" IS NULL THEN 'global' ELSE 'org:' || "organizationId" END),
    CONSTRAINT "AssistantMemoryNote_revision_check" CHECK ("revision" > 0)
);
CREATE UNIQUE INDEX "AssistantMemoryNote_userId_contextKey_key" ON "AssistantMemoryNote"("userId", "contextKey");
CREATE INDEX "AssistantMemoryNote_organizationId_idx" ON "AssistantMemoryNote"("organizationId");
ALTER TABLE "AssistantMemoryNote" ADD CONSTRAINT "AssistantMemoryNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantMemoryNote" ADD CONSTRAINT "AssistantMemoryNote_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
