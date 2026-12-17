-- Additive only; historical calendar events retain NULL recurrence metadata.
ALTER TABLE "InternalCalendarEvent"
 ADD COLUMN "recurrenceSeriesId" TEXT,
 ADD COLUMN "recurrenceIndex" INTEGER,
 ADD COLUMN "recurrenceCount" INTEGER,
 ADD COLUMN "recurrenceTimezone" TEXT,
 ADD COLUMN "recurrenceRequestHash" TEXT;
ALTER TABLE "InternalCalendarEvent" ADD CONSTRAINT "InternalCalendarEvent_series_check" CHECK (
 ("recurrenceSeriesId" IS NULL AND "recurrenceIndex" IS NULL AND "recurrenceCount" IS NULL AND "recurrenceTimezone" IS NULL AND "recurrenceRequestHash" IS NULL)
 OR ("organizationId" IS NOT NULL AND "recurrenceSeriesId" IS NOT NULL AND "recurrenceIndex" IS NOT NULL AND "recurrenceCount" IS NOT NULL AND "recurrenceTimezone" IS NOT NULL AND "recurrenceRequestHash" IS NOT NULL AND "recurrenceIndex" BETWEEN 1 AND "recurrenceCount" AND "recurrenceCount" BETWEEN 2 AND 8)
);
CREATE UNIQUE INDEX "InternalCalendarEvent_series_occurrence_key" ON "InternalCalendarEvent"("organizationId","recurrenceSeriesId","recurrenceIndex");
