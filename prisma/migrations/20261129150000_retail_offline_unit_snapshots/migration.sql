ALTER TABLE "EnterpriseRetailOfflineSnapshot" ADD COLUMN "unitConversionsJson" JSONB;
ALTER TABLE "EnterpriseRetailOfflineSnapshot" ADD CONSTRAINT "retail_offline_conversion_object_ck" CHECK ("unitConversionsJson" IS NULL OR jsonb_typeof("unitConversionsJson") = 'object');
