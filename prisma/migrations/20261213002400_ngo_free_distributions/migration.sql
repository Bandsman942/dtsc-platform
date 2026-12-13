CREATE TABLE "EnterpriseNgoDistribution" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "enrollmentId" TEXT NOT NULL,
 "inventoryItemId" TEXT NOT NULL, "warehouseId" TEXT NOT NULL, "storageLocationId" TEXT,
 "stockLotId" TEXT, "stockMovementId" TEXT, "unitOfMeasureId" TEXT NOT NULL, "balanceId" TEXT NOT NULL,
 "quantity" DECIMAL(21,6) NOT NULL, "status" TEXT NOT NULL DEFAULT 'REQUESTED',
 "reference" TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL, "revision" INTEGER NOT NULL DEFAULT 1,
 "createdByUserId" TEXT NOT NULL, "decidedByUserId" TEXT, "decisionReason" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "decidedAt" TIMESTAMP(3),
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoDistribution_quantity_check" CHECK ("quantity">0 AND "revision">0),
 CONSTRAINT "NgoDistribution_state_check" CHECK (
 ("status"='REQUESTED' AND "stockMovementId" IS NULL AND "decidedByUserId" IS NULL AND "decidedAt" IS NULL)
 OR ("status"='DISTRIBUTED' AND "stockMovementId" IS NOT NULL AND "decidedByUserId" IS NOT NULL AND "decidedAt" IS NOT NULL AND "decidedByUserId"<>"createdByUserId")
 OR ("status"='REJECTED' AND "stockMovementId" IS NULL AND "decidedByUserId" IS NOT NULL AND "decidedAt" IS NOT NULL AND "decidedByUserId"<>"createdByUserId")),
 CONSTRAINT "NgoDistribution_enrollment_fkey" FOREIGN KEY ("organizationId","enrollmentId") REFERENCES "EnterpriseNgoBeneficiaryEnrollment"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoDistribution_item_fkey" FOREIGN KEY ("organizationId","inventoryItemId") REFERENCES "EnterpriseInventoryItem"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoDistribution_warehouse_fkey" FOREIGN KEY ("organizationId","warehouseId") REFERENCES "EnterpriseWarehouse"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoDistribution_lot_fkey" FOREIGN KEY ("organizationId","stockLotId") REFERENCES "EnterpriseStockLot"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoDistribution_movement_fkey" FOREIGN KEY ("organizationId","stockMovementId") REFERENCES "EnterpriseStockMovement"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoDistribution_movement_key" ON "EnterpriseNgoDistribution"("organizationId","stockMovementId");
CREATE UNIQUE INDEX "NgoDistribution_idempotency_key" ON "EnterpriseNgoDistribution"("organizationId","idempotencyKey");
CREATE INDEX "NgoDistribution_enrollment_idx" ON "EnterpriseNgoDistribution"("organizationId","enrollmentId","createdAt");
