ALTER TABLE "EnterpriseAiConversation" ADD COLUMN "intelligenceProfileCode" TEXT;
ALTER TABLE "EnterpriseAiConversation" ADD CONSTRAINT "EnterpriseAiConversation_intelligenceProfileCode_check" CHECK ("intelligenceProfileCode" IS NULL OR "intelligenceProfileCode" IN ('FINANCE', 'ACCOUNTING', 'HR', 'RETAIL', 'SUPPLY_CHAIN', 'PROJECTS', 'HEALTH', 'EXECUTIVE'));
