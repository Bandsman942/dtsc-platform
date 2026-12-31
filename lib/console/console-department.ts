import { UserRole } from "@prisma/client";
import { buildCeoDatasets, buildCooDatasets, buildCtoDatasets, buildHrcfoDatasets, buildLaDatasets, buildMpoDatasets, buildScoDatasets } from "@/lib/admin-operations";
import type { OperationDataset, OperationField, OperationRecord } from "@/lib/admin-operations-types";
import type { ConsoleSectionId } from "@/lib/console/console-routes";
import { getInternalRegisterPage, getInternalRegisterRecord, startOfToday, type InternalRegisterSection } from "@/lib/console/internal-register-page";
import { DEPARTMENT_VIEWS, FINISHED_STATUSES, type RegisterSpec } from "@/lib/console/registers/catalog";
import { recordHistory, type RecordEvent } from "@/lib/console/registers/record-history";
import { POSTED_TRANSACTION_STATUSES, putAwayStatus, resumeStatus } from "@/lib/console/registers/record-state";
import { translateInternalAdminFieldCopy, translateInternalAdminStatus } from "@/lib/i18n";
import { formatEnumLabel } from "@/lib/labels";
import { prisma } from "@/lib/prisma";

type Locale = "fr" | "en";
type Rows = Array<Record<string, unknown>>;
type References = Partial<Record<"employees" | "departments" | "positions" | "accounts" | "budgets" | "staffUsers" | "vendors" | "materialItems" | "assets" | "purchaseRequests" | "logistics" | "operations" | "tasks" | "meetingGroups" | "mpoProjects" | "ctoProjects" | "cases", Rows>>;

export type RegisterRow = { id: string; title: string; status: string; line: string; amount: string | null; priority: string | null; late: boolean; away: boolean };
export type RegisterField = OperationField & { first: boolean };
export type RegisterDetail = RegisterRow & {
  updatedAt: string;
  values: Record<string, string>;
  facts: Array<{ name: string; label: string; value: string }>;
  texts: Array<{ name: string; label: string; value: string }>;
  file: { href: string; label: string | null } | null;
  history: RecordEvent[];
  /** « posted »: validated money, whose figures no longer change. « managed »: the record is written by another module. */
  lock: "posted" | "managed" | null;
};
export type RegisterDataset = {
  section: InternalRegisterSection;
  register: { id: string; label: string; note: string | null; checklist: RegisterSpec["checklist"] | null; endpoint: string; hasDue: boolean };
  rows: RegisterRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number; hasNextPage: boolean; hasPreviousPage: boolean };
  /** Every state found or possible, with its number of records for the same search and period. */
  statuses: Array<{ value: string; label: string; count: number }>;
  fields: RegisterField[];
  defaultStatus: string;
  detail: RegisterDetail | null;
  /** The address names a record that cannot be found. */
  missing: boolean;
};

const PRIORITY_COLUMNS = ["priority", "urgency", "severity", "riskLevel"];
const URGENT = ["HIGH", "CRITICAL", "URGENT"];
const PEOPLE = 2_000;
const LINKS = 200;
const live = { status: { not: "ARCHIVED" } } as const;

