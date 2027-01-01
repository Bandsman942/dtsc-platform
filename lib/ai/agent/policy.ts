import type { SaasPlanCode } from "@/lib/billing/plans";
import type { AiDataClassification } from "@/lib/ai/types";
import type { AiToolMode } from "@/lib/ai/tool-registry";
import { containsSensitiveAgentDomain, type AiAgentBudget, type AiAgentBudgetRequest } from "@/lib/ai/agent/types";

/**
 * Static safety ceilings per plan (#554, raised by #1541). The agent routes run for 300 s at most,
 * above the longest ceiling; platform ceilings in the Console can only lower these values.
 */
export const SERVER_LIMITS: Record<SaasPlanCode, AiAgentBudget> = {
  STARTER: {
    maxSteps: 4,
    maxToolCalls: 3,
    maxTokens: 8_000,
    maxEstimatedCost: 0.15,
    maxDurationMs: 25_000,
    allowedToolModes: ["READ", "PREPARE"],
  },
  BUSINESS: {
    maxSteps: 20,
    maxToolCalls: 10,
    maxTokens: 96_000,
    maxEstimatedCost: 1,
    maxDurationMs: 170_000,
    allowedToolModes: ["READ", "PREPARE", "MUTATE"],
  },
  ENTERPRISE: {
    maxSteps: 40,
    maxToolCalls: 40,
    maxTokens: 200_000,
    maxEstimatedCost: 10,
    maxDurationMs: 280_000,
    allowedToolModes: ["READ", "PREPARE", "MUTATE"],
  },
};

function clampInteger(requested: number | undefined, ceiling: number, minimum = 1) {
  if (!Number.isFinite(requested)) return ceiling;
  return Math.max(minimum, Math.min(Math.floor(requested as number), ceiling));
}

function clampNumber(requested: number | undefined, ceiling: number, minimum = 0.000001) {
  if (!Number.isFinite(requested)) return ceiling;
  return Math.max(minimum, Math.min(requested as number, ceiling));
}

function intersectModes(requested: AiToolMode[] | undefined, allowed: AiToolMode[]) {
  const requestedSet = requested === undefined ? null : new Set(requested);
  return allowed.filter((mode) => !requestedSet || requestedSet.has(mode));
}

export function resolveAiAgentBudget(input: { planCode: SaasPlanCode; requested?: AiAgentBudgetRequest | null; dataClassifications: AiDataClassification[]; runtimeCeilings?: AiAgentBudgetRequest | null }) {
  const hardLimit = SERVER_LIMITS[input.planCode];
  const override = input.runtimeCeilings;
  const base = {
    ...hardLimit,
    maxSteps: Math.min(hardLimit.maxSteps, override?.maxSteps ?? hardLimit.maxSteps),
    maxToolCalls: Math.min(hardLimit.maxToolCalls, override?.maxToolCalls ?? hardLimit.maxToolCalls),
    maxTokens: Math.min(hardLimit.maxTokens, override?.maxTokens ?? hardLimit.maxTokens),
    maxEstimatedCost: Math.min(hardLimit.maxEstimatedCost, override?.maxEstimatedCost ?? hardLimit.maxEstimatedCost),
    maxDurationMs: Math.min(hardLimit.maxDurationMs, override?.maxDurationMs ?? hardLimit.maxDurationMs),
  };

  const sensitive = containsSensitiveAgentDomain(input.dataClassifications);
  const ceilingModes = intersectModes(override?.allowedToolModes, base.allowedToolModes);
  const serverModes = sensitive ? ceilingModes.filter((mode) => mode === "READ" || mode === "PREPARE") : ceilingModes;
  const normalizeCodes = (codes: string[]) => Array.from(new Set(codes.filter((code) => /^[A-Z0-9_]{3,120}$/.test(code)))).slice(0, 50);
  const ceilingCodes = override?.allowedToolCodes === undefined ? null : normalizeCodes(override.allowedToolCodes);
  const requestedCodes = input.requested?.allowedToolCodes === undefined ? null : normalizeCodes(input.requested.allowedToolCodes);
  const allowedToolCodes = ceilingCodes === null ? requestedCodes
    : requestedCodes === null ? ceilingCodes : requestedCodes.filter(code => ceilingCodes.includes(code));

  return {
    maxSteps: clampInteger(input.requested?.maxSteps, base.maxSteps),
    maxToolCalls: clampInteger(input.requested?.maxToolCalls, base.maxToolCalls, 0),
    maxTokens: clampInteger(input.requested?.maxTokens, base.maxTokens),
    maxEstimatedCost: clampNumber(input.requested?.maxEstimatedCost, base.maxEstimatedCost),
    maxDurationMs: clampInteger(input.requested?.maxDurationMs, base.maxDurationMs, 1_000),
    allowedToolModes: intersectModes(input.requested?.allowedToolModes, serverModes),
    allowedToolCodes,
  } satisfies AiAgentBudget;
}

export function isAgentBudgetExceeded(input: { budget: AiAgentBudget; currentStep: number; toolCallCount: number; totalTokens: number; estimatedCost: number; elapsedMs: number }) {
  if (input.currentStep >= input.budget.maxSteps) return "MAX_STEPS";
  if (input.totalTokens >= input.budget.maxTokens) return "MAX_TOKENS";
  if (input.estimatedCost >= input.budget.maxEstimatedCost) return "MAX_ESTIMATED_COST";
  if (input.elapsedMs >= input.budget.maxDurationMs) return "MAX_DURATION";
  return null;
}
