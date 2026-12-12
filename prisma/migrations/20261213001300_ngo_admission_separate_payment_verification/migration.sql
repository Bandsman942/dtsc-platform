-- Payment evidence review and admission decision are separate facts.
-- Previously approved records retain their original verifier and timestamp.
ALTER TABLE "EnterpriseNgoAdmissionRequest" DROP CONSTRAINT "NgoAdmissionRequest_state_check";
ALTER TABLE "EnterpriseNgoAdmissionRequest" ADD CONSTRAINT "NgoAdmissionRequest_payment_review_check" CHECK (
 ("paymentVerifiedAt" IS NULL AND "paymentVerifiedByUserId" IS NULL)
 OR ("feeAmount">0 AND "paymentVerifiedAt" IS NOT NULL AND "paymentVerifiedByUserId" IS NOT NULL AND "paymentVerifiedByUserId"<>"userId")
);
ALTER TABLE "EnterpriseNgoAdmissionRequest" ADD CONSTRAINT "NgoAdmissionRequest_state_check" CHECK (
 ("status"='PENDING' AND "decidedAt" IS NULL AND "decidedByUserId" IS NULL AND "decisionReason" IS NULL)
 OR ("status"='REJECTED' AND "decidedAt" IS NOT NULL AND "decidedByUserId" IS NOT NULL AND "decisionReason" IS NOT NULL)
 OR ("status"='APPROVED' AND "decidedAt" IS NOT NULL AND "decidedByUserId" IS NOT NULL AND "decisionReason" IS NULL AND ("feeAmount"=0 OR "paymentVerifiedAt" IS NOT NULL))
);
