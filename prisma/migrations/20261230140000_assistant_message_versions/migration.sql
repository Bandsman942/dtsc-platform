-- Lot 8 1/4 (#1479): versions of assistant messages. Additive only; existing rows keep NULL and stay displayed.
-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "supersededAt" TIMESTAMP(3),
ADD COLUMN     "supersededBranchOfId" TEXT,
ADD COLUMN     "versionOfId" TEXT;

-- AlterTable
ALTER TABLE "EnterpriseAiMessage" ADD COLUMN     "supersededAt" TIMESTAMP(3),
ADD COLUMN     "supersededBranchOfId" TEXT,
ADD COLUMN     "versionOfId" TEXT;

-- CreateIndex
CREATE INDEX "Message_conversationId_supersededAt_createdAt_idx" ON "Message"("conversationId", "supersededAt", "createdAt");

-- CreateIndex
CREATE INDEX "Message_conversationId_supersededBranchOfId_idx" ON "Message"("conversationId", "supersededBranchOfId");

-- CreateIndex
CREATE INDEX "Message_versionOfId_idx" ON "Message"("versionOfId");

-- CreateIndex
CREATE INDEX "EnterpriseAiMessage_conversationId_supersededAt_createdAt_idx" ON "EnterpriseAiMessage"("conversationId", "supersededAt", "createdAt");

-- CreateIndex
CREATE INDEX "EnterpriseAiMessage_conversationId_supersededBranchOfId_idx" ON "EnterpriseAiMessage"("conversationId", "supersededBranchOfId");

-- CreateIndex
CREATE INDEX "EnterpriseAiMessage_versionOfId_idx" ON "EnterpriseAiMessage"("versionOfId");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_versionOfId_fkey" FOREIGN KEY ("versionOfId") REFERENCES "Message"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnterpriseAiMessage" ADD CONSTRAINT "EnterpriseAiMessage_versionOfId_fkey" FOREIGN KEY ("versionOfId") REFERENCES "EnterpriseAiMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