/** The lists behind the choices of a form. A person who left, an item put away and a salary are never sent to the browser. */
async function loadReferences(section: InternalRegisterSection, register: string, canOpen: (id: ConsoleSectionId) => boolean): Promise<References> {
  const people = () => prisma.hrcfoEmployee.findMany({ where: { status: { not: "EXITED" } }, orderBy: { fullName: "asc" }, take: PEOPLE, select: { id: true, userId: true, fullName: true, email: true, status: true } });
  const departments = () => prisma.department.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, take: 500, select: { id: true, name: true, status: true } });
  const titled = { orderBy: { updatedAt: "desc" as const }, take: LINKS, where: live, select: { id: true, title: true, status: true } };
  const named = (rows: Promise<Rows>, open = true) => open ? rows : Promise.resolve([]);
  if (section === "hr-cfo") {
    const [employees, departmentRows, positions, accounts, budgets, staffUsers] = await Promise.all([
      register === "employees" ? people() : [],
      ["employees", "budgets", "transactions", "positions"].includes(register) ? departments() : [],
      register === "employees" ? prisma.dtscPosition.findMany({ where: { status: "ACTIVE" }, orderBy: [{ hierarchyLevel: "asc" }, { title: "asc" }], select: { id: true, title: true, code: true, status: true } }) : [],
      ["budgets", "transactions"].includes(register) ? prisma.financialAccount.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, accountType: true, currency: true, status: true } }) : [],
      register === "transactions" ? prisma.hrcfoBudget.findMany({ where: { status: { in: ["OPEN", "MONITORING"] } }, orderBy: { name: "asc" }, take: 500, select: { id: true, name: true, status: true, amount: true, spentAmount: true, accountId: true } }) : [],
      register === "employees" ? prisma.user.findMany({ where: { role: { not: UserRole.CLIENT }, hrcfoEmployee: { is: null } }, orderBy: { name: "asc" }, take: PEOPLE, select: { id: true, name: true, email: true, role: true, status: true } }) : [],
    ]);
    return { employees, departments: departmentRows, positions, accounts, budgets: budgets.map((budget) => ({ ...budget, amount: Number(budget.amount), spentAmount: Number(budget.spentAmount) })), staffUsers };
  }
  const [employees, departmentRows] = await Promise.all([people(), departments()]);
  const base = { employees, departments: departmentRows };
  if (section === "sco") {
    if (register === "vendors") return base;
    const [vendors, materialItems, assets, purchaseRequests, logistics, budgets, mpoProjects, ctoProjects, tasks] = await Promise.all([
      prisma.scoVendor.findMany({ where: { status: { in: ["ACTIVE", "WATCHLIST"] } }, orderBy: { name: "asc" }, take: 500, select: { id: true, name: true, category: true, status: true } }),
      ["inventory", "assets"].includes(register) ? prisma.materialItem.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, take: 500, select: { id: true, name: true, itemType: true, category: true, status: true } }) : [],
      register === "purchaseRequests" ? prisma.scoAsset.findMany({ where: live, orderBy: { updatedAt: "desc" }, take: LINKS, select: { id: true, tag: true, name: true } }) : [],
      register === "assets" ? prisma.scoPurchaseRequest.findMany(titled) : [],
      ["purchaseRequests", "inventory"].includes(register) ? prisma.scoLogisticsEvent.findMany(titled) : [],
      named(prisma.hrcfoBudget.findMany({ where: { status: { notIn: ["CLOSED", "ARCHIVED"] } }, orderBy: { name: "asc" }, take: LINKS, select: { id: true, name: true, ownerDepartment: true, status: true } }), register === "purchaseRequests" && canOpen("hr-cfo")),
      named(prisma.mpoProject.findMany(titled), canOpen("mpo")),
      named(prisma.ctoTechnicalProject.findMany(titled), canOpen("cto")),
      named(prisma.cooTask.findMany(titled), canOpen("coo")),
    ]);
    return { ...base, vendors, materialItems, assets, purchaseRequests, logistics, budgets, mpoProjects, ctoProjects, tasks };
  }
  if (section === "coo") {
    const [operations, tasks, meetingGroups] = await Promise.all([
      ["tasks", "departmentRequests", "blockers", "reports"].includes(register) ? prisma.cooOperation.findMany(titled) : [],
      ["departmentRequests", "blockers"].includes(register) ? prisma.cooTask.findMany(titled) : [],
      register === "meetings" ? prisma.collaborationGroup.findMany({ where: { status: "ACTIVE" }, orderBy: { updatedAt: "desc" }, take: LINKS, select: { id: true, name: true, groupType: true } }) : [],
    ]);
    return { ...base, operations, tasks, meetingGroups };
  }
  if (section === "mpo") return { ...base, mpoProjects: register === "records" ? await prisma.mpoProject.findMany(titled) : [] };
  if (section === "cto") {
    const [mpoProjects, ctoProjects] = await Promise.all([prisma.mpoProject.findMany(titled), register === "records" ? prisma.ctoTechnicalProject.findMany(titled) : []]);
    return { ...base, mpoProjects, ctoProjects };
  }
  if (section === "legal") {
    const linked = ["cases", "risks", "requests"].includes(register);
    const [cases, mpoProjects, ctoProjects, purchaseRequests] = await Promise.all([
      ["contracts", "documents"].includes(register) ? prisma.legalCase.findMany(titled) : [],
      named(prisma.mpoProject.findMany(titled), linked && canOpen("mpo")),
      named(prisma.ctoTechnicalProject.findMany(titled), linked && canOpen("cto")),
      named(prisma.scoPurchaseRequest.findMany(titled), linked && canOpen("sco")),
    ]);
    return { ...base, cases, mpoProjects, ctoProjects, purchaseRequests };
  }
  return base;
}

