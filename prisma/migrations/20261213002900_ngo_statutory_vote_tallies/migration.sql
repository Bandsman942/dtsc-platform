CREATE UNIQUE INDEX "NgoVote_decision_scope_key" ON "EnterpriseMeetingDecision"("organizationId","meetingId","id");
CREATE TABLE "EnterpriseNgoVoteTally" (
 "id" TEXT PRIMARY KEY,"organizationId" TEXT NOT NULL,"meetingId" TEXT NOT NULL,"decisionId" TEXT NOT NULL,
 "registrationRevision" INTEGER NOT NULL,"decisionUpdatedAt" TIMESTAMP(3) NOT NULL,
 "eligible" INTEGER NOT NULL,
 "present" INTEGER NOT NULL,
 "represented" INTEGER NOT NULL,
 "requiredQuorum" INTEGER NOT NULL,
 "yesVotes" INTEGER NOT NULL,
 "noVotes" INTEGER NOT NULL,
 "abstentions" INTEGER NOT NULL,
 "invalidVotes" INTEGER NOT NULL,
 "requiredYes" INTEGER NOT NULL,
 "evidenceReference" TEXT NOT NULL,"reason" TEXT NOT NULL,"revision" INTEGER NOT NULL DEFAULT 1,
 "createdByUserId" TEXT NOT NULL,"updatedByUserId" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoVote_counts_check" CHECK ("eligible" BETWEEN 1 AND 1000000 AND "present" BETWEEN 0 AND 1000000 AND "represented" BETWEEN 0 AND 1000000 AND "requiredQuorum" BETWEEN 1 AND 1000000 AND "yesVotes" BETWEEN 0 AND 1000000 AND "noVotes" BETWEEN 0 AND 1000000 AND "abstentions" BETWEEN 0 AND 1000000 AND "invalidVotes" BETWEEN 0 AND 1000000 AND "requiredYes" BETWEEN 1 AND 1000000 AND "present"+"represented"<="eligible" AND "requiredQuorum"<="eligible" AND "requiredYes"<="eligible" AND "yesVotes"+"noVotes"+"abstentions"+"invalidVotes"<="present"+"represented"),
 CONSTRAINT "NgoVote_evidence_check" CHECK (length(trim("evidenceReference")) BETWEEN 3 AND 160 AND length(trim("reason")) BETWEEN 3 AND 500 AND "registrationRevision">0 AND "revision">0),
 CONSTRAINT "NgoVote_registration_fkey" FOREIGN KEY ("organizationId","meetingId") REFERENCES "EnterpriseNgoStatutoryMeeting"("organizationId","meetingId") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoVote_decision_fkey" FOREIGN KEY ("organizationId","meetingId","decisionId") REFERENCES "EnterpriseMeetingDecision"("organizationId","meetingId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoVote_tally_key" ON "EnterpriseNgoVoteTally"("organizationId","meetingId","decisionId");
