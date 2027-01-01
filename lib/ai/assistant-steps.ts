/**
 * Visible steps of an assistant answer (design 3.0, lot 8 2/4).
 *
 * A step says what the server did before or while answering: a certified
 * time, a Web search, sources read, business tools consulted, or the steps of
 * an agent run. Steps are written by the server from its own records only,
 * never from provider text, and never carry the model's private reasoning.
 */

export const ASSISTANT_STEP_KINDS = [
  "ATTACHMENTS",
  "TIME",
  "WEB",
  "NEWS",
  "DOCUMENTS",
  "SOURCES",
  "BUSINESS_TOOLS",
  "AGENT_MODEL",
  "AGENT_TOOL",
  "AGENT_APPROVAL",
  "MODEL_REPLACED",
  // Lot 9 2/5: the agent's plan (count = its steps) and a question asked to the person.
  "AGENT_PLAN",
  "AGENT_QUESTION",
] as const;
export type AssistantStepKind = (typeof ASSISTANT_STEP_KINDS)[number];
export const ASSISTANT_STEP_STATUSES = ["running", "done", "failed"] as const;
export type AssistantStepStatus = (typeof ASSISTANT_STEP_STATUSES)[number];
export type AssistantStep = { kind: AssistantStepKind; status: AssistantStepStatus; count?: number };

export const MAX_ASSISTANT_STEPS = 24;
const KINDS = new Set<string>(ASSISTANT_STEP_KINDS);
const STATUSES = new Set<string>(ASSISTANT_STEP_STATUSES);

/** Strict reading of one step, from the wire or from storage. Anything else is refused. */
export function parseAssistantStep(value: unknown): AssistantStep | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.some((key) => key !== "kind" && key !== "status" && key !== "count")) return null;
  if (typeof record.kind !== "string" || !KINDS.has(record.kind)) return null;
  if (typeof record.status !== "string" || !STATUSES.has(record.status)) return null;
  if (typeof record.count !== "undefined" && (!Number.isInteger(record.count) || (record.count as number) < 0 || (record.count as number) > 10_000)) return null;
  return { kind: record.kind as AssistantStepKind, status: record.status as AssistantStepStatus, ...(typeof record.count === "number" ? { count: record.count } : {}) };
}

/** Steps stored with a message: invalid entries are dropped, the list is bounded. */
export function parseAssistantSteps(value: unknown): AssistantStep[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_ASSISTANT_STEPS).map(parseAssistantStep).filter((step): step is AssistantStep => step !== null);
}

/** The public tool the general chatbot called before its answer (time, Web, news). */
export function publicToolStep(toolCode: string, status: "SUCCESS" | "UNAVAILABLE"): AssistantStep {
  const kind: AssistantStepKind = toolCode === "MCP_TIME_GET_CURRENT_TIME" ? "TIME" : toolCode === "MCP_BRAVE_SEARCH_NEWS" ? "NEWS" : "WEB";
  return { kind, status: status === "SUCCESS" ? "done" : "failed" };
}

/** Steps of an enterprise answer, from what the server already stores with it. */
export function enterpriseAnswerSteps(input: { citations: unknown; toolResults: unknown }): AssistantStep[] {
  const steps: AssistantStep[] = [];
  const citations = Array.isArray(input.citations) ? input.citations.length : 0;
  const tools = Array.isArray(input.toolResults) ? input.toolResults.length : 0;
  if (citations) steps.push({ kind: "SOURCES", status: "done", count: citations });
  if (tools) steps.push({ kind: "BUSINESS_TOOLS", status: "done", count: tools });
  return steps;
}

/** Steps of an agent run, from its recorded steps: what each step did, never what the model thought. */
export function agentRunSteps(rows: Array<{ kind: string; status: string }>, plan?: { total: number; done: number } | null): AssistantStep[] {
  const steps: AssistantStep[] = [];
  // The plan the agent kept, once, at the head of its steps (lot 9 2/5).
  if (plan && plan.total > 0) steps.push({ kind: "AGENT_PLAN", status: plan.done >= plan.total ? "done" : "running", count: plan.total });
  for (const row of rows) {
    const kind: AssistantStepKind | null = row.kind === "TOOL" ? "AGENT_TOOL" : row.kind === "MODEL" ? "AGENT_MODEL" : row.kind === "CONFIRMATION" ? "AGENT_APPROVAL" : row.kind === "QUESTION" ? "AGENT_QUESTION" : row.status === "MODEL_REPLACED" ? "MODEL_REPLACED" : null;
    if (!kind) continue;
    // A question is asked, then answered: one step, done once answered.
    if (kind === "AGENT_QUESTION" && row.status === "ANSWERED") {
      const asked = [...steps].reverse().find((step) => step.kind === "AGENT_QUESTION" && step.status === "running");
      if (asked) { asked.status = "done"; continue; }
    }
    const status: AssistantStepStatus = ["FAILED", "DENIED", "INVALID_INPUT", "INVALID_OUTPUT"].includes(row.status) ? "failed" : ["PENDING", "CONFIRMATION_REQUIRED"].includes(row.status) ? "running" : "done";
    steps.push({ kind, status });
  }
  return steps.length > MAX_ASSISTANT_STEPS && plan ? [steps[0], ...steps.slice(-(MAX_ASSISTANT_STEPS - 1))] : steps.slice(-MAX_ASSISTANT_STEPS);
}
