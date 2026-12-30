-- Lot 8 2/4: visible steps of assistant answers. Additive only.
-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "stepsJson" JSONB;

-- AlterTable
ALTER TABLE "EnterpriseAiMessage" ADD COLUMN     "stepsJson" JSONB;
