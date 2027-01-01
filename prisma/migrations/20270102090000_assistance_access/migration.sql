-- #1546. A client company lets one person of DTSC read a closed list of subjects, for a short time.
-- Two new tables and one setting, off by default. No existing row changes.
ALTER TABLE "AppSetting" ADD COLUMN "assistanceAccessEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "AssistanceAccess" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ticketId" TEXT,
    "requestedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "subjects" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "openKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answerBy" TIMESTAMP(3) NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "consentVersion" TEXT,
    "consentLocale" TEXT,
    "endsAt" TIMESTAMP(3),
    "closedById" TEXT,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "AssistanceAccess_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AssistanceAccess_status_check" CHECK ("status" IN ('PENDING', 'ACTIVE', 'DECLINED', 'WITHDRAWN', 'ENDED')),
    -- An open access always names who accepted it, which text, and when it ends: 24 hours at most.
    CONSTRAINT "AssistanceAccess_accepted_check" CHECK ("status" <> 'ACTIVE' OR ("decidedAt" IS NOT NULL AND "consentVersion" IS NOT NULL AND "endsAt" IS NOT NULL AND "endsAt" <= "decidedAt" + INTERVAL '24 hours'))
);

CREATE TABLE "AssistanceAccessView" (
    "id" TEXT NOT NULL,
    "accessId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "screen" TEXT NOT NULL,
    "recordId" TEXT,
    "recordLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistanceAccessView_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AssistanceAccess_openKey_key" ON "AssistanceAccess"("openKey");
CREATE INDEX "AssistanceAccess_organizationId_createdAt_idx" ON "AssistanceAccess"("organizationId", "createdAt");
CREATE INDEX "AssistanceAccess_requestedById_createdAt_idx" ON "AssistanceAccess"("requestedById", "createdAt");
CREATE INDEX "AssistanceAccess_ticketId_idx" ON "AssistanceAccess"("ticketId");
CREATE INDEX "AssistanceAccess_decidedById_idx" ON "AssistanceAccess"("decidedById");
CREATE INDEX "AssistanceAccess_closedById_idx" ON "AssistanceAccess"("closedById");
CREATE INDEX "AssistanceAccessView_accessId_createdAt_idx" ON "AssistanceAccessView"("accessId", "createdAt");

ALTER TABLE "AssistanceAccess" ADD CONSTRAINT "AssistanceAccess_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistanceAccess" ADD CONSTRAINT "AssistanceAccess_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AssistanceAccess" ADD CONSTRAINT "AssistanceAccess_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AssistanceAccess" ADD CONSTRAINT "AssistanceAccess_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AssistanceAccess" ADD CONSTRAINT "AssistanceAccess_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AssistanceAccessView" ADD CONSTRAINT "AssistanceAccessView_accessId_fkey" FOREIGN KEY ("accessId") REFERENCES "AssistanceAccess"("id") ON DELETE CASCADE ON UPDATE CASCADE;
