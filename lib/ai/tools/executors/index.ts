import { listEnabledMcpToolBindings } from "@/lib/ai/mcp/bindings";
import { getMcpToolExecutor } from "@/lib/ai/mcp/tool-adapter";
import { PUBLIC_KNOWLEDGE_EXECUTORS } from "@/lib/ai/mcp/public-knowledge-executor";
import { DECISION_SIMULATION_TOOL } from "@/lib/ai/tools/decision-simulation-contract";
import { executeDecisionSimulation } from "@/lib/ai/tools/executors/decision-simulation";
import { ERP_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/erp";
import { FINANCE_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/finance";
import { FINANCE_ACCOUNTING_QUERY_AI_EXECUTORS } from "@/lib/ai/tools/executors/finance-accounting-query";
import { FORM_IMPORT_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/form-import";
import { GAMING_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/gaming";
import { MANUFACTURING_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/manufacturing";
import { MANUFACTURING_AI_ACTION_EXECUTORS } from "@/lib/ai/tools/executors/manufacturing-actions";
import { REPORT_ANALYSIS_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/report-analysis";
import { TAILORING_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/tailoring";
import { TAILORING_AI_ACTION_EXECUTORS } from "@/lib/ai/tools/executors/tailoring-actions";
import { PHARMACY_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/pharmacy";
import { PRIVATE_ACTION_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/private-actions";
import { TASK_DRAFT_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/task-drafts";
import { CONNECTED_APP_AI_TOOL_EXECUTORS } from "@/lib/ai/tools/executors/connected-apps";
import type { AiToolExecutor } from "@/lib/ai/tools/types";

const AI_TOOL_EXECUTORS: Record<string, AiToolExecutor> = {
  ...PUBLIC_KNOWLEDGE_EXECUTORS,
  ...PHARMACY_AI_TOOL_EXECUTORS,
  ...FINANCE_AI_TOOL_EXECUTORS,
  ...FINANCE_ACCOUNTING_QUERY_AI_EXECUTORS,
  ...ERP_AI_TOOL_EXECUTORS,
  [DECISION_SIMULATION_TOOL]: executeDecisionSimulation,
  ...GAMING_AI_TOOL_EXECUTORS,
  ...REPORT_ANALYSIS_AI_TOOL_EXECUTORS,
  ...MANUFACTURING_AI_TOOL_EXECUTORS,
  ...MANUFACTURING_AI_ACTION_EXECUTORS,
  ...TAILORING_AI_TOOL_EXECUTORS,
  ...TAILORING_AI_ACTION_EXECUTORS,
  ...PRIVATE_ACTION_AI_TOOL_EXECUTORS,
  ...TASK_DRAFT_AI_TOOL_EXECUTORS,
  ...CONNECTED_APP_AI_TOOL_EXECUTORS,
  ...FORM_IMPORT_AI_TOOL_EXECUTORS,
};

export function getAiToolExecutor(code: string) {
  return AI_TOOL_EXECUTORS[code] || getMcpToolExecutor(code);
}

export function listExecutableAiToolCodes() {
  return Array.from(new Set([
    ...Object.keys(AI_TOOL_EXECUTORS),
    ...listEnabledMcpToolBindings().map((binding) => binding.dtscToolCode),
  ])).sort();
}

export function assertAiToolExecutorIntegrity() {
  return Object.entries(AI_TOOL_EXECUTORS)
    .filter(([, executor]) => typeof executor !== "function")
    .map(([code]) => `${code}: executor is not callable`);
}
