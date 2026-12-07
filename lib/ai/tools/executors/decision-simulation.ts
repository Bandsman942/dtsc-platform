import { Prisma } from "@prisma/client";
import { decisionScenarios, decisionSimulationInput } from "@/lib/ai/tools/decision-simulation-contract";
import type { AiToolExecutor } from "@/lib/ai/tools/types";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";

const ExactDecimal = Prisma.Decimal.clone({ precision: 48 });

export const executeDecisionSimulation: AiToolExecutor = async ({ args, context }) => {
  const input = decisionSimulationInput.parse(args);
  const organizationId = context.session.activeOrganizationId;
  if (!organizationId || (context.organizationId && context.organizationId !== organizationId)
    || context.session.activeContext !== "ORGANIZATION" || context.session.userId !== context.userId) {
    throw new Error("ORGANIZATION_CONTEXT_REQUIRED");
  }
  const scenario = decisionScenarios[input.scenario];
  const access = await resolveEnterpriseModuleAccess({
    organizationId, userId: context.userId, moduleCode: scenario.moduleCode, action: "read",
  });
  if (!access.allowed) throw new Error("DECISION_SIMULATION_MODULE_NOT_ALLOWED");

  const value = (name: string) => new ExactDecimal(input.assumptions[name]);
  let amount: Prisma.Decimal;
  switch (input.scenario) {
    case "cashFlow":
      amount = value("openingBalance").plus(value("inflows")).minus(value("outflows"));
      break;
    case "profitability":
      amount = value("revenue").minus(value("fixedCosts")).minus(value("variableCosts"));
      break;
    case "budget":
      amount = value("plannedBudget").minus(value("remainingCommitments")).minus(value("realizedExpenses")).minus(value("proposedExpense"));
      break;
    case "sales":
      amount = value("quantity").times(value("unitPrice")).minus(value("discount"));
      break;
    case "expenses":
      amount = value("existingExpenses").plus(value("newExpenses")).minus(value("avoidedExpenses"));
      break;
    case "stock":
      amount = value("openingQuantity").plus(value("replenishment")).minus(value("expectedOutbound"));
      break;
  }
  return {
    ...input,
    amount: amount.toFixed(),
    formula: scenario.formula,
    provenance: "EXPLICIT_ASSUMPTIONS",
    businessRecordsChanged: false,
  };
};
