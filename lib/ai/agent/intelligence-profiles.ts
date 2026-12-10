import { z } from "zod";
import type { AiToolDefinition } from "@/lib/ai/tool-registry";

export const intelligenceProfileCodes = ["FINANCE", "ACCOUNTING", "HR", "RETAIL", "SUPPLY_CHAIN", "PROJECTS", "HEALTH", "EXECUTIVE"] as const;
export const intelligenceProfileSchema = z.enum(intelligenceProfileCodes);
export type IntelligenceProfileCode = typeof intelligenceProfileCodes[number];

type ProfileDefinition = {
  labelFr: string;
  labelEn: string;
  toolCodes: readonly string[];
  sectors?: readonly string[];
  adminOnly?: boolean;
  limitationFr: string;
  limitationEn: string;
};

// A profile is an intersection with the canonical registry, never a grant.
// HR uses only the dedicated aggregate reader. No profile offers clinical
// records or individual payroll.
export const intelligenceProfiles: Record<IntelligenceProfileCode, ProfileDefinition> = {
  FINANCE: { labelFr: "Finance", labelEn: "Finance", toolCodes: ["FINANCE_OVERVIEW_READ", "FINANCE_BUDGETS_READ", "FINANCE_RECEIVABLES_READ", "FINANCE_PAYABLES_READ", "FINANCE_PAYMENTS_READ", "FINANCE_TREASURY_READ", "FINANCE_CASH_READ", "FINANCE_BANK_READ", "FINANCE_RECONCILIATION_READ"], limitationFr: "Lecture des positions et flux autorisés, sans paiement.", limitationEn: "Authorized positions and flows only; no payments." },
  ACCOUNTING: { labelFr: "Comptabilité", labelEn: "Accounting", toolCodes: ["FINANCE_ACCOUNTING_READ", "FINANCE_TAX_READ", "FINANCE_CLOSE_READ", "FINANCE_STATEMENTS_READ", "FINANCE_ASSETS_READ", "FINANCE_INVENTORY_READ"], limitationFr: "Écritures et états autorisés, aucune écriture automatique.", limitationEn: "Authorized ledger and reports; no automatic posting." },
  HR: { labelFr: "Ressources humaines", labelEn: "Human resources", toolCodes: ["ERP_HR_AGGREGATES_READ"], adminOnly: true, limitationFr: "Effectifs et couverture contractuelle agrégés ; petites cellules masquées, aucun dossier individuel ni paie nominative.", limitationEn: "Aggregate headcount and contract coverage; small cells suppressed, no individual records or named payroll." },
  RETAIL: { labelFr: "Retail", labelEn: "Retail", sectors: ["COMMERCE_RETAIL"], toolCodes: ["ERP_RETAIL_POS_READ", "ERP_RETAIL_FINANCIAL_TRACE_READ", "ERP_MOBILE_MONEY_READ", "ERP_TELCO_READ", "ERP_RETAIL_CLOSE_READ", "ERP_INVENTORY_READ", "ERP_CATALOG_READ"], limitationFr: "Périmètre boutique et modules sources conservés.", limitationEn: "Shop scope and source module permissions preserved." },
  SUPPLY_CHAIN: { labelFr: "Supply Chain", labelEn: "Supply chain", toolCodes: ["ERP_PROCUREMENT_READ", "ERP_CATALOG_READ", "ERP_SITES_READ", "ERP_INVENTORY_READ", "FINANCE_INVENTORY_READ"], limitationFr: "Stocks et achats autorisés ; pas de commande automatique.", limitationEn: "Authorized inventory and purchases; no automatic orders." },
  PROJECTS: { labelFr: "Projets", labelEn: "Projects", toolCodes: ["ERP_PROJECTS_READ", "ERP_TASKS_READ"], limitationFr: "Projets et tâches autorisés ; pas de feuilles de temps nominatives.", limitationEn: "Authorized projects and tasks; no named timesheets." },
  HEALTH: { labelFr: "Santé — opérations", labelEn: "Health — operations", sectors: ["HEALTH_CARE", "PHARMACY"], toolCodes: ["ERP_CATALOG_READ", "ERP_INVENTORY_READ", "ERP_SITES_READ", "PHARMACY_LOW_STOCK_READ", "PHARMACY_EXPIRY_READ"], limitationFr: "Logistique non clinique uniquement, aucun dossier patient.", limitationEn: "Non-clinical logistics only, no patient records." },
  EXECUTIVE: { labelFr: "Direction", labelEn: "Executive", adminOnly: true, toolCodes: ["FINANCE_OVERVIEW_READ", "FINANCE_BUDGETS_READ", "FINANCE_STATEMENTS_READ", "FINANCE_TREASURY_READ", "ERP_RETAIL_FINANCIAL_TRACE_READ", "ERP_PROJECTS_READ", "ERP_INVENTORY_READ"], limitationFr: "Sources métier autorisées, sans données RH individuelles ni dossier patient.", limitationEn: "Authorized business sources, no individual HR or patient records." },
};

