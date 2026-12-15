-- Additive compatibility guard. No storage object is deleted or moved.
CREATE TABLE "AnnouncementLegacyAsset" (
  "storagePath" TEXT NOT NULL,
  "sharedPublic" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AnnouncementLegacyAsset_pkey" PRIMARY KEY ("storagePath")
);
WITH historical_refs AS (
  SELECT (regexp_matches("content", $rx$/api/public/publication-images/(publications/[A-Za-z0-9_-]{1,120}/[a-f0-9-]{36}\.(?:png|jpg|webp))$rx$, 'g'))[1] AS path FROM "Announcement"
  UNION
  SELECT (regexp_matches("content", $rx$/api/public/publication-images/(publications/[A-Za-z0-9_-]{1,120}/[a-f0-9-]{36}\.(?:png|jpg|webp))$rx$, 'g'))[1] AS path FROM "AnnouncementRevision"
),
public_refs AS (
  SELECT (regexp_matches("content", $rx$/api/public/publication-images/(publications/[A-Za-z0-9_-]{1,120}/[a-f0-9-]{36}\.(?:png|jpg|webp))$rx$, 'g'))[1] AS path FROM "PublicPublication" WHERE "published" = true
)
INSERT INTO "AnnouncementLegacyAsset" ("storagePath", "sharedPublic")
SELECT historical_refs.path, EXISTS(SELECT 1 FROM public_refs WHERE public_refs.path = historical_refs.path)
FROM historical_refs ON CONFLICT ("storagePath") DO NOTHING;

CREATE INDEX "AnnouncementMedia_storagePath_status_idx" ON "AnnouncementMedia"("storagePath", "status");
CREATE INDEX "AnnouncementMedia_announcementId_storagePath_idx" ON "AnnouncementMedia"("announcementId", "storagePath");
