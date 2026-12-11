ALTER TABLE "EnterpriseMeeting" ADD COLUMN "creationRequestKey" TEXT, ADD COLUMN "creationRequestHash" TEXT;
CREATE UNIQUE INDEX "EnterpriseMeeting_create_request_key" ON "EnterpriseMeeting"("organizationId", "organizerUserId", "creationRequestKey");
