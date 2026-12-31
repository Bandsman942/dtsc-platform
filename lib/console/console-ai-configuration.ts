import "server-only";
import { getAiModelCatalog, getAiProviderCatalog } from "@/lib/ai/catalog";
import { getAiPlatformPolicy, type AiPlatformPolicy } from "@/lib/ai/platform-runtime-policy";
import { OPENAI_MODEL_SHUTDOWNS, openAiModelSuccessor } from "@/lib/ai/model-shutdowns";
import { SERVER_LIMITS } from "@/lib/ai/agent/policy";
import { intelligenceProfileInventory } from "@/lib/ai/agent/intelligence-profiles";
import { AI_TOOL_REGISTRY } from "@/lib/ai/tool-registry";
import { SAAS_PLAN_CODES, getSaasPlanLabel } from "@/lib/billing/plans";
import { offerText } from "@/lib/billing/offer-text";
import { prisma } from "@/lib/prisma";

export type ConsoleAiConfiguration = {
  providers: Array<{ code: string; status: string; protocol: string; credentialConfigured: boolean; modelCount: number; backup: boolean }>;
  models: Array<{ code: string; providerCode: string; profileCodes: string[]; status: string; contexts: string[]; minimumPlan: string | null; costKnown: boolean; credentialConfigured: boolean; answers: number; failures: number; lastRefusal: { at: string; reason: string } | null; endsOn: string | null; successor: string | null }>;
  /** null: the attempts could not be read. */
  attemptDays: number | null;
  agentBudgets: Array<{ planCode: string; labelFr: string; labelEn: string; maxSteps: number; maxToolCalls: number; maxTokens: number; maxEstimatedCost: number; maxDurationMs: number; allowedToolModes: string[] }>;
  intelligenceProfiles: ReturnType<typeof intelligenceProfileInventory>;
  commercialOffers: Array<{ name: string; audience: string; dailyMessageLimit: number; dailyTokenLimit: number; maxDocuments: number }> | null;
  policy: AiPlatformPolicy;
  source: { models: "AI_MODEL_CATALOG"; agent: "SERVER_LIMITS"; offers: "BillingPlan" };
};

const ATTEMPT_DAYS = 7;

/** Answers and failures of each model, all companies together: counts and codes, never a person or a message. */
async function readAttempts() {
  const since = new Date(Date.now() - ATTEMPT_DAYS * 24 * 60 * 60 * 1000);
  const [totals, refusals] = await Promise.all([
    prisma.aiProviderAttempt.groupBy({ by: ["modelCode", "status"], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.aiProviderAttempt.findMany({
      where: { createdAt: { gte: since }, status: "FAILED" },
      orderBy: { createdAt: "desc" }, distinct: ["modelCode"],
      select: { modelCode: true, createdAt: true, reasonCode: true, upstreamReason: true },
    }),
  ]);
  const count = (code: string, status: string) => totals.find((row) => row.modelCode === code && row.status === status)?._count._all ?? 0;
  return (code: string) => {
    const refusal = refusals.find((row) => row.modelCode === code);
    return { answers: count(code, "SUCCESS"), failures: count(code, "FAILED"), lastRefusal: refusal ? { at: refusal.createdAt.toISOString(), reason: refusal.upstreamReason && refusal.upstreamReason !== "UNSPECIFIED" ? refusal.upstreamReason : refusal.reasonCode || "UNKNOWN_PROVIDER_ERROR" } : null };
  };
}

/**
 * Only certified catalog metadata, boolean secret-presence and commercial
 * plan limits. No secrets, customer identity or private tenant records.
 * This is a read projection, NOT an alternate source of AI entitlements.
 */
export async function getConsoleAiConfiguration(locale: "fr" | "en"): Promise<ConsoleAiConfiguration> {
  const providers = getAiProviderCatalog();
  const models = getAiModelCatalog();
  const configured = new Set(providers.filter((p) => Boolean(process.env[p.apiKeyEnv]?.trim())).map((p) => p.code));
  const policy = await getAiPlatformPolicy();
  const attempts = await readAttempts().catch(() => null);
  const plans = await prisma.billingPlan.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { name: true, nameEn: true, audience: true, dailyMessageLimit: true, dailyTokenLimit: true, maxDocuments: true },
    take: 100,
  }).catch(() => null);

  return {
    policy,
    providers: providers.map((p) => ({
      code: p.code,
      status: p.status,
      protocol: p.protocol,
      credentialConfigured: configured.has(p.code),
      modelCount: models.filter((m) => m.providerCode === p.code).length,
      backup: p.backup === true,
    })),
    models: models.map((m) => ({
      code: m.code,
      providerCode: m.providerCode,
      status: m.status,
      profileCodes: m.profileCodes || [],
      contexts: m.allowedContexts,
      minimumPlan: m.minimumPlan || null,
      costKnown: m.costProfile?.inputPerMillion != null && m.costProfile?.outputPerMillion != null,
      credentialConfigured: configured.has(m.providerCode),
      ...(attempts?.(m.code) ?? { answers: 0, failures: 0, lastRefusal: null }),
      endsOn: (m.providerCode === "OPENAI" && OPENAI_MODEL_SHUTDOWNS[m.providerModelId]) || null,
      successor: m.providerCode === "OPENAI" ? openAiModelSuccessor(m.providerModelId) : null,
    })),
    attemptDays: attempts ? ATTEMPT_DAYS : null,
    agentBudgets: SAAS_PLAN_CODES.map((code) => ({
      planCode: code,
      labelFr: getSaasPlanLabel(code, "fr"),
      labelEn: getSaasPlanLabel(code, "en"),
      maxSteps: SERVER_LIMITS[code].maxSteps,
      maxToolCalls: SERVER_LIMITS[code].maxToolCalls,
      maxTokens: SERVER_LIMITS[code].maxTokens,
      maxEstimatedCost: SERVER_LIMITS[code].maxEstimatedCost,
      maxDurationMs: SERVER_LIMITS[code].maxDurationMs,
      allowedToolModes: SERVER_LIMITS[code].allowedToolModes,
    })),
    intelligenceProfiles: intelligenceProfileInventory(AI_TOOL_REGISTRY),
    commercialOffers: plans?.map(({ nameEn, ...plan }) => ({ ...plan, name: offerText({ name: plan.name, nameEn }, locale).name })) ?? null,
    source: { models: "AI_MODEL_CATALOG", agent: "SERVER_LIMITS", offers: "BillingPlan" },
  };
}
