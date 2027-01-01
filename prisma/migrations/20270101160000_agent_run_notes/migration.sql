-- Lot 9 3/5 (#1509): messages the person writes while the agent works. Additive.
-- CreateTable
CREATE TABLE "AiAgentRunNote" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "stepIndex" INTEGER,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiAgentRunNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiAgentRunNote_runId_status_createdAt_idx" ON "AiAgentRunNote"("runId", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "AiAgentRunNote" ADD CONSTRAINT "AiAgentRunNote_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AiAgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
