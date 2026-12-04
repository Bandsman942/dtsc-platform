CREATE TABLE "CollaborationPrivateDraft" (
  "memberId" TEXT NOT NULL,
  "content" VARCHAR(4000) NOT NULL,
  "revision" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CollaborationPrivateDraft_pkey" PRIMARY KEY ("memberId")
);
ALTER TABLE "CollaborationPrivateDraft" ADD CONSTRAINT "CollaborationPrivateDraft_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "CollaborationGroupMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
