-- Historical requests remain unchanged: NULL means same-unit legacy evidence.
ALTER TABLE "EnterpriseSupplierReturnRequest"
  ADD COLUMN "commercialQuantity" DECIMAL(21,6),
  ADD COLUMN "commercialUnitPrice" DECIMAL(20,6),
  ADD COLUMN "commercialUnitCode" TEXT,
  ADD COLUMN "commercialConversionId" TEXT,
  ADD COLUMN "commercialConversionFactor" DECIMAL(30,12),
  ADD CONSTRAINT "supplier_return_commercial_terms_ck" CHECK (
    ("commercialQuantity" IS NULL AND "commercialUnitPrice" IS NULL AND "commercialUnitCode" IS NULL
      AND "commercialConversionId" IS NULL AND "commercialConversionFactor" IS NULL)
    OR ("commercialQuantity" IS NOT NULL AND "commercialQuantity">0
      AND "commercialUnitPrice" IS NOT NULL AND "commercialUnitPrice">0
      AND "commercialUnitCode" IS NOT NULL AND length(btrim("commercialUnitCode"))>0
      AND "commercialConversionId" IS NOT NULL AND length(btrim("commercialConversionId"))>0
      AND "commercialConversionFactor" IS NOT NULL AND "commercialConversionFactor">0
      AND "commercialQuantity"*"commercialConversionFactor"="quantity"
      AND "unitCost"*"commercialConversionFactor"="commercialUnitPrice"
      AND ROUND("commercialQuantity"*"commercialUnitPrice",6)="totalCost")
  );
