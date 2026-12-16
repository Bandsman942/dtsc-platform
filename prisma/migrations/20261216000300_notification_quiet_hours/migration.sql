-- Opt-in account preference; disabled for existing accounts.
ALTER TABLE "UserSessionPreference" ADD COLUMN "notificationQuietStartMinute" INTEGER, ADD COLUMN "notificationQuietEndMinute" INTEGER;
ALTER TABLE "UserSessionPreference" ADD CONSTRAINT "UserSessionPreference_notification_quiet_hours_check" CHECK (
  ("notificationQuietStartMinute" IS NULL AND "notificationQuietEndMinute" IS NULL)
  OR ("notificationQuietStartMinute" IS NOT NULL AND "notificationQuietEndMinute" IS NOT NULL
    AND "notificationQuietStartMinute" BETWEEN 0 AND 1439 AND "notificationQuietEndMinute" BETWEEN 0 AND 1439
    AND "notificationQuietStartMinute" <> "notificationQuietEndMinute")
);
