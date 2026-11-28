ALTER TABLE "EnterpriseInventoryCostLayer"
  ADD COLUMN "exactTotalCostBasis" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "EnterpriseInventoryAccountingEvent"
  ADD COLUMN "exactTotalCostBasis" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "returnOriginEventId" TEXT;

ALTER TABLE "EnterpriseInventoryAccountingEvent"
  ADD CONSTRAINT "inventory_exact_return_origin_fk"
  FOREIGN KEY ("organizationId", "returnOriginEventId")
  REFERENCES "EnterpriseInventoryAccountingEvent" ("organizationId", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "inventory_exact_return_origin_ck"
  CHECK (
    ("returnOriginEventId" IS NOT NULL) = ("exactTotalCostBasis" AND "eventType" = 'RETAIL_RETURN')
    AND "returnOriginEventId" IS DISTINCT FROM id
  );

CREATE INDEX "inventory_exact_return_origin_idx"
  ON "EnterpriseInventoryAccountingEvent" ("organizationId", "returnOriginEventId");
