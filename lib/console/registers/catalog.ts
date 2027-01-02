import type { InternalRegisterSection } from "@/lib/console/internal-register-page";
import type { OperationalObjectType } from "@/lib/operational-access";

/**
 * The views of the seven lines of work, and how each register reads: what a line says about a record, the date that counts,
 * and the fields that open the form. Pure data, shared by the address, the server and the tests.
 */
export type RegisterSpec = {
  id: string;
  label: readonly [string, string];
  /** Columns written on a line, in order. Dates and codes are put into words by the server. */
  line: readonly string[];
  /** Date that must not pass while the record is open. */
  due?: string;
  /** States that end this register only, besides the common ones: a signed case is over, a signed contract still runs out. */
  done?: readonly string[];
  /** Date used by the filter « Période ». The creation date otherwise. */
  period?: string;
  /** Fields shown first in the form, after the required ones. The others wait in « Plus de détails ». */
  form: readonly string[];
  checklist?: OperationalObjectType;
  /** A sentence that says what the register does not do. */
  note?: readonly [string, string];
};
export type PanelId = "payroll" | "invoices" | "treasury" | "summary" | "payroll-approvals" | "work-approvals" | "sla";
export type DepartmentView = { id: string; label: readonly [string, string]; panel?: PanelId; register?: RegisterSpec };

const register = (id: string, fr: string, en: string, spec: Omit<RegisterSpec, "id" | "label">): DepartmentView => ({ id, label: [fr, en], register: { id, label: [fr, en], ...spec } });
const panel = (id: PanelId, fr: string, en: string): DepartmentView => ({ id, label: [fr, en], panel: id });