/** Operational catalog metadata only. Registry presence is not runtime
 * availability, subscription eligibility, tenant permission or usage telemetry. */
export function intelligenceProfileInventory(registry: readonly AiToolDefinition[]) {
  return intelligenceProfileCodes.map(code => {
    const profile = intelligenceProfiles[code];
    const registered = new Set(registry.filter(tool => tool.mode === "READ" && tool.contexts.includes("ORGANIZATION")
      && tool.requiredModuleCodes.length > 0 && !tool.requiresConfirmation && profile.toolCodes.includes(tool.code)).map(tool => tool.code));
    return {
      code, labelFr: profile.labelFr, labelEn: profile.labelEn,
      limitationFr: profile.limitationFr, limitationEn: profile.limitationEn,
      adminOnly: profile.adminOnly === true, sectorCodes: [...(profile.sectors ?? [])],
      registeredReadToolCodes: [...registered].sort(),
      unavailableToolCodes: profile.toolCodes.filter(tool => !registered.has(tool)).sort(),
      tenantAuthorization: "REQUIRED" as const,
      costKind: "UNKNOWN" as const,
    };
  });
}

const adminRoles = new Set(["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"]);
export function intelligenceProfileBudget(input: {
  code: IntelligenceProfileCode;
  role: string;
  sectorCode: string | null;
  accessibleModuleCodes: readonly string[];
  canUseReadTools: boolean;
  registry: readonly AiToolDefinition[];
}) {
  const profile = intelligenceProfiles[input.code];
  if (!profile || !input.canUseReadTools || (profile.adminOnly && !adminRoles.has(input.role))
    || (profile.sectors && (!input.sectorCode || !profile.sectors.includes(input.sectorCode)))) return null;
  const modules = new Set(input.accessibleModuleCodes);
  const permitted = new Set(profile.toolCodes);
  const codes = input.registry.filter(tool => permitted.has(tool.code)
    && tool.mode === "READ" && !tool.requiresConfirmation && tool.contexts.includes("ORGANIZATION")
    && tool.requiredModuleCodes.length > 0 && tool.requiredModuleCodes.every(module => modules.has(module))
    && (!tool.allowedSectorCodes?.length || (input.sectorCode && tool.allowedSectorCodes.includes(input.sectorCode))))
    .map(tool => tool.code);
  if (!codes.length) return null;
  return { allowedToolModes: ["READ"] as const, allowedToolCodes: Array.from(new Set(codes)).sort() };
}

/** A persisted specialist conversation may never widen its scope by omitting
 * or changing the requested preset. Unknown stored values fail closed. */
export function resolveConversationIntelligenceProfile(stored: string | null, requested?: IntelligenceProfileCode): { ok: true; code: IntelligenceProfileCode | null } | { ok: false } {
  if (stored === null) return requested ? { ok: false } : { ok: true, code: null };
  const parsed = intelligenceProfileSchema.safeParse(stored);
  if (!parsed.success || (requested !== undefined && requested !== parsed.data)) return { ok: false };
  return { ok: true, code: parsed.data };
}

// This is a current entitlement view, not a new grant or a runtime guarantee.
export function availableIntelligenceProfiles(input:Omit<Parameters<typeof intelligenceProfileBudget>[0],"code">){
  return intelligenceProfileCodes.flatMap(code=>{
    const budget=intelligenceProfileBudget({...input,code});
    if(!budget)return [];
    const profile=intelligenceProfiles[code];
    return [{code,labelFr:profile.labelFr,labelEn:profile.labelEn,limitationFr:profile.limitationFr,limitationEn:profile.limitationEn,toolCount:budget.allowedToolCodes.length,tools:budget.allowedToolCodes.map(code=>{const tool=input.registry.find(item=>item.code===code);return {code,labelKey:tool?.labelKey??"",descriptionKey:tool?.descriptionKey??"",requiredModules:[...new Set(tool?.requiredModuleCodes??[])].sort()};}),excludedCount:profile.toolCodes.filter(code=>!budget.allowedToolCodes.includes(code)).length}];
  });
}
export type AvailableIntelligenceProfile=ReturnType<typeof availableIntelligenceProfiles>[number];
