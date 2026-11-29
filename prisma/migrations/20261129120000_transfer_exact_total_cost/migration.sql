BEGIN;
ALTER TABLE "EnterpriseInventoryTransferValuation"
  ADD COLUMN "exactTotalCostBasis" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "EnterpriseInventoryTransferValuation"
  DROP CONSTRAINT "inv_transfer_value_amount_ck",
  ADD CONSTRAINT "inv_transfer_value_amount_ck" CHECK (
    "quantity" > 0 AND "quantity" = ROUND("quantity", 6) AND "unitCost" > 0 AND "totalCost" > 0
    AND CASE WHEN "exactTotalCostBasis" THEN "unitCost" = ROUND("totalCost" / NULLIF("quantity", 0), 6)
             ELSE "totalCost" = ROUND("quantity" * "unitCost", 6) END
    AND "sourceQuantityAfter" >= 0 AND "sourceValueAfter" >= 0
    AND "sourceQuantityBefore" = "sourceQuantityAfter" + "quantity"
    AND "sourceValueBefore" = "sourceValueAfter" + "totalCost"
    AND "revision" > 0 AND "currencyCode" ~ '^[A-Z]{3}$'
  );
COMMIT;