/** The definition of the form comes from `admin-operations`, fed with the lists above and no record. */
function datasetOf(section: InternalRegisterSection, register: string, lists: References): OperationDataset {
  const rows = (key: keyof References) => lists[key] ?? [];
  const people = { employees: rows("employees"), departments: rows("departments") };
  const datasets = section === "hr-cfo" ? buildHrcfoDatasets({ ...people, budgets: rows("budgets"), transactions: [], payrolls: [], accounts: rows("accounts"), positions: rows("positions"), staffUsers: rows("staffUsers") })
    : section === "sco" ? buildScoDatasets({ ...people, materialItems: rows("materialItems"), vendors: rows("vendors"), purchaseRequests: rows("purchaseRequests"), inventory: [], assets: rows("assets"), logistics: rows("logistics"), budgets: rows("budgets"), mpoProjects: rows("mpoProjects"), ctoProjects: rows("ctoProjects"), cooTasks: rows("tasks") })
    : section === "coo" ? buildCooDatasets({ ...people, operations: rows("operations"), tasks: rows("tasks"), recurringTasks: [], departmentRequests: [], blockers: [], meetings: [], meetingGroups: rows("meetingGroups"), workflows: [], reports: [] })
    : section === "ceo" ? buildCeoDatasets({ ...people, objectives: [], supervisionLogs: [] })
    : section === "mpo" ? buildMpoDatasets({ ...people, projects: rows("mpoProjects"), records: [] })
    : section === "cto" ? buildCtoDatasets({ ...people, projects: rows("ctoProjects"), records: [], mpoProjects: rows("mpoProjects") })
    : buildLaDatasets({ ...people, cases: rows("cases"), contracts: [], templates: [], risks: [], documents: [], disputes: [], requests: [], reports: [], mpoProjects: rows("mpoProjects"), ctoProjects: rows("ctoProjects"), scoPurchaseRequests: rows("purchaseRequests") });
  return datasets.find((dataset) => dataset.id === register)!;
}

