CREATE TABLE "EnterpriseMeetingPrivateNote" (
 "id" TEXT NOT NULL,
 "organizationId" TEXT NOT NULL,
 "meetingId" TEXT NOT NULL,
 "userId" TEXT NOT NULL,
 "content" TEXT NOT NULL,
 "revision" INTEGER NOT NULL DEFAULT 1,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "EnterpriseMeetingPrivateNote_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "EnterpriseMeetingPrivateNote_meeting_fkey" FOREIGN KEY ("meetingId") REFERENCES "EnterpriseMeeting"("id") ON DELETE CASCADE,
 CONSTRAINT "EnterpriseMeetingPrivateNote_revision_check" CHECK ("revision" > 0),
 CONSTRAINT "EnterpriseMeetingPrivateNote_content_check" CHECK (char_length("content") <= 20000)
);
CREATE UNIQUE INDEX "EnterpriseMeetingPrivateNote_scope_key" ON "EnterpriseMeetingPrivateNote"("organizationId","meetingId","userId");
