"use client";

import { professionalErpDate, professionalErpEnumLabel, professionalErpT, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { StatusBadge } from "@/components/workspace/status-badge";
import { NGO_FIELD_ISSUE_TYPES } from "@/lib/enterprise/ngo/field-feedback-policy";
import type { ProjectMoney } from "@/lib/enterprise/projects-assets/project-money";
import type { completionBlockers, ProjectAction } from "@/lib/enterprise/projects-assets/project-rules";

type Named = { id: string; label: string };
export type ProjectLookups = {
  employees: Array<{ id: string; employeeNumber: string; displayName: string }>;
  members: Array<Named & { positionTitle: string | null }>;
  parties: Array<{ id: string; code: string; legalName: string; displayName: string | null }>;
  departments: Array<{ id: string; labelFr: string; labelEn?: string | null }>;
  sites: Array<{ id: string; code: string; name: string }>;
  contracts: Array<{ id: string; reference: string; title: string; businessPartyId: string | null }>;
  budgets: Array<{ id: string; reference: string; title: string; currency: string }>;
  documents: Array<{ id: string; title: string; documentType: string }>;
  projects: Array<{ id: string; reference: string; name: string; status: string }>;
  canReadBudgets: boolean; canReadDocuments: boolean;
};
export const NO_PROJECT_LOOKUPS: ProjectLookups = { employees: [], members: [], parties: [], departments: [], sites: [], contracts: [], budgets: [], documents: [], projects: [], canReadBudgets: false, canReadDocuments: false };

type Item = { id: string; reference: string; description: string | null; status: string; dueDate: string | null; ownerUserId: string | null; ownerName: string | null; late: boolean; revision: number; canEdit?: boolean; canCancel?: boolean; canReopen?: boolean };
export type Milestone = Item & { name: string; approvalRequired: boolean; reason: string | null; approverName: string | null; approval: { id: string; revision: number } | null; canComplete: boolean; canSubmit: boolean; canWithdraw: boolean };
export type DeliverableRights = { canSubmit: boolean; canAccept: boolean; canRequestChanges: boolean; canReject: boolean; canWithdraw: boolean; canCancel: boolean; canReopen: boolean };
export type Deliverable = Item & DeliverableRights & { projectId: string; name: string; milestoneId: string | null; documentId: string | null; documentTitle?: string | null; documentHidden?: boolean; reviewComment: string | null };
/** A deliverable as its own list reads it, with the project it belongs to and the hours approved on it. */
export type ListedDeliverable = Deliverable & { project: { id: string; reference: string; name: string; status: string }; milestone: { id: string; name: string } | null; approvedMinutes: number; billableMinutes: number };
export type Risk = Item & { title: string; category: string | null; probability: string; impact: string; severity: string; mitigationPlan: string | null; reason: string | null; canClose: boolean };
export type Issue = Item & { title: string; issueType: string | null; priority: string; resolution: string | null; canResolve: boolean; canClose: boolean };
export type TeamMember = { id: string; role: string; allocationPercent: number | null; employee: { id: string; employeeNumber: string; displayName: string; workEmail: string | null } };

export type ProjectRow = {
  id: string; reference: string; name: string; description: string | null; projectType: string; status: string; currency: string | null; indicativeBudget: string | number | null;
  startDate: string | null; targetEndDate: string | null; progressPercent: number; revision: number; ownerUserId: string | null; ownerName: string | null; late: boolean; highRisks?: number;
  programId?: string | null; program?: { id: string; reference: string; name: string } | null;
};
export type ProjectRecord = ProjectRow & {
  businessPartyId: string | null; partyName: string | null; contractId: string | null; contract: { id: string; reference: string; title: string; status: string } | null;
  departmentId: string | null; department: { labelFr: string; labelEn: string | null } | null; siteId: string | null; siteName: string | null;
  budgetId: string | null; budget: { reference: string; title: string } | null; budgetHidden: boolean;
  completedAt: string | null; closedAt: string | null; cancelledAt: string | null; statusReason: string | null;
  blockers: ReturnType<typeof completionBlockers> | null; approvedMinutes: number; billableMinutes: number;
  money: { customers: ProjectMoney[] | null; suppliers: ProjectMoney[] | null };
  canEdit: boolean; actions: ProjectAction[];
  members: TeamMember[]; milestones: Milestone[]; deliverables: Deliverable[]; risks: Risk[]; issues: Issue[];
};
/** One element of a project, with its kind: what a form corrects, and what a dialog shows. */
export type ProjectItem = { kind: "MILESTONE"; item: Milestone } | { kind: "DELIVERABLE"; item: Deliverable } | { kind: "RISK"; item: Risk } | { kind: "ISSUE"; item: Issue };
export type ItemKind = ProjectItem["kind"];

type Keyed = (key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => string;
export const projectText = (locale: ProfessionalErpLocale): Keyed => (key, values) => professionalErpT(locale, key, values);

export const PROJECT_STATUSES = ["DRAFT", "PLANNED", "ACTIVE", "AT_RISK", "BLOCKED", "COMPLETED", "CLOSED", "CANCELLED"];
export const COMMERCIAL_TYPES = ["CLIENT", "INTERNAL", "SERVICE", "IMPLEMENTATION"];
export const DELIVERABLE_STATUSES = ["DRAFT", "SUBMITTED", "CHANGES_REQUESTED", "ACCEPTED", "REJECTED", "CANCELLED"];
export const RISK_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
export const PRIORITIES = ["LOW", "NORMAL", "HIGH", "CRITICAL"];

const ROLES = { MEMBER: "pj.role.member", PROJECT_MANAGER: "pj.role.manager", CONTRIBUTOR: "pj.role.contributor", OBSERVER: "pj.role.observer" } as const;
const CATEGORIES = { SCOPE: "pj.risk.scope", SCHEDULE: "pj.risk.schedule", BUDGET: "pj.risk.budget", RESOURCE: "pj.risk.resource", QUALITY: "pj.risk.quality", TECHNICAL: "pj.risk.technical", LEGAL: "pj.risk.legal", OTHER: "pj.other" } as const;
const ISSUE_TYPES = { BLOCKER: "pj.issue.blocker", DEPENDENCY: "pj.issue.dependency", QUALITY: "pj.risk.quality", CLIENT: "pj.issue.client", TECHNICAL: "pj.risk.technical", OTHER: "pj.other" } as const;
/** A role, a category or a kind is chosen in a list, or was written by another tool: known codes are said in words, a word stays as it is. */
function named(codes: Record<string, Parameters<typeof professionalErpT>[1]>) {
  return { choices: (locale: ProfessionalErpLocale) => Object.keys(codes).map((id) => ({ id, label: professionalErpT(locale, codes[id]) })), label: (locale: ProfessionalErpLocale, value: string | null) => !value ? "" : codes[value] ? professionalErpT(locale, codes[value]) : value };
}
export const memberRoles = named(ROLES);
export const riskCategories = named(CATEGORIES);
const issueKinds = named(ISSUE_TYPES);
export const issueTypes = {
  choices: (locale: ProfessionalErpLocale, ngo: boolean) => [...issueKinds.choices(locale), ...(ngo ? NGO_FIELD_ISSUE_TYPES.map((entry) => ({ id: entry.id as string, label: entry[locale] })) : [])],
  label: (locale: ProfessionalErpLocale, value: string | null) => NGO_FIELD_ISSUE_TYPES.find((entry) => entry.id === value)?.[locale] || issueKinds.label(locale, value),
};

/** An element taken out of its project is "Retiré"; a project that will not be done is "Annulé". */
export const itemStatusLabel = (locale: ProfessionalErpLocale, status: string) => status === "CANCELLED" ? professionalErpT(locale, "pj.removed") : professionalErpEnumLabel(locale, "projectStatus", status);
function tone(status: string) {
  if (["ACCEPTED", "APPROVED", "COMPLETED", "RESOLVED"].includes(status)) return "success" as const;
  if (["ACTIVE", "IN_PROGRESS"].includes(status)) return "info" as const;
  if (["AT_RISK", "SUBMITTED", "CHANGES_REQUESTED", "OPEN"].includes(status)) return "warning" as const;
  if (["BLOCKED", "REJECTED"].includes(status)) return "danger" as const;
  return "neutral" as const;
}

export function ProjectStanding({ project, locale, inRecord = false }: { project: Pick<ProjectRow, "status" | "late" | "highRisks" | "progressPercent">; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = projectText(locale);
  return <RegisterStanding inRecord={inRecord} amount={inRecord || project.status === "CANCELLED" ? undefined : `${project.progressPercent} %`}>
    <StatusBadge tone={tone(project.status)}>{professionalErpEnumLabel(locale, "projectStatus", project.status)}</StatusBadge>
    {project.late ? <StatusBadge tone="danger">{t("pj.late")}</StatusBadge> : null}
    {project.highRisks && !["COMPLETED", "CLOSED", "CANCELLED"].includes(project.status) ? <StatusBadge tone="warning">{t(project.highRisks === 1 ? "pj.oneHighRisk" : "pj.highRisks", { count: project.highRisks })}</StatusBadge> : null}
  </RegisterStanding>;
}
export function ItemStanding({ entry, locale, inRecord = false }: { entry: ProjectItem; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = projectText(locale);
  const { item } = entry;
  const yours = (entry.kind === "MILESTONE" && entry.item.approval) || (entry.kind === "DELIVERABLE" && entry.item.canAccept);
  return <RegisterStanding inRecord={inRecord}>
    {yours ? <StatusBadge tone="warning">{t("pj.yours")}</StatusBadge> : <StatusBadge tone={tone(item.status)}>{itemStatusLabel(locale, item.status)}</StatusBadge>}
    {entry.kind === "RISK" && item.status === "OPEN" ? <StatusBadge tone={["HIGH", "CRITICAL"].includes(entry.item.severity) ? "danger" : "neutral"}>{professionalErpEnumLabel(locale, "riskLevel", entry.item.severity)}</StatusBadge> : null}
    {entry.kind === "ISSUE" && item.status === "OPEN" && ["HIGH", "CRITICAL"].includes(entry.item.priority) ? <StatusBadge tone="danger">{t("pj.priorityIs", { value: professionalErpEnumLabel(locale, "priority", entry.item.priority) })}</StatusBadge> : null}
    {item.late ? <StatusBadge tone="danger">{t("pj.late")}</StatusBadge> : null}
  </RegisterStanding>;
}

export const itemName = (entry: ProjectItem) => entry.kind === "RISK" || entry.kind === "ISSUE" ? entry.item.title : entry.item.name;
/** Why an element stands where it does, in the words of whoever decided. */
export const itemReason = (entry: ProjectItem) => entry.kind === "MILESTONE" || entry.kind === "RISK" ? entry.item.reason : entry.kind === "DELIVERABLE" ? ["CHANGES_REQUESTED", "REJECTED", "CANCELLED", "ACCEPTED"].includes(entry.item.status) ? entry.item.reviewComment : null : entry.item.resolution;
export const dueText = (locale: ProfessionalErpLocale, dueDate: string | null) => dueDate ? professionalErpT(locale, "pj.dueOn", { date: professionalErpDate(dueDate, locale) }) : "";
export function periodText(locale: ProfessionalErpLocale, project: Pick<ProjectRow, "startDate" | "targetEndDate">) {
  const start = project.startDate ? professionalErpDate(project.startDate, locale) : "";
  const end = project.targetEndDate ? professionalErpDate(project.targetEndDate, locale) : "";
  return start && end ? professionalErpT(locale, "contracts.fromTo", { start, end }) : start ? professionalErpT(locale, "contracts.since", { start }) : end ? professionalErpT(locale, "pj.until", { date: end }) : "";
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return <div className="grid min-w-0 gap-1.5">
    <div className="flex items-baseline justify-between gap-3 text-meta text-dtsc-muted"><span>{label}</span><span className="text-body font-semibold tabular-nums text-dtsc-ink">{value} %</span></div>
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} className="h-1.5 overflow-hidden rounded-full bg-dtsc-soft"><div className="h-full rounded-full bg-dtsc-blue" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>
  </div>;
}

/** A reason, in the words of whoever wrote it. */
export function ReasonNote({ title, children, danger = false }: { title: string; children?: string; danger?: boolean }) {
  return <div data-project-reason className={`rounded-control px-3 py-2 text-body ${danger ? "bg-dtsc-danger-soft text-dtsc-danger" : "bg-dtsc-soft text-dtsc-ink"}`}>
    <p className="font-semibold">{title}</p>
    {children ? <p className="mt-0.5 whitespace-pre-wrap [overflow-wrap:anywhere]">{children}</p> : null}
  </div>;
}
