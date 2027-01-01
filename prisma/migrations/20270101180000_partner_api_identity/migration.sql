-- API et MCP partenaires, lot 1 (#1538, programme #1537): partner identity, keys and establishment grants.
-- Additive only: three new tables, no existing row touched.
-- CreateTable
CREATE TABLE "ApiPartner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "contactEmail" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "suspendedAt" TIMESTAMP(3),

    CONSTRAINT "ApiPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiPartnerCredential" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,
    "rotatedFromId" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiPartnerCredential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiPartnerGrant" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "purpose" TEXT NOT NULL,
    "consentTextVersion" TEXT NOT NULL,
    "grantedByUserId" TEXT,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedByUserId" TEXT,
    "revokedReason" TEXT,

    CONSTRAINT "ApiPartnerGrant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ApiPartner_status_name_idx" ON "ApiPartner"("status", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ApiPartnerCredential_keyPrefix_key" ON "ApiPartnerCredential"("keyPrefix");

-- CreateIndex
CREATE INDEX "ApiPartnerCredential_partnerId_revokedAt_idx" ON "ApiPartnerCredential"("partnerId", "revokedAt");

-- CreateIndex
CREATE INDEX "ApiPartnerCredential_expiresAt_idx" ON "ApiPartnerCredential"("expiresAt");

-- CreateIndex
CREATE INDEX "ApiPartnerGrant_partnerId_environment_revokedAt_idx" ON "ApiPartnerGrant"("partnerId", "environment", "revokedAt");

-- CreateIndex
CREATE INDEX "ApiPartnerGrant_organizationId_revokedAt_idx" ON "ApiPartnerGrant"("organizationId", "revokedAt");

-- AddForeignKey
ALTER TABLE "ApiPartner" ADD CONSTRAINT "ApiPartner_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiPartnerCredential" ADD CONSTRAINT "ApiPartnerCredential_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "ApiPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiPartnerCredential" ADD CONSTRAINT "ApiPartnerCredential_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiPartnerGrant" ADD CONSTRAINT "ApiPartnerGrant_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "ApiPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiPartnerGrant" ADD CONSTRAINT "ApiPartnerGrant_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiPartnerGrant" ADD CONSTRAINT "ApiPartnerGrant_grantedByUserId_fkey" FOREIGN KEY ("grantedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiPartnerGrant" ADD CONSTRAINT "ApiPartnerGrant_revokedByUserId_fkey" FOREIGN KEY ("revokedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Closed values, enforced by the database too.
ALTER TABLE "ApiPartner" ADD CONSTRAINT "ApiPartner_status_check" CHECK ("status" IN ('ACTIVE', 'SUSPENDED', 'ARCHIVED'));
ALTER TABLE "ApiPartnerCredential" ADD CONSTRAINT "ApiPartnerCredential_environment_check" CHECK ("environment" IN ('TEST', 'LIVE'));
ALTER TABLE "ApiPartnerGrant" ADD CONSTRAINT "ApiPartnerGrant_environment_check" CHECK ("environment" IN ('TEST', 'LIVE'));
-- A stored key is a SHA-256 in hex and its prefix says its own environment; never a clear key.
ALTER TABLE "ApiPartnerCredential" ADD CONSTRAINT "ApiPartnerCredential_secretHash_check" CHECK ("secretHash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "ApiPartnerCredential" ADD CONSTRAINT "ApiPartnerCredential_keyPrefix_check" CHECK (("environment" = 'TEST' AND "keyPrefix" ~ '^dtsc_test_[0-9a-f]{12}$') OR ("environment" = 'LIVE' AND "keyPrefix" ~ '^dtsc_live_[0-9a-f]{12}$'));
