-- CreateTable
CREATE TABLE "AssistantAttachment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT,
    "surface" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageBucket" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "extractedText" TEXT,
    "messageId" TEXT,
    "enterpriseMessageId" TEXT,
    "linkedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistantAttachment_userId_surface_createdAt_idx" ON "AssistantAttachment"("userId", "surface", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantAttachment_messageId_idx" ON "AssistantAttachment"("messageId");

-- CreateIndex
CREATE INDEX "AssistantAttachment_enterpriseMessageId_idx" ON "AssistantAttachment"("enterpriseMessageId");

-- CreateIndex
CREATE INDEX "AssistantAttachment_createdAt_idx" ON "AssistantAttachment"("createdAt");

-- AddForeignKey
ALTER TABLE "AssistantAttachment" ADD CONSTRAINT "AssistantAttachment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantAttachment" ADD CONSTRAINT "AssistantAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantAttachment" ADD CONSTRAINT "AssistantAttachment_enterpriseMessageId_fkey" FOREIGN KEY ("enterpriseMessageId") REFERENCES "EnterpriseAiMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
