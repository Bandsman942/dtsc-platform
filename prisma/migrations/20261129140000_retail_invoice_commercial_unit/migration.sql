ALTER TABLE "EnterpriseRetailInvoiceCheckoutLine" ADD COLUMN "unitConversionJson" JSONB;
ALTER TABLE "EnterpriseRetailInvoiceCheckoutLine" ADD CONSTRAINT "retail_checkout_unit_conversion_object_ck"
CHECK ("unitConversionJson" IS NULL OR (jsonb_typeof("unitConversionJson")='object' AND "inventoryItemId" IS NOT NULL));
