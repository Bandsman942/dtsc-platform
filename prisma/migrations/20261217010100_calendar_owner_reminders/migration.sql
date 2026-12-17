-- Additive only; no historical reminder backfill.
ALTER TABLE "InternalCalendarEvent" ADD COLUMN "reminderMinutes" INTEGER;
ALTER TABLE "InternalCalendarEvent" ADD CONSTRAINT "InternalCalendarEvent_reminder_minutes_check" CHECK ("reminderMinutes" IS NULL OR "reminderMinutes" IN (0,15,30,60,1440));
