// Read-only risk planning. The caller must pass only Gateway-authorized tools.
export const RISK_READ_PRIORITY = [
  "ERP_RETAIL_CLOSE_READ", "ERP_INVENTORY_READ", "FINANCE_TREASURY_READ",
  "ERP_MOBILE_MONEY_READ", "ERP_RETAIL_POS_READ", "ERP_TELCO_READ", "FINANCE_RECEIVABLES_READ",
  "FINANCE_PAYABLES_READ", "FINANCE_CASH_READ", "ERP_PROCUREMENT_READ",
  "ERP_SALES_READ", "ERP_APPROVALS_READ", "ERP_TASKS_READ", "ERP_PROJECTS_READ",
  "ERP_REQUESTS_READ", "ERP_WORKFLOWS_READ", "FINANCE_OVERVIEW_READ",
  "ERP_ASSETS_READ", "ERP_TIME_ATTENDANCE_READ", "ERP_GAMING_PERFORMANCE_READ",
  "PHARMACY_LOW_STOCK_READ", "PHARMACY_EXPIRY_READ", "PHARMACY_OPEN_ALERTS_READ",
] as const;

export function isEnterpriseRiskRead(question: string) {
  const text = question.trim();
  if (text.length > 500) return false;
  if (/(?:sans (?:consulter|lire|acc[eé]der)|ne (?:consulte|lis) pas|without (?:reading|accessing|consulting)|do not (?:read|access|consult))/i.test(text)) return false;
  // Only explicit diagnostic questions; mixed/action requests keep the agent's normal policy.
  if (/\b(?:cr[ée]e|cr[ée]er|supprime|modifie|annule|envoie|valide|ex[ée]cute|create|delete|send|approve|execute)\b/i.test(text)) return false;
  return /^(?:identifi(?:e|er|ez)|analys(?:e|er|ez)|[ée]valu(?:e|er|ez)|d[ée]tect(?:e|er|ez)|quels? sont|quelles? sont|identify|analy[sz]e|assess|what are)\b/i.test(text)
    && /\b(?:risques?|risks?)\b/i.test(text)
    && /(?:op[ée]rationnel|operational|entreprise|company|business|boutique|store|retail)/i.test(text);
}
export function selectRiskReadCodes(authorized: readonly {code: string; mode: string}[]) {
  const allowed = new Set(authorized.filter(x => x.mode === "READ").map(x => x.code));
  return RISK_READ_PRIORITY.filter(code => allowed.has(code));
}


export type RiskReadOutcome = "available" | "empty" | "unqualified" | "denied" | "failed";
export type RiskReadReceipt = { ok: boolean; status: string; result?: unknown };

/** Only explicit, validated ERP/Finance result statuses establish data presence.
 * A successful legacy read without this status is not proof of nonempty data. */
export function classifyRiskRead(receipt: RiskReadReceipt, toolCode: string): RiskReadOutcome {
  if (receipt.status === "DENIED") return "denied";
  if (!receipt.ok || receipt.status !== "SUCCESS") return "failed";
  if (receipt.result && typeof receipt.result === "object" &&
      (toolCode.startsWith("ERP_") || toolCode.startsWith("FINANCE_"))) {
    const result = receipt.result as { toolName?: unknown; status?: unknown };
    if (result.toolName === toolCode) {
      if (result.status === "AVAILABLE") return "available";
      if (result.status === "EMPTY") return "empty";
    }
  }
  return "unqualified";
}

/** Scoped to the authorized plan, not a global list of available modules.
 * Keep distinct outcomes for repeated attempts; never convert a failed or
 * denied attempt into an empty source or disclose raw receipts/identifiers. */
export function createRiskReadCoverage(authorizedCodes: readonly string[]) {
  const scopedCodes = selectRiskReadCodes(authorizedCodes.map(code => ({ code, mode: "READ" })));
  const allowed = new Set<string>(scopedCodes);
  const outcomes = new Map<string, Set<RiskReadOutcome>>();
  return {
    record(toolCode: string, receipt: RiskReadReceipt) {
      if (!allowed.has(toolCode)) return;
      const existing = outcomes.get(toolCode) ?? new Set<RiskReadOutcome>();
      existing.add(classifyRiskRead(receipt, toolCode));
      outcomes.set(toolCode, existing);
    },
    render(t: (key: string) => string) {
      const prefix = "ai.riskCoverage.";
      const lines = scopedCodes.flatMap(code => {
        const states = outcomes.get(code);
        return states?.size
          ? ["- " + t(prefix + "sources." + code) + " : " + [...states].map(state => t(prefix + "outcomes." + state)).join(" · ")]
          : [];
      });
      const notRead = scopedCodes.filter(code => !outcomes.has(code)).map(code => t(prefix + "sources." + code));
      if (notRead.length) lines.push("- " + t(prefix + "outcomes.notRead") + " : " + notRead.join(", "));
      return ["### " + t(prefix + "heading"), t(prefix + "scope"),
        lines.length ? lines.join("\n") : t(prefix + "noAuthorized")].join("\n\n");
    },
  };
}
