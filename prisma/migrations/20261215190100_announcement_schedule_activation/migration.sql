-- Explicit provenance excludes historical schedules from the new worker.
ALTER TABLE "Announcement" ADD COLUMN "scheduleRequestedAt" TIMESTAMP(3);
