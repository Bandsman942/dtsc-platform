CREATE TABLE "DtscPublicIdentity" (
  "id" TEXT NOT NULL DEFAULT 'global',
  "valuesJson" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DtscPublicIdentity_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DtscPublicIdentity_single_row" CHECK ("id" = 'global')
);
