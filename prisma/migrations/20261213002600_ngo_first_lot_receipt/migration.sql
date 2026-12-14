ALTER TABLE "EnterpriseNgoInKindReceipt" ALTER COLUMN "balanceId" DROP NOT NULL;
ALTER TABLE "EnterpriseNgoInKindReceipt" ADD CONSTRAINT "NgoInKind_target_check"
 CHECK ("balanceId" IS NOT NULL OR "stockLotId" IS NOT NULL);
