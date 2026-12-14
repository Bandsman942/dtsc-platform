-- Volunteer assignments are distinct from employee project membership and app authorization.
CREATE TABLE "EnterpriseNgoVolunteerAssignment" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "affiliationId" TEXT NOT NULL,
 "projectId" TEXT NOT NULL, "reference" TEXT NOT NULL, "role" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'ACTIVE', "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "endedAt" TIMESTAMP(3), "endReason" TEXT, "revision" INTEGER NOT NULL DEFAULT 1,
 "createdByUserId" TEXT NOT NULL, "updatedByUserId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoVolunteer_assignment_affiliation_fkey" FOREIGN KEY ("organizationId","affiliationId") REFERENCES "EnterpriseNgoAssociationAffiliation"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoVolunteer_assignment_project_fkey" FOREIGN KEY ("organizationId","projectId") REFERENCES "EnterpriseProject"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoVolunteer_assignment_role_check" CHECK ("role" IN ('FIELD_SUPPORT','TRAINING','LOGISTICS','ADMIN_SUPPORT','OTHER') AND "revision">0),
 CONSTRAINT "NgoVolunteer_assignment_state_check" CHECK (
   ("status"='ACTIVE' AND "endedAt" IS NULL AND "endReason" IS NULL)
   OR ("status"='CLOSED' AND "endedAt" IS NOT NULL AND "endReason" IS NOT NULL AND "endReason" IN ('COMPLETED','WITHDRAWN','PROJECT_CLOSED','OTHER'))
 )
);
CREATE UNIQUE INDEX "NgoVolunteer_assignment_scope_key" ON "EnterpriseNgoVolunteerAssignment"("organizationId","affiliationId","projectId");
CREATE UNIQUE INDEX "NgoVolunteer_assignment_reference_key" ON "EnterpriseNgoVolunteerAssignment"("organizationId","reference");
CREATE INDEX "NgoVolunteer_assignment_member_idx" ON "EnterpriseNgoVolunteerAssignment"("organizationId","affiliationId","status");
CREATE INDEX "NgoVolunteer_assignment_project_idx" ON "EnterpriseNgoVolunteerAssignment"("organizationId","projectId","status");
