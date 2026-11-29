ALTER TABLE "EnterpriseSupplierReturnRequest" ADD COLUMN "commercialCapitalizedTax" DECIMAL(20,6) NOT NULL DEFAULT 0;
ALTER TABLE "EnterpriseSupplierReturnRequest" DROP CONSTRAINT "supplier_return_commercial_terms_ck";
ALTER TABLE "EnterpriseSupplierReturnRequest" ADD CONSTRAINT "supplier_return_commercial_terms_ck" CHECK (
 ("commercialQuantity" IS NULL AND "commercialUnitPrice" IS NULL AND "commercialUnitCode" IS NULL AND "commercialConversionId" IS NULL AND "commercialConversionFactor" IS NULL AND NOT "exactTotalCostBasis" AND "commercialCapitalizedTax"=0)
 OR ("commercialQuantity" IS NOT NULL AND "commercialQuantity">0 AND "commercialUnitPrice" IS NOT NULL AND "commercialUnitPrice">0
  AND "commercialUnitCode" IS NOT NULL AND length(btrim("commercialUnitCode"))>0 AND "commercialConversionId" IS NOT NULL AND length(btrim("commercialConversionId"))>0
  AND "commercialConversionFactor" IS NOT NULL AND "commercialConversionFactor">0 AND "commercialQuantity"*"commercialConversionFactor"=quantity
  AND "commercialCapitalizedTax">=0 AND ("commercialCapitalizedTax"=0 OR (NOT "exactTotalCostBasis" AND "recoverableTaxAmount"=0))
  AND ROUND("commercialQuantity"*"commercialUnitPrice",6)+"commercialCapitalizedTax"="totalCost"
  AND ("exactTotalCostBasis" OR "commercialCapitalizedTax">0 OR "unitCost"*"commercialConversionFactor"="commercialUnitPrice")));
