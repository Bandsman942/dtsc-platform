ALTER TABLE "EnterpriseSupplierReturnRequest" ADD COLUMN "exactTotalCostBasis" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EnterpriseSupplierReturnRequest" DROP CONSTRAINT "supplier_return_positive_check", DROP CONSTRAINT "supplier_return_commercial_terms_ck";
ALTER TABLE "EnterpriseSupplierReturnRequest" ADD CONSTRAINT "supplier_return_positive_check" CHECK (
  quantity>0 AND "unitCost">0 AND "totalCost">0 AND
  (CASE WHEN "exactTotalCostBasis" THEN "unitCost"=ROUND("totalCost"/quantity,6) ELSE "totalCost"=ROUND(quantity*"unitCost",6) END));
ALTER TABLE "EnterpriseSupplierReturnRequest" ADD CONSTRAINT "supplier_return_commercial_terms_ck" CHECK (
  ("commercialQuantity" IS NULL AND "commercialUnitPrice" IS NULL AND "commercialUnitCode" IS NULL AND "commercialConversionId" IS NULL AND "commercialConversionFactor" IS NULL AND NOT "exactTotalCostBasis")
  OR ("commercialQuantity" IS NOT NULL AND "commercialQuantity">0 AND "commercialUnitPrice" IS NOT NULL AND "commercialUnitPrice">0
    AND "commercialUnitCode" IS NOT NULL AND length(btrim("commercialUnitCode"))>0 AND "commercialConversionId" IS NOT NULL AND length(btrim("commercialConversionId"))>0
    AND "commercialConversionFactor" IS NOT NULL AND "commercialConversionFactor">0
    AND "commercialQuantity"*"commercialConversionFactor"=quantity
    AND (CASE WHEN "exactTotalCostBasis" THEN ROUND("commercialQuantity"*"commercialUnitPrice",6)="totalCost"
      ELSE "unitCost"*"commercialConversionFactor"="commercialUnitPrice" AND ROUND("commercialQuantity"*"commercialUnitPrice",6)="totalCost" END)));
