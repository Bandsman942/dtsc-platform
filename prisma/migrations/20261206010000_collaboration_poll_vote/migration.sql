CREATE TABLE "CollaborationPollVote" (
  "id" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "option" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CollaborationPollVote_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CollaborationPollVote_option_check" CHECK ("option" BETWEEN 0 AND 7)
);
CREATE UNIQUE INDEX "CollaborationPollVote_messageId_memberId_key" ON "CollaborationPollVote"("messageId", "memberId");
CREATE INDEX "CollaborationPollVote_memberId_idx" ON "CollaborationPollVote"("memberId");
ALTER TABLE "CollaborationPollVote" ADD CONSTRAINT "CollaborationPollVote_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "CollaborationGroupMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CollaborationPollVote" ADD CONSTRAINT "CollaborationPollVote_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "CollaborationGroupMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
