-- Second approval of the sensitive Console changes (#1434).
-- Additive only. The rule is off until an administrator turns it on.
ALTER TABLE "AppSetting" ADD COLUMN "consoleSecondApproval" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ConsoleApprovalRequest" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "targetLabel" TEXT NOT NULL,
    "subjectUserId" TEXT,
    "pendingKey" TEXT,
    "payloadJson" JSONB NOT NULL,
    "stateJson" JSONB NOT NULL,
    "changesJson" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,

    CONSTRAINT "ConsoleApprovalRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ConsoleApprovalRequest_pendingKey_key" ON "ConsoleApprovalRequest"("pendingKey");
CREATE INDEX "ConsoleApprovalRequest_status_expiresAt_idx" ON "ConsoleApprovalRequest"("status", "expiresAt");
CREATE INDEX "ConsoleApprovalRequest_requestedById_createdAt_idx" ON "ConsoleApprovalRequest"("requestedById", "createdAt");
CREATE INDEX "ConsoleApprovalRequest_decidedById_idx" ON "ConsoleApprovalRequest"("decidedById");

ALTER TABLE "ConsoleApprovalRequest" ADD CONSTRAINT "ConsoleApprovalRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConsoleApprovalRequest" ADD CONSTRAINT "ConsoleApprovalRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
