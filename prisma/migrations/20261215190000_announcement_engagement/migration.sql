-- Additive engagement tables. Historical approximate viewCount is retained, not backfilled as unique readers.
CREATE TABLE "AnnouncementBookmark" (
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnnouncementBookmark_pkey" PRIMARY KEY ("announcementId","userId"),
    CONSTRAINT "AnnouncementBookmark_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AnnouncementBookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AnnouncementBookmark_userId_createdAt_idx" ON "AnnouncementBookmark"("userId","createdAt");
CREATE TABLE "AnnouncementReader" (
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnnouncementReader_pkey" PRIMARY KEY ("announcementId","userId"),
    CONSTRAINT "AnnouncementReader_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AnnouncementReader_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AnnouncementReader_userId_idx" ON "AnnouncementReader"("userId");
