CREATE TABLE "EnterpriseNgoInKindReceipt" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "contractId" TEXT NOT NULL,
 "inventoryItemId" TEXT NOT NULL, "warehouseId" TEXT NOT NULL, "storageLocationId" TEXT, "stockLotId" TEXT,
 "stockMovementId" TEXT, "balanceId" TEXT NOT NULL, "unitOfMeasureId" TEXT NOT NULL,
 "quantity" DECIMAL(21,6) NOT NULL, "estimatedValue" DECIMAL(18,2), "currencyCode" TEXT, "valuationBasis" TEXT,
 "deliveryReference" TEXT NOT NULL, "reference" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'REQUESTED',
 "idempotencyKey" TEXT NOT NULL, "revision" INTEGER NOT NULL DEFAULT 1, "createdByUserId" TEXT NOT NULL,
 "decidedByUserId" TEXT, "decisionReason" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "decidedAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NgoInKind_quantity_check" CHECK ("quantity">0 AND "revision">0),
 CONSTRAINT "NgoInKind_estimate_check" CHECK (("estimatedValue" IS NULL AND "currencyCode" IS NULL AND "valuationBasis" IS NULL) OR ("estimatedValue" IS NOT NULL AND "estimatedValue">0 AND "currencyCode" IS NOT NULL AND "currencyCode" ~ '^[A-Z]{3}$' AND "valuationBasis" IS NOT NULL AND length(trim("valuationBasis"))>=3)),
 CONSTRAINT "NgoInKind_state_check" CHECK (
 ("status"='REQUESTED' AND "stockMovementId" IS NULL AND "decidedByUserId" IS NULL AND "decidedAt" IS NULL)
 OR ("status"='RECEIVED' AND "stockMovementId" IS NOT NULL AND "decidedByUserId" IS NOT NULL AND "decidedAt" IS NOT NULL AND "decidedByUserId"<>"createdByUserId")
 OR ("status"='REJECTED' AND "stockMovementId" IS NULL AND "decidedByUserId" IS NOT NULL AND "decidedAt" IS NOT NULL AND "decidedByUserId"<>"createdByUserId")),
 CONSTRAINT "NgoInKind_contract_fkey" FOREIGN KEY ("organizationId","contractId") REFERENCES "EnterpriseContract"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoInKind_item_fkey" FOREIGN KEY ("organizationId","inventoryItemId") REFERENCES "EnterpriseInventoryItem"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoInKind_warehouse_fkey" FOREIGN KEY ("organizationId","warehouseId") REFERENCES "EnterpriseWarehouse"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoInKind_lot_fkey" FOREIGN KEY ("organizationId","stockLotId") REFERENCES "EnterpriseStockLot"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "NgoInKind_movement_fkey" FOREIGN KEY ("organizationId","stockMovementId") REFERENCES "EnterpriseStockMovement"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NgoInKind_movement_key" ON "EnterpriseNgoInKindReceipt"("organizationId","stockMovementId");
CREATE UNIQUE INDEX "NgoInKind_idempotency_key" ON "EnterpriseNgoInKindReceipt"("organizationId","idempotencyKey");
CREATE INDEX "NgoInKind_contract_idx" ON "EnterpriseNgoInKindReceipt"("organizationId","contractId","createdAt");
