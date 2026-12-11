ALTER TABLE "EnterpriseMeeting" ADD COLUMN "reminderMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EnterpriseMeeting" ADD CONSTRAINT "EnterpriseMeeting_reminder_minutes_check" CHECK ("reminderMinutes" IN (0,15,30,60,1440));
