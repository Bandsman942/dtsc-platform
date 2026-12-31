import type { InternalRegisterSection } from "@/lib/console/internal-register-page";

/** How each internal register puts a record away and gives it back. No database here. */
const RESUME: Record<InternalRegisterSection, Record<string, string>> = {
  "hr-cfo": { departments: "ACTIVE", accounts: "ACTIVE", positions: "ACTIVE", employees: "ACTIVE", budgets: "OPEN", transactions: "PENDING" },
  sco: { materialItems: "ACTIVE", vendors: "ACTIVE", purchaseRequests: "DRAFT", inventory: "AVAILABLE", assets: "AVAILABLE", logistics: "PLANNED" },
  coo: { operations: "PLANNED", tasks: "TODO", recurringTasks: "ACTIVE", departmentRequests: "NEW", blockers: "OPEN", meetings: "PLANNED", workflows: "DRAFT", reports: "DRAFT" },
  ceo: { objectives: "PLANNED", supervisionLogs: "OPEN" },
  mpo: { projects: "SCOPING", records: "DRAFT" },
  cto: { projects: "TECH_ANALYSIS", records: "DRAFT" },
  legal: { cases: "SUBMITTED", contracts: "DRAFT", templates: "DRAFT", risks: "OPEN", documents: "ACTIVE", disputes: "OPEN", requests: "SUBMITTED", reports: "DRAFT" },
};

/** The table behind each register: a fixed list, never a name taken from a request. */
const TABLES: Record<InternalRegisterSection, Record<string, string>> = {
  "hr-cfo": { departments: "department", accounts: "financialAccount", positions: "dtscPosition", employees: "hrcfoEmployee", budgets: "hrcfoBudget", transactions: "hrcfoExpense" },
  sco: { materialItems: "materialItem", vendors: "scoVendor", purchaseRequests: "scoPurchaseRequest", inventory: "scoInventoryItem", assets: "scoAsset", logistics: "scoLogisticsEvent" },
  coo: { operations: "cooOperation", tasks: "cooTask", recurringTasks: "cooRecurringTask", departmentRequests: "cooDepartmentRequest", blockers: "cooBlocker", meetings: "cooMeeting", workflows: "cooWorkflow", reports: "cooOperationalReport" },
  ceo: { objectives: "ceoObjective", supervisionLogs: "ceoSupervisionLog" },
  mpo: { projects: "mpoProject", records: "mpoProjectRecord" },
  cto: { projects: "ctoTechnicalProject", records: "ctoTechnicalRecord" },
  legal: { cases: "legalCase", contracts: "legalContract", templates: "legalTemplate", risks: "legalRisk", documents: "legalDocument", disputes: "legalDispute", requests: "legalRequest", reports: "legalReport" },
};
export const registerTable = (section: InternalRegisterSection, register: string) => TABLES[section][register];

/** The state of a record that is put away. A collaborator leaves, a transaction is canceled, everything else is archived. */
export function putAwayStatus(section: InternalRegisterSection, register: string) {
  if (section !== "hr-cfo") return "ARCHIVED";
  return register === "employees" ? "EXITED" : register === "transactions" ? "CANCELED" : "ARCHIVED";
}

/** The state given back when nothing tells the previous one, for a record archived before #1512. */
export const resumeStatus = (section: InternalRegisterSection, register: string) => RESUME[section][register] ?? "ACTIVE";

/** Payroll keeps its own steps: it is neither archived nor changed from a register. */
export const isManagedRegister = (section: InternalRegisterSection, register: string) => Object.prototype.hasOwnProperty.call(RESUME[section], register);

/** Validated money: these fields no longer change, a correction goes through a cancellation. */
export const LOCKED_TRANSACTION_FIELDS = ["title", "transactionType", "transactionCategory", "amount", "currency", "accountId", "budgetId", "departmentId", "transactionDate"] as const;
export const POSTED_TRANSACTION_STATUSES = ["VALIDATED", "PAID", "APPROVED"];

/** The names of the fields that a request changes. The values stay out of the log. */
export function changedFields(before: Record<string, unknown>, data: Record<string, unknown>) {
  const same = (value: unknown) => {
    if (value === null || value === undefined || value === "") return "";
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    const text = String(value);
    if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(text)) return text.slice(0, 10);
    return text !== "" && Number.isFinite(Number(text)) ? String(Number(text)) : text;
  };
  return Object.keys(data).filter((key) => data[key] !== undefined && key in before && same(before[key]) !== same(data[key])).sort();
}