const DATE = /^\d{4}-\d{2}-\d{2}(T|$)/;
const CODE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;
const day = (value: string, locale: Locale) => new Date(value.slice(0, 10) + "T12:00:00Z").toLocaleDateString(locale === "en" ? "en-GB" : "fr-FR", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
/** Codes shared by many registers have their words; a name typed in capitals stays as it is. */
const words = (column: string, value: unknown, locale: Locale) => {
  if (value === null || value === undefined || value === "") return "";
  const text = String(value);
  if (DATE.test(text)) return day(text, locale);
  return CODE.test(text) && /Type|Category|category|frequency|accountType/.test(column) ? translateInternalAdminStatus(locale, text) : text;
};

function money(record: OperationRecord, locale: Locale) {
  if (record.amount === null || record.amount === undefined) return null;
  if (record.currency === "%") return record.amount ? `${record.amount} %` : null;
  return `${record.amount.toLocaleString(locale === "en" ? "en-GB" : "fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${record.currency && record.currency !== "—" ? record.currency : ""}`.trim();
}

function rowOf(section: InternalRegisterSection, spec: RegisterSpec, record: OperationRecord, locale: Locale): RegisterRow {
  const row = record.row ?? {};
  const due = spec.due ? row[spec.due] : null;
  const priority = PRIORITY_COLUMNS.map((column) => row[column]).find((value) => typeof value === "string" && URGENT.includes(value));
  return {
    id: record.id, title: record.title, status: record.status,
    line: spec.line.map((column) => words(column, row[column], locale)).filter(Boolean).join(" · "),
    // A salary is read in the record, not in a list left open on a screen.
    amount: section === "hr-cfo" && spec.id === "employees" ? null : money(record, locale),
    priority: typeof priority === "string" ? priority : null,
    late: Boolean(due && ![...FINISHED_STATUSES, ...(spec.done ?? [])].includes(record.status) && new Date(String(due)) < startOfToday()),
    away: record.status === putAwayStatus(section, spec.id),
  };
}

/** The column that holds the name of a linked record, for a link that the lists no longer offer. */
const FORMER_NAMES: Record<string, string[]> = { departmentId: ["departmentName", "department", "ownerDepartment"], positionId: ["positionTitle"], managerUserId: ["managerName"], userId: ["fullName"], projectId: ["projectTitle"], technicalProjectId: ["technicalProjectTitle"], mpoProjectId: ["mpoProjectTitle"] };
function formerName(field: string, row: Record<string, unknown>) {
  const columns = [...(FORMER_NAMES[field] ?? []), field.replace(/Id$/, "Name"), field.replace(/EmployeeId$/, "Name")];
  const found = columns.filter((column) => column !== field).map((column) => row[column]).find((value) => typeof value === "string" && value);
  return typeof found === "string" ? found : null;
}

function localized(fields: OperationField[], spec: RegisterSpec, locale: Locale): RegisterField[] {
  const say = (text: string) => translateInternalAdminFieldCopy(locale, text);
  const rank = (name: string) => { const index = spec.form.indexOf(name); return index < 0 ? spec.form.length : index; };
  return fields.filter((field) => field.type !== "preview").map((field) => ({
    ...field,
    first: Boolean(field.required) || spec.form.includes(field.name),
    label: say(field.label),
    ...(field.placeholder ? { placeholder: say(field.placeholder) } : {}),
    ...(field.helperText ? { helperText: say(field.helperText) } : {}),
    // The archive has its own action: it is not one more state to pick.
    ...(field.options ? { options: field.options.filter((option) => field.name !== "status" || !(["ARCHIVED", "EXITED"].includes(option.value) || (option.value === "CANCELED" && spec.id === "transactions"))).map((option) => ({
      ...option,
      label: option.value === "true" ? say("Oui") : option.value === "false" ? say("Non") : option.label === formatEnumLabel(option.value) ? translateInternalAdminStatus(locale, option.value) : option.label,
    })) } : {}),
  })).sort((a, b) => Number(b.required ?? false) - Number(a.required ?? false) || rank(a.name) - rank(b.name));
}

function detailOf(section: InternalRegisterSection, spec: RegisterSpec, record: OperationRecord, fields: RegisterField[], history: RecordEvent[], locale: Locale, linkedLabel: string): RegisterDetail {
  const values = record.values ?? {};
  const row = record.row ?? {};
  const facts: RegisterDetail["facts"] = [];
  const texts: RegisterDetail["texts"] = [];
  for (const field of fields) {
    const value = values[field.name];
    if (!value || field.name === "status" || field.type === "file" || field.type === "hidden") continue;
    if (field.type === "textarea") { texts.push({ name: field.name, label: field.label, value }); continue; }
    const label = (item: string) => field.options?.find((option) => option.value === item)?.label.split(" · ")[0];
    const shown = field.type === "date" ? day(value, locale)
      : field.type === "select-multiple" ? value.split(",").map((item) => label(item.trim()) ?? item.trim()).filter((item) => !/^c[a-z0-9]{20,}$/.test(item)).join(", ")
      : field.type === "select" ? label(value) ?? formerName(field.name, row) ?? (CODE.test(value) ? translateInternalAdminStatus(locale, value) : /Id$/.test(field.name) ? linkedLabel : value)
      : field.name === "monthlyCompensation" ? `${Number(value).toLocaleString(locale === "en" ? "en-GB" : "fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`
      : field.type === "number" ? Number(value).toLocaleString(locale === "en" ? "en-GB" : "fr-FR", { maximumFractionDigits: 2 })
      : value;
    if (shown) facts.push({ name: field.name, label: field.label, value: shown });
  }
  const attachment = fields.find((field) => field.type === "file" && values[field.name]);
  const href = attachment ? values[attachment.name] : record.href;
  return {
    ...rowOf(section, spec, record, locale), updatedAt: new Date(String(record.updatedAt)).toISOString(), values, facts, texts, history,
    file: href && (href.startsWith("/api/") || /^https:\/\//.test(href)) ? { href, label: attachment?.label ?? null } : null,
    lock: section === "hr-cfo" && spec.id === "transactions" ? row.sourceType ? "managed" : POSTED_TRANSACTION_STATUSES.includes(record.status) ? "posted" : null : null,
  };
}

/** Keeps the choices that a record already has, even when the lists no longer offer them: saving never drops them. */
function withCurrentChoices(fields: RegisterField[], detail: RegisterDetail | null) {
  if (!detail) return fields;
  return fields.map((field) => {
    const value = detail.values[field.name];
    if (field.type !== "select" || !value || field.options?.some((option) => option.value === value)) return field;
    return { ...field, options: [{ value, label: detail.facts.find((fact) => fact.name === field.name)?.value ?? value }, ...(field.options ?? [])] };
  });
}

export async function getRegisterDataset({ section, viewId, locale, canOpen, linkedLabel, ...query }: {
  section: InternalRegisterSection; viewId: string; locale: Locale; canOpen: (id: ConsoleSectionId) => boolean; linkedLabel: string;
  page: number; pageSize: number; search?: string; status?: string; from?: string; to?: string; scope?: "current" | "away"; late?: boolean; open?: string;
}): Promise<RegisterDataset> {
  const spec = DEPARTMENT_VIEWS[section].find((view) => view.id === viewId)!.register!;
  const { open, ...filters } = query;
  const [page, references, record, history] = await Promise.all([
    getInternalRegisterPage({ section, datasetId: spec.id, display: spec, ...filters }),
    loadReferences(section, spec.id, canOpen),
    open ? getInternalRegisterRecord(section, spec.id, open) : null,
    open ? recordHistory(section, spec.id, open) : [],
  ]);
  const definition = datasetOf(section, spec.id, references);
  const fields = localized(definition.fields, spec, locale);
  const detail = record ? detailOf(section, spec, record, fields, history, locale, linkedLabel) : null;
  const possible = [...new Set([...definition.statusOptions.map((option) => option.value), ...Object.keys(page.statusCounts)])];
  return {
    section,
    register: { id: spec.id, label: spec.label[locale === "en" ? 1 : 0], note: spec.note?.[locale === "en" ? 1 : 0] ?? null, checklist: spec.checklist ?? null, endpoint: definition.endpoint, hasDue: Boolean(spec.due) },
    rows: page.records.map((item) => rowOf(section, spec, item, locale)),
    pagination: { page: page.page, pageSize: page.pageSize, total: page.total, totalPages: page.totalPages, hasNextPage: page.hasNextPage, hasPreviousPage: page.hasPreviousPage },
    statuses: possible.map((value) => ({ value, label: translateInternalAdminStatus(locale, value), count: page.statusCounts[value] ?? 0 })),
    fields: withCurrentChoices(fields, detail),
    defaultStatus: resumeStatus(section, spec.id),
    detail,
    missing: Boolean(open && !record),
  };
}
