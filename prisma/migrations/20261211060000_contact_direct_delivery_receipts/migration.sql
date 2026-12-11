-- Additive: existing read receipts remain the canonical read evidence.
CREATE TABLE "CollaborationMessageDelivery" (
  "id" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CollaborationMessageDelivery_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CollaborationMessageDelivery_messageId_userId_key" ON "CollaborationMessageDelivery"("messageId", "userId");
CREATE INDEX "CollaborationMessageDelivery_groupId_userId_deliveredAt_idx" ON "CollaborationMessageDelivery"("groupId", "userId", "deliveredAt");
ALTER TABLE "CollaborationMessageDelivery" ADD CONSTRAINT "CollaborationMessageDelivery_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "CollaborationGroupMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CollaborationMessageDelivery" ADD CONSTRAINT "CollaborationMessageDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
