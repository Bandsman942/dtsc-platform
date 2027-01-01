-- Lot 9 2/5 (#1509): the agent plan and the question to the person. Additive, nullable.
-- AlterTable
ALTER TABLE "AiAgentRun" ADD COLUMN     "pendingQuestionJson" JSONB,
ADD COLUMN     "planJson" JSONB,
ADD COLUMN     "questionExpiresAt" TIMESTAMP(3);
