CREATE TABLE "DtscPublicSiteContent" (
  "section" TEXT NOT NULL,
  "itemsJson" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DtscPublicSiteContent_pkey" PRIMARY KEY ("section")
);
