ALTER TABLE "EnterpriseMeetingMinutesVersion" ADD COLUMN "saveRequestKey" TEXT, ADD COLUMN "saveBaseVersion" INTEGER;
ALTER TABLE "EnterpriseMeetingMinutesVersion" ADD CONSTRAINT "EnterpriseMeetingMinutesVersion_save_request_check" CHECK (("saveRequestKey" IS NULL AND "saveBaseVersion" IS NULL) OR ("saveRequestKey" IS NOT NULL AND "saveBaseVersion" IS NOT NULL AND "saveBaseVersion" >= 0));
CREATE UNIQUE INDEX "EnterpriseMeetingMinutesVersion_save_request_key" ON "EnterpriseMeetingMinutesVersion"("organizationId","meetingId","createdByUserId","saveRequestKey");