/** The first view of each line of work is the one that opens. */
export const DEPARTMENT_VIEWS: Record<InternalRegisterSection, readonly DepartmentView[]> = {
  "hr-cfo": [
    register("employees", "Collaborateurs", "Colleagues", { line: ["positionTitle", "department", "managerName"], form: ["status", "startDate", "monthlyCompensation", "managerUserId", "contractType"] }),
    panel("payroll", "Paie", "Payroll"),
    register("transactions", "Transactions", "Transactions", { line: ["transactionCategory", "transactionDate", "accountName", "budgetName"], period: "transactionDate", form: ["transactionCategory", "currency", "transactionDate", "accountId", "budgetId", "status"] }),
    register("budgets", "Budgets", "Budgets", { line: ["ownerDepartment", "periodEnd"], due: "periodEnd", form: ["status", "periodStart", "periodEnd"] }),
    register("accounts", "Comptes", "Accounts", { line: ["accountType"], form: ["accountType", "currency", "openingBalance", "status"] }),
    panel("treasury", "Trésorerie", "Treasury"),
    panel("invoices", "Factures", "Invoices"),
    register("departments", "Départements", "Departments", { line: ["description"], form: ["status", "description"] }),
    register("positions", "Postes", "Posts", { line: ["code", "departmentName"], form: ["departmentId", "status", "description"] }),
  ],
  coo: [
    register("tasks", "Tâches", "Tasks", { line: ["assigneeName", "plannedDate", "departmentName"], due: "plannedDate", form: ["status", "priority", "plannedDate", "description"], checklist: "TASK" }),
    panel("payroll-approvals", "Paies à valider", "Payroll to approve"),
    panel("work-approvals", "Prestations à valider", "Work to approve"),
    register("operations", "Opérations", "Operations", { line: ["leadEmployeeName", "dueDate", "pilotDepartmentName"], due: "dueDate", form: ["status", "priority", "startDate", "dueDate", "description"], checklist: "OPERATION" }),
    register("departmentRequests", "Demandes", "Requests", { line: ["requesterDepartmentName", "targetDepartmentName", "dueDate"], due: "dueDate", form: ["status", "priority", "dueDate", "description"], checklist: "DEPARTMENT_REQUEST" }),
    register("blockers", "Blocages", "Blockers", { line: ["responsibleName", "departmentName"], form: ["status", "severity", "description", "correctiveAction"], checklist: "BLOCKER" }),
    register("meetings", "Réunions", "Meetings", { line: ["meetingDate", "meetingTime", "reportOwnerName"], period: "meetingDate", form: ["status", "meetingDate", "meetingTime", "meetingMode", "participants", "agenda"], checklist: "MEETING" }),
    register("recurringTasks", "Modèles de tâches", "Task templates", {
      line: ["frequency", "assigneeName"], form: ["frequency", "deadlineTime", "status"],
      note: ["Un modèle décrit une tâche qui revient. Il ne crée pas la tâche tout seul : chaque jour voulu, ajoutez-la dans « Tâches ».", "A template describes a task that comes back. It does not create the task by itself: add it in “Tasks” on each day you want."],
    }),
    register("workflows", "Processus", "Processes", { line: ["departmentName"], form: ["status", "description"] }),
    register("reports", "Rapports", "Reports", { line: ["reportType", "departmentName", "periodEnd"], form: ["reportType", "status", "periodStart", "periodEnd", "content"] }),
    panel("sla", "Délais de traitement", "Response times"),
  ],
  sco: [
    register("purchaseRequests", "Demandes d’achat", "Purchase requests", { line: ["requesterName", "neededBy", "selectedVendorName"], due: "neededBy", form: ["status", "urgency", "estimatedAmount", "currency", "neededBy"], checklist: "SCO_PURCHASE_REQUEST" }),
    register("vendors", "Fournisseurs", "Suppliers", { line: ["category", "contactName", "phone"], form: ["contactName", "phone", "email", "status"] }),
    register("inventory", "Stocks", "Stock", { line: ["quantityLabel", "location", "ownerName"], form: ["quantity", "minimumQuantity", "unit", "location", "status"] }),
    register("assets", "Équipements", "Equipment", { line: ["assignedTo", "departmentName", "maintenanceDueAt"], due: "maintenanceDueAt", form: ["assignedTo", "condition", "status", "maintenanceDueAt"] }),
    register("materialItems", "Matériel de référence", "Reference items", { line: ["category", "location", "currentOwnerName"], form: ["itemType", "quantity", "unit", "status"] }),
    register("logistics", "Missions", "Missions", { line: ["eventDate", "location", "ownerName"], due: "eventDate", period: "eventDate", form: ["missionType", "status", "eventDate", "participants"], checklist: "SCO_LOGISTICS" }),
  ],
  mpo: [
    register("projects", "Projets", "Projects", { line: ["responsibleMpoName", "dueDate", "requester"], due: "dueDate", form: ["projectType", "status", "priority", "responsibleMpoId", "startDate", "dueDate", "needDescription"], checklist: "MPO_PROJECT" }),
    register("records", "Suivi des projets", "Project follow-up", { line: ["recordType", "projectTitle", "responsibleName", "dueDate"], due: "dueDate", form: ["recordType", "projectId", "status", "priority", "responsibleEmployeeId", "dueDate", "description"], checklist: "MPO_RECORD" }),
  ],
  cto: [
    register("projects", "Projets techniques", "Technical projects", { line: ["responsibleCtoName", "dueDate", "mpoProjectTitle"], due: "dueDate", form: ["solutionType", "status", "priority", "responsibleCtoId", "startDate", "dueDate", "functionalSummary"], checklist: "CTO_PROJECT" }),
    register("records", "Suivi technique", "Technical follow-up", { line: ["recordType", "technicalProjectTitle", "assigneeName", "dueDate"], due: "dueDate", form: ["recordType", "technicalProjectId", "status", "priority", "assigneeEmployeeId", "dueDate", "description"], checklist: "CTO_RECORD" }),
  ],
  legal: [
    panel("summary", "Synthèse", "Summary"),
    register("cases", "Dossiers", "Cases", { line: ["requesterDepartmentName", "responsibleLegalName", "dueDate"], due: "dueDate", done: ["SIGNED"], form: ["caseType", "status", "priority", "riskLevel", "dueDate", "description"] }),
    register("contracts", "Contrats", "Contracts", { line: ["counterparty", "endDate", "internalResponsibleName"], due: "endDate", form: ["contractType", "counterparty", "status", "startDate", "endDate", "amount", "currency"] }),
    register("risks", "Risques", "Risks", { line: ["responsibleName", "dueDate", "departmentName"], due: "dueDate", form: ["riskLevel", "status", "responsibleEmployeeId", "dueDate", "description"] }),
    register("disputes", "Litiges", "Disputes", { line: ["counterparty", "dueDate", "followUpResponsibleName"], due: "dueDate", form: ["counterparty", "status", "riskLevel", "dueDate", "nextAction"] }),
    register("requests", "Demandes", "Requests", { line: ["requesterName", "desiredDueDate", "requesterDepartmentName"], due: "desiredDueDate", form: ["requestType", "status", "priority", "desiredDueDate", "description"] }),
    register("documents", "Documents", "Documents", { line: ["documentType", "reference", "expirationDate"], due: "expirationDate", form: ["documentType", "status", "expirationDate", "confidentialityLevel", "fileUrl"] }),
    register("templates", "Modèles", "Templates", { line: ["templateType", "version"], form: ["templateType", "status", "version", "content"] }),
    register("reports", "Rapports", "Reports", { line: ["reportType", "departmentName", "periodEnd"], form: ["reportType", "status", "periodStart", "periodEnd", "content"] }),
  ],
  ceo: [
    panel("summary", "Synthèse", "Summary"),
    panel("payroll-approvals", "Paies à valider", "Payroll to approve"),
    panel("work-approvals", "Prestations à valider", "Work to approve"),
    register("objectives", "Objectifs", "Objectives", { line: ["responsibleName", "departmentName", "periodEnd"], due: "periodEnd", form: ["objectiveType", "status", "priority", "responsibleEmployeeId", "periodStart", "periodEnd"], checklist: "CEO_OBJECTIVE" }),
    register("supervisionLogs", "Supervision", "Supervision", { line: ["entryType", "followUpResponsibleName", "logDate"], period: "logDate", form: ["entryType", "status", "priority", "logDate", "description", "expectedAction"], checklist: "CEO_SUPERVISION" }),
  ],
};

