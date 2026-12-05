// Read-only risk planning. The caller must pass only Gateway-authorized tools.
const RISK_READ_PRIORITY = [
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
