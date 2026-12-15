-- Additive only; existing accounts have no new profile sharing by default.
ALTER TABLE "User" ADD COLUMN "profileCoverStoragePath" TEXT,
ADD COLUMN "profileSharedFields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
