import { z } from "zod";
import type { AiToolDefinition } from "@/lib/ai/tool-registry";

export const DECISION_SIMULATION_TOOL = "ERP_DECISION_SIMULATE";

const scenarios = ["cashFlow", "profitability", "budget", "sales", "expenses", "stock"] as const;
export const decisionScenarios = {
  cashFlow: { moduleCode: "FINANCE_TREASURY", fields: ["openingBalance", "inflows", "outflows"], formula: "openingBalance + inflows - outflows" },
  profitability: { moduleCode: "FINANCE_ACCOUNTING", fields: ["revenue", "fixedCosts", "variableCosts"], formula: "revenue - fixedCosts - variableCosts" },
  budget: { moduleCode: "FINANCE_BUDGETS", fields: ["plannedBudget", "remainingCommitments", "realizedExpenses", "proposedExpense"], formula: "plannedBudget - remainingCommitments - realizedExpenses - proposedExpense" },
  sales: { moduleCode: "SALES_QUOTES_ORDERS", fields: ["quantity", "unitPrice", "discount"], formula: "quantity × unitPrice - discount" },
  expenses: { moduleCode: "FINANCE_BUDGETS", fields: ["existingExpenses", "newExpenses", "avoidedExpenses"], formula: "existingExpenses + newExpenses - avoidedExpenses" },
  stock: { moduleCode: "INVENTORY_LOGISTICS", fields: ["openingQuantity", "replenishment", "expectedOutbound"], formula: "openingQuantity + replenishment - expectedOutbound" },
} as const satisfies Record<typeof scenarios[number], { moduleCode: string; fields: readonly string[]; formula: string }>;

const exactDecimalPattern = "^-?(?:0|[1-9][0-9]{0,15})(?:\\.[0-9]{1,6})?$";
const exactDecimal = z.string().regex(new RegExp(exactDecimalPattern));
const unit = z.string().regex(/^[A-Z][A-Z0-9_-]{0,11}$/);
const fields = Array.from(new Set(Object.values(decisionScenarios).flatMap(scenario => [...scenario.fields])));

export const decisionSimulationInput = z.strictObject({
  scenario: z.enum(scenarios),
  unitCode: unit,
  assumptions: z.record(z.string(), exactDecimal),
}).superRefine(({ scenario, unitCode, assumptions }, ctx) => {
  if (scenario !== "stock" && !/^[A-Z]{3}$/.test(unitCode)) {
    ctx.addIssue({ code: "custom", path: ["unitCode"], message: "Use one three-letter currency code." });
  }
  const required = decisionScenarios[scenario].fields;
  if (Object.keys(assumptions).length !== required.length || required.some(field => !Object.hasOwn(assumptions, field))) {
    ctx.addIssue({ code: "custom", path: ["assumptions"], message: "Supply exactly the assumptions required by the chosen scenario." });
    return;
  }
  for (const name of required) {
    if (name !== "openingBalance" && assumptions[name].startsWith("-")) {
      ctx.addIssue({ code: "custom", path: ["assumptions", name], message: "This assumption must be non-negative." });
    }
  }
});

export const decisionSimulationOutput = z.strictObject({
  scenario: z.enum(scenarios),
  unitCode: unit,
  amount: z.string().regex(/^-?\d+(?:\.\d+)?$/),
  formula: z.string(),
  assumptions: z.record(z.string(), exactDecimal),
  provenance: z.literal("EXPLICIT_ASSUMPTIONS"),
  businessRecordsChanged: z.literal(false),
});

const description = "Simuler à la demande sans écriture métier ni conversion de devises. Utiliser uniquement des hypothèses confirmées ou des valeurs sourcées explicitement identifiées. Renvoyer le calcul et toutes ses hypothèses. Champs par scénario : " +
  Object.entries(decisionScenarios).map(([scenario, spec]) => scenario + " (" + spec.fields.join(", ") + ")").join("; ") + ".";

export const decisionSimulationDefinition: AiToolDefinition = {
  code: DECISION_SIMULATION_TOOL,
  labelKey: "ai.tools.erp.decisionSimulation.label",
  descriptionKey: description,
  inputSchema: {
    type: "object",
    properties: {
      scenario: { type: "string", enum: [...scenarios] },
      unitCode: { type: "string", description: "One three-letter currency code for monetary scenarios, or an inventory unit for stock." },
      assumptions: {
        type: "object",
        properties: Object.fromEntries(fields.map(field => [field, { type: "string", pattern: exactDecimalPattern }])),
        additionalProperties: false,
      },
    },
    required: ["scenario", "unitCode", "assumptions"],
    additionalProperties: false,
  },
  outputSchema: { type: "object" },
  contexts: ["ORGANIZATION"],
  requiredModuleCodes: [],
  requiredPermissions: ["ENTERPRISE_AI.TOOLS.READ"],
  mode: "READ",
  requiresConfirmation: false,
  idempotent: false,
  auditLevel: "SENSITIVE",
};