/** `?panel=` addresses used before #1512, in notifications already sent and in saved links. */
const FORMER_PANELS: Record<string, string> = { executive: "summary", "legal-overview": "summary", payroll: "payroll", invoices: "invoices", treasury: "treasury", "payroll-approvals": "payroll-approvals", "work-approvals": "work-approvals" };

export function resolveDepartmentView(section: InternalRegisterSection, params: { focus?: string; panel?: string }) {
  const views = DEPARTMENT_VIEWS[section];
  const known = (id?: string) => views.find((view) => view.id === id)?.id;
  // The former page of a post listed its registers under « Opérations »: it opens the first of them.
  if (params.panel === "operations" && !params.focus) return views.find((view) => view.register)!.id;
  return known(params.focus?.trim()) ?? known(params.panel ? FORMER_PANELS[params.panel] : undefined) ?? views[0].id;
}

/** A record in one of these states no longer waits for anyone: it is never late. */
export const FINISHED_STATUSES = [
  "ARCHIVED", "CANCELED", "CANCELLED", "CLOSED", "COMPLETED", "RESOLVED", "DELIVERED", "RECEIVED", "PAID", "VALIDATED", "TERMINATED", "DONE", "EXITED", "REJECTED",
  "ACHIEVED", "MISSED", "PUBLISHED", "RETIRED", "PRODUCTION", "EXPIRED",
];
