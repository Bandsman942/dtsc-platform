-- #1512. Records of the internal registers are put away instead of being erased.
-- This table keeps who did it, when, why, and the state to give back. No existing row changes.
CREATE TABLE "DtscRecordArchive" (
    "id" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "register" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "previousStatus" TEXT NOT NULL,
    "reason" TEXT,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedById" TEXT,
    "restoredAt" TIMESTAMP(3),
    "restoredById" TEXT,

    CONSTRAINT "DtscRecordArchive_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DtscRecordArchive_section_register_recordId_archivedAt_idx" ON "DtscRecordArchive"("section", "register", "recordId", "archivedAt");
CREATE INDEX "DtscRecordArchive_archivedById_idx" ON "DtscRecordArchive"("archivedById");
CREATE INDEX "DtscRecordArchive_restoredById_idx" ON "DtscRecordArchive"("restoredById");

ALTER TABLE "DtscRecordArchive" ADD CONSTRAINT "DtscRecordArchive_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DtscRecordArchive" ADD CONSTRAINT "DtscRecordArchive_restoredById_fkey" FOREIGN KEY ("restoredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
