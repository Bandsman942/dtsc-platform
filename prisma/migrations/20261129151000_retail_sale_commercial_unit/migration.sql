ALTER TABLE "EnterpriseRetailSaleLine" ADD COLUMN "unitConversionJson" JSONB;
ALTER TABLE "EnterpriseRetailSaleLine" ADD CONSTRAINT "retail_sale_conversion_object_ck" CHECK ("unitConversionJson" IS NULL OR (jsonb_typeof("unitConversionJson")='object' AND "inventoryItemId" IS NOT NULL));
