-- Historical content snapshots start with future edits, no invented history.
CREATE TABLE "AnnouncementRevision" (
    "announcementId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "editorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "commentsEnabled" BOOLEAN NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnnouncementRevision_pkey" PRIMARY KEY ("announcementId","version"),
    CONSTRAINT "AnnouncementRevision_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AnnouncementRevision_announcementId_recordedAt_idx" ON "AnnouncementRevision"("announcementId","recordedAt");
