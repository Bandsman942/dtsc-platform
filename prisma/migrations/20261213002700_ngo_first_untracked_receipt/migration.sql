ALTER TABLE "EnterpriseNgoInKindReceipt" DROP CONSTRAINT "NgoInKind_target_check";
ALTER TABLE "EnterpriseNgoInKindReceipt" ADD CONSTRAINT "NgoInKind_target_check"
 CHECK ("balanceId" IS NOT NULL OR "stockLotId" IS NOT NULL OR "storageLocationId" IS NULL);
