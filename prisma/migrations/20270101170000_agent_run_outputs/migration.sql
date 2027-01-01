-- Lot 9 4/5 (#1509): documents and action drafts produced by the agent. Additive.
-- CreateTable
CREATE TABLE "AiAgentRunOutput" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "format" TEXT,
    "content" TEXT,
    "toolCode" TEXT,
    "argumentsJson" JSONB,
    "messageId" TEXT,
    "enterpriseMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiAgentRunOutput_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiAgentRunOutput_runId_createdAt_idx" ON "AiAgentRunOutput"("runId", "createdAt");

-- AddForeignKey
ALTER TABLE "AiAgentRunOutput" ADD CONSTRAINT "AiAgentRunOutput_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AiAgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
