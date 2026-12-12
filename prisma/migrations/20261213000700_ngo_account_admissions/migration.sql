-- Private, bounded receipt bytes are held atomically with the request, never in a public URL.
CREATE TABLE "EnterpriseNgoBeneficiaryAccount" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "userId" TEXT NOT NULL, "beneficiaryId" TEXT NOT NULL,
 "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "linkedByUserId" TEXT NOT NULL,
 CONSTRAINT "NgoBenefAccount_profile_fkey" FOREIGN KEY ("organizationId","beneficiaryId") REFERENCES "EnterpriseNgoBeneficiaryProfile"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoBenefAccount_user_key" ON "EnterpriseNgoBeneficiaryAccount"("organizationId","userId");
CREATE UNIQUE INDEX "NgoBenefAccount_profile_key" ON "EnterpriseNgoBeneficiaryAccount"("organizationId","beneficiaryId");
CREATE TABLE "EnterpriseNgoAdmissionOffer" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "projectId" TEXT NOT NULL, "isOpen" BOOLEAN NOT NULL DEFAULT false,
 "capacity" INTEGER NOT NULL, "contactPhone" TEXT NOT NULL, "feeAmount" DECIMAL(18,2) NOT NULL DEFAULT 0, "currency" TEXT NOT NULL,
 "mobileProvider" TEXT, "mobileNumber" TEXT, "recipientName" TEXT, "revision" INTEGER NOT NULL DEFAULT 1,
 "updatedByUserId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoAdmissionOffer_project_fkey" FOREIGN KEY ("organizationId","projectId") REFERENCES "EnterpriseProject"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoAdmissionOffer_capacity_check" CHECK ("capacity">0 AND "revision">0 AND "feeAmount">=0),
 CONSTRAINT "NgoAdmissionOffer_payment_check" CHECK (("feeAmount"=0 AND "mobileProvider" IS NULL AND "mobileNumber" IS NULL AND "recipientName" IS NULL) OR ("feeAmount">0 AND "mobileProvider" IS NOT NULL AND "mobileNumber" IS NOT NULL AND "recipientName" IS NOT NULL))
);
CREATE UNIQUE INDEX "NgoAdmissionOffer_tenant_key" ON "EnterpriseNgoAdmissionOffer"("organizationId","id");
CREATE UNIQUE INDEX "NgoAdmissionOffer_project_key" ON "EnterpriseNgoAdmissionOffer"("organizationId","projectId");
CREATE INDEX "NgoAdmissionOffer_open_idx" ON "EnterpriseNgoAdmissionOffer"("organizationId","isOpen");
CREATE TABLE "EnterpriseNgoAdmissionRequest" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "offerId" TEXT NOT NULL, "userId" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'PENDING', "offerRevision" INTEGER NOT NULL,
 "feeAmount" DECIMAL(18,2) NOT NULL, "currency" TEXT NOT NULL, "mobileProvider" TEXT, "mobileNumber" TEXT, "recipientName" TEXT,
 "transactionReference" TEXT, "receiptDigest" TEXT, "receiptMime" TEXT, "receiptBytes" BYTEA,
 "contactConfirmedAt" TIMESTAMP(3), "consentAt" TIMESTAMP(3) NOT NULL, "consentVersion" TEXT NOT NULL,
 "paymentVerifiedAt" TIMESTAMP(3), "paymentVerifiedByUserId" TEXT, "decisionReason" TEXT, "decidedAt" TIMESTAMP(3), "decidedByUserId" TEXT,
 "revision" INTEGER NOT NULL DEFAULT 1, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoAdmissionRequest_offer_fkey" FOREIGN KEY ("organizationId","offerId") REFERENCES "EnterpriseNgoAdmissionOffer"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoAdmissionRequest_receipt_check" CHECK (("feeAmount"=0 AND "receiptBytes" IS NULL AND "receiptDigest" IS NULL AND "receiptMime" IS NULL AND "transactionReference" IS NULL AND "mobileProvider" IS NULL AND "mobileNumber" IS NULL AND "recipientName" IS NULL) OR ("feeAmount">0 AND "receiptBytes" IS NOT NULL AND octet_length("receiptBytes") BETWEEN 1 AND 1048576 AND "receiptDigest" IS NOT NULL AND "receiptMime" IN ('image/jpeg','image/png') AND "receiptMime" IS NOT NULL AND "transactionReference" IS NOT NULL AND "mobileProvider" IS NOT NULL AND "mobileNumber" IS NOT NULL AND "recipientName" IS NOT NULL AND "contactConfirmedAt" IS NOT NULL)),
 CONSTRAINT "NgoAdmissionRequest_state_check" CHECK (("status"='PENDING' AND "decidedAt" IS NULL AND "decidedByUserId" IS NULL AND "decisionReason" IS NULL AND "paymentVerifiedAt" IS NULL AND "paymentVerifiedByUserId" IS NULL) OR ("status"='REJECTED' AND "decidedAt" IS NOT NULL AND "decidedByUserId" IS NOT NULL AND "decisionReason" IS NOT NULL AND "paymentVerifiedAt" IS NULL AND "paymentVerifiedByUserId" IS NULL) OR ("status"='APPROVED' AND "decidedAt" IS NOT NULL AND "decidedByUserId" IS NOT NULL AND "decisionReason" IS NULL AND (("feeAmount"=0 AND "paymentVerifiedAt" IS NULL AND "paymentVerifiedByUserId" IS NULL) OR ("feeAmount">0 AND "paymentVerifiedAt" IS NOT NULL AND "paymentVerifiedByUserId" IS NOT NULL)))),
 CONSTRAINT "NgoAdmissionRequest_revision_check" CHECK ("revision">0 AND "offerRevision">0)
);
CREATE UNIQUE INDEX "NgoAdmissionRequest_scope_key" ON "EnterpriseNgoAdmissionRequest"("organizationId","offerId","userId");
CREATE UNIQUE INDEX "NgoAdmissionRequest_payment_key" ON "EnterpriseNgoAdmissionRequest"("organizationId","mobileProvider","transactionReference");
CREATE UNIQUE INDEX "NgoAdmissionRequest_receipt_key" ON "EnterpriseNgoAdmissionRequest"("organizationId","receiptDigest");
CREATE INDEX "NgoAdmissionRequest_queue_idx" ON "EnterpriseNgoAdmissionRequest"("organizationId","status","createdAt");
CREATE INDEX "NgoAdmissionRequest_user_idx" ON "EnterpriseNgoAdmissionRequest"("userId","createdAt");
