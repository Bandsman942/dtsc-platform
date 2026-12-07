import assert from "node:assert/strict";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

let permitted = true;
let lastAccess;
const load = workflowTestLoader({
  "@/lib/enterprise/module-access": {
    resolveEnterpriseModuleAccess: async input => {
      lastAccess = input;
      return { allowed: permitted };
    },
  },
});
const { decisionSimulationInput, decisionSimulationOutput, decisionSimulationDefinition } = load("@/lib/ai/tools/decision-simulation-contract");
const { executeDecisionSimulation } = load("@/lib/ai/tools/executors/decision-simulation");
const context = { userId: "member", organizationId: "client", session: { userId: "member", activeOrganizationId: "client", activeContext: "ORGANIZATION" } };
const scenarios = [
  ["cashFlow", { openingBalance: "-5", inflows: "10.000001", outflows: "3" }, "2.000001", "FINANCE_TREASURY"],
  ["profitability", { revenue: "100", fixedCosts: "60", variableCosts: "60" }, "-20", "FINANCE_ACCOUNTING"],
  ["budget", { plannedBudget: "1000", remainingCommitments: "12.003", realizedExpenses: "10", proposedExpense: "70" }, "907.997", "FINANCE_BUDGETS"],
  ["sales", { quantity: "9007199254740992.000001", unitPrice: "0.000001", discount: "0" }, "9007199254.740992000001", "SALES_QUOTES_ORDERS"],
  ["expenses", { existingExpenses: "500", newExpenses: "40", avoidedExpenses: "70" }, "470", "FINANCE_BUDGETS"],
  ["stock", { openingQuantity: "0.3", replenishment: "0.1", expectedOutbound: "0.2" }, "0.2", "INVENTORY_LOGISTICS"],
];
for (const [scenario, assumptions, amount, moduleCode] of scenarios) {
  const args = { scenario, assumptions, unitCode: scenario === "stock" ? "PCS" : "CDF" };
  const result = await executeDecisionSimulation({ args, context });
  assert.ok(decisionSimulationOutput.safeParse(result).success);
  assert.equal(result.amount, amount);
  assert.equal(result.provenance, "EXPLICIT_ASSUMPTIONS");
  assert.equal(result.businessRecordsChanged, false);
  assert.deepEqual(lastAccess, { organizationId: "client", userId: "member", moduleCode, action: "read" });
}
const valid = { scenario: "cashFlow", unitCode: "USD", assumptions: { openingBalance: "1", inflows: "2", outflows: "3" } };
for (const change of [
  { unitCode: "USD/CDF" },
  { assumptions: { openingBalance: "1", inflows: "2" } },
  { assumptions: { ...valid.assumptions, inflows: "-1" } },
  { assumptions: { ...valid.assumptions, outflows: "1e2" } },
  { assumptions: { ...valid.assumptions, arbitrary: "1" } },
  { organizationId: "foreign" },
]) assert.equal(decisionSimulationInput.safeParse({ ...valid, ...change }).success, false);
await assert.rejects(executeDecisionSimulation({ args: valid, context: { ...context, organizationId: "foreign" } }), /ORGANIZATION_CONTEXT_REQUIRED/);
permitted = false;
await assert.rejects(executeDecisionSimulation({ args: valid, context }), /DECISION_SIMULATION_MODULE_NOT_ALLOWED/);
assert.equal(decisionSimulationDefinition.mode, "READ");
console.log("QA #1246 decision simulation: six exact scenarios, explicit inputs and canonical module authorization PASS.");
