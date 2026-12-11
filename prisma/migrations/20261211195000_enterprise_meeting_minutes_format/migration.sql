ALTER TABLE "EnterpriseMeetingMinutesVersion" ADD COLUMN "contentFormat" TEXT NOT NULL DEFAULT 'PLAIN';
ALTER TABLE "EnterpriseMeetingMinutesVersion" ADD CONSTRAINT "EnterpriseMeetingMinutesVersion_format_check" CHECK ("contentFormat" IN ('PLAIN','FORMATTED'));
