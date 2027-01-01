"use client";

import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { statusLabel } from "@/components/enterprise/core-v2/erp-v2-ui";
import { professionalErpDate, professionalErpNumber, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { meetingLocationModeLabel } from "@/components/enterprise/professional/meeting-parts";
import { priorityName, workText, type WorkKey } from "@/components/enterprise/professional/work-parts";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { waysOf, type Draft, type DraftStep } from "@/lib/enterprise/workflows/draft-editing";
import type { WorkflowChoices } from "@/lib/enterprise/workflows/editor-choices";
import { isStopped, type DefinitionAction, type RunAction } from "@/lib/enterprise/workflows/run-rules";
import words from "@/locales/professional-erp-work.fr.json";

type Dep = { labelFr: string; labelEn: string } | null;
export type DefinitionRow = {
  id: string; name: string; description: string | null; status: string; triggerType: string; triggerEntityType: string | null; triggerEventType: string | null; allowManualStart: boolean;
  runs: number; toFix: number; draft: number | null; updatedAt: string; versions: Array<{ id: string; versionNumber: number; status: string; publishedAt: string | null; createdAt: string }>; actions: DefinitionAction[];
};
export type Blocker = { code: string; message: string; stepCode?: string };
export type SavedVersion = DefinitionRow["versions"][number] & { configurationJson: unknown; publishedByName: string | null; steps: Array<{ code: string; name: string; description: string | null; stepType: string; position: number; configurationJson: unknown }>; transitions: Array<{ fromStep: { code: string }; toStep: { code: string }; outcome: string | null; priority: number; conditionJson: unknown }> };
export type DefinitionRecord = {
  definition: Omit<DefinitionRow, "versions" | "runs" | "toFix" | "draft" | "actions"> & { createdAt: string; createdByName: string | null; currentVersionId: string | null; versions: SavedVersion[] };
  runs: number; everRan: boolean; actions: DefinitionAction[]; choices: WorkflowChoices; readiness: Record<string, { ready: boolean; blockers: Blocker[] }>; editTokens: Record<string, string>;
};
export type People = {
  members: Array<{ id: string; label: string }>; everyone: Array<{ id: string; label: string }>; roles: Array<{ id: string; label: string; labelEn?: string; count: number }>; departments: Array<{ id: string; label: string; hasEligibleManager: boolean }>;
};
export const NO_PEOPLE: People = { members: [], everyone: [], roles: [], departments: [] };
export type RunRow = {
  id: string; revision: number; status: string; sourceEntityType: string; sourceEntityId: string; triggerType: string; title: string | null; reference: string | null; url: string | null; department: Dep;
  startedAt: string; updatedAt: string; completedAt: string | null; resumeAt: string | null; startedByName: string | null; failureCode: string | null; definition: { id: string; code: string; name: string }; version: { versionNumber: number };
  stepName: string | null; stepNumber: number | null; waitsFor: string | null; actions: RunAction[];
};
export type RunRecord = RunRow & {
  done: Array<{ code: string; name: string; stepType: string; status: string; at: string | null; by: string | null; outcome: string | null }>; ahead: Array<{ code: string; name: string; stepType: string }>;
  assignment: string | null; events: Array<{ id: string; eventType: string; status: string | null; summary: string | null; createdAt: string }>; sourceActivityId: string | null;
};
export type Template = { code: string; nameFr: string; nameEn: string; descriptionFr: string; descriptionEn: string; triggerEntityType: string; triggerEventType: string; compatibility: { ready: boolean } };

/** A word that may not exist: `fallback` takes its place. */
const known = (locale: ProfessionalErpLocale, key: string, fallback = "") => `wk.wf.${key}` in words ? workText(locale)(`wf.${key}` as WorkKey) : fallback;
export const entityName = (locale: ProfessionalErpLocale, type: string | null) => type ? known(locale, `of.${type}`, workText(locale)("wf.record")) : workText(locale)("wf.record");
export const fieldName = (locale: ProfessionalErpLocale, field: string) => known(locale, `field.${field}`, field);
export const actionName = (locale: ProfessionalErpLocale, action: string) => known(locale, `do.${action}`, action);
export const roleName = (locale: ProfessionalErpLocale, role: { label: string; labelEn?: string }) => locale === "en" && role.labelEn ? role.labelEn : role.label;
/** When a workflow starts: "Quand une dépense est envoyée". */
export function triggerWords(locale: ProfessionalErpLocale, definition: Pick<DefinitionRow, "triggerType" | "triggerEventType" | "allowManualStart">, both = false) {
  const t = workText(locale);
  const event = definition.triggerEventType ? known(locale, `when.${definition.triggerEventType}`) : "";
  const auto = definition.triggerType === "MANUAL" ? "" : event ? t("wf.whenIs", { event }) : t("wf.whenOther");
  return auto ? [auto, both && definition.allowManualStart ? t("wf.orByHand") : ""].filter(Boolean).join(", ") : t("wf.byHand");
}

export const isBlank = (operator: string) => operator === "EXISTS" || operator === "NOT_EXISTS";
/** A value of a record, in the words of the reader: never the code it is kept under. */
export function valueWords(locale: ProfessionalErpLocale, field: string, value: unknown, people: Pick<People, "departments"> = NO_PEOPLE): string {
  if (Array.isArray(value)) return value.map((entry) => valueWords(locale, field, entry, people)).join(", ");
  if (value === undefined || value === null) return "";
  const text = String(value);
  if (field === "status") return statusLabel(locale, text);
  if (field === "priority") return priorityName(locale, text);
  if (field === "locationMode") return meetingLocationModeLabel(locale, text);
  if (field === "departmentId") return people.departments.find((entry) => entry.id === text)?.label || text;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return professionalErpDate(text.slice(0, 10), locale);
  return /^-?\d+(\.\d+)?$/.test(text) ? professionalErpNumber(text, locale) : text;
}
type Assignment = { strategy?: string; userId?: string; role?: string; departmentId?: string };
export function whoWords(locale: ProfessionalErpLocale, assignment: Assignment | undefined, people: People) {
  const t = workText(locale);
  if (!assignment?.strategy) return t("wf.whoNobody");
  // Whoever only reads the workflow does not receive the list of the members.
  if (!people.everyone.length && ["SPECIFIC_USER", "SPECIFIC_ROLE"].includes(assignment.strategy)) return known(locale, `who.${assignment.strategy}`);
  if (assignment.strategy === "SPECIFIC_USER") return [...people.everyone, ...people.members].find((entry) => entry.id === assignment.userId)?.label.split(" · ")[0] || t("wf.whoGone");
  if (assignment.strategy === "SPECIFIC_ROLE") { const role = people.roles.find((entry) => entry.id === assignment.role); return t("wf.whoRole", { name: role ? roleName(locale, role) : assignment.role || "" }); }
  const department = assignment.departmentId && people.departments.find((entry) => entry.id === assignment.departmentId);
  return department ? t("wf.whoManagerOf", { name: department.label }) : known(locale, `who.${assignment.strategy}`, assignment.strategy);
}
const isDay = (choices: WorkflowChoices | null, field: string, value: unknown) => choices?.fields.find((entry) => entry.id === field)?.type === "DATE" || (!choices && /^\d{4}-\d{2}-\d{2}/.test(String(value)));
export function conditionWords(locale: ProfessionalErpLocale, condition: { field: string; operator: string; value?: unknown }, people: People, choices: WorkflowChoices | null) {
  const comparison = (isDay(choices, condition.field, condition.value) && known(locale, `isDay.${condition.operator}`)) || known(locale, `is.${condition.operator}`, condition.operator);
  return workText(locale)("wf.say.CONDITION", { field: fieldName(locale, condition.field), is: comparison, value: isBlank(condition.operator) ? "" : valueWords(locale, condition.field, condition.value, people) }).replace(/\s+\?/, locale === "fr" ? "\u00a0?" : "?");
}
/** What a step does, in one sentence. */
export function stepWords(locale: ProfessionalErpLocale, step: DraftStep, { people, choices, trigger }: { people: People; choices: WorkflowChoices | null; trigger: string }): string {
  const t = workText(locale);
  switch (step.stepType) {
    case "START": return trigger;
    case "CONDITION": return conditionWords(locale, step.configuration.condition, people, choices);
    case "CREATE_APPROVAL": return t("wf.say.CREATE_APPROVAL", { who: step.configuration.canonicalApprovalTarget ? t("wf.whoDesignated") : whoWords(locale, step.configuration.assignment, people) });
    case "CREATE_TASK": return t("wf.say.CREATE_TASK", { who: whoWords(locale, step.configuration.assignment, people) });
    case "NOTIFICATION": return t("wf.say.NOTIFICATION", { who: whoWords(locale, step.configuration.recipient, people) });
    case "ASSIGN": return whoWords(locale, step.configuration.assignment, people);
    case "DOMAIN_ACTION": return t("wf.say.DOMAIN_ACTION", { action: actionName(locale, step.configuration.action) });
    case "WAIT_UNTIL": { const { configuration: wait } = step; if (wait.mode === "ENTITY_DATE") return t("wf.say.waitDate", { field: fieldName(locale, wait.field) }); return wait.hours % 24 ? t("wf.say.waitHours", { count: wait.hours }) : wait.hours === 24 ? t("wf.say.waitDay") : t("wf.say.waitDays", { count: wait.hours / 24 }); }
    default: return t(step.configuration.outcome === "REJECTED" ? "wf.say.endRefused" : "wf.say.end");
  }
}
/** Where a step leads, when it is not simply to the next one. */
export function leadsWords(locale: ProfessionalErpLocale, draft: Draft, step: DraftStep, next?: string) {
  const t = workText(locale);
  const ways = waysOf(draft, step);
  const name = (code: string | null) => code ? draft.steps.find((entry) => entry.code === code)?.name || code : t("wf.leadsNowhere");
  const cancelled = ways.find((way) => way.answer === "CANCELLED"), refused = ways.find((way) => way.answer === "REJECTED");
  return ways.filter((way) => way.answer !== "CANCELLED" || (way.to !== null && way.to !== refused?.to) || cancelled?.kept).filter((way) => ways.length > 1 || way.to !== next).map((way) => t("wf.leads", { way: t(`wf.way.${way.answer}`), name: name(way.to) }));
}

/** Under the name of a step: what it does, unless its name says it already, and where it leads. */
export function stepDetail(locale: ProfessionalErpLocale, draft: Draft, step: DraftStep, next: string | undefined, known: { people: People; choices: WorkflowChoices | null; trigger: string }) {
  const does = stepWords(locale, step, known);
  return [does === step.name ? "" : does, ...leadsWords(locale, draft, step, next)].filter(Boolean).join(" · ") || undefined;
}

const DEFINITION_TONES: Record<string, StatusBadgeTone> = { ACTIVE: "success" };
export function DefinitionStanding({ definition, locale, inRecord = false }: { definition: Pick<DefinitionRow, "status">; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  return <RegisterStanding inRecord={inRecord}><StatusBadge tone={DEFINITION_TONES[definition.status] || "neutral"}>{known(locale, `st.${definition.status}`, statusLabel(locale, definition.status))}</StatusBadge></RegisterStanding>;
}
const RUN_TONES: Record<string, StatusBadgeTone> = { WAITING_APPROVAL: "warning", WAITING_TIME: "info", RUNNING: "info", COMPLETED: "success" };
export const runStatusWords = (locale: ProfessionalErpLocale, status: string) => known(locale, `run.${status === "QUEUED" ? "RUNNING" : status === "FAILED" ? "BLOCKED" : status}`, statusLabel(locale, status));
export function RunStanding({ run, locale, inRecord = false }: { run: Pick<RunRow, "status" | "stepNumber">; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const stopped = isStopped(run.status);
  return <RegisterStanding inRecord={inRecord}><StatusBadge tone={stopped ? "danger" : RUN_TONES[run.status === "QUEUED" ? "RUNNING" : run.status] || "neutral"}>{stopped && run.stepNumber ? workText(locale)("wf.stoppedAt", { count: run.stepNumber }) : runStatusWords(locale, run.status)}</StatusBadge></RegisterStanding>;
}
/** The record a run is about. Someone who may not read it knows what kind it is, and its reference. */
export const runTitle = (locale: ProfessionalErpLocale, run: Pick<RunRow, "title" | "reference" | "sourceEntityType">) => run.title || [entityName(locale, run.sourceEntityType), run.reference].filter(Boolean).join(" ");

/** Why a run stopped, and what can be done about it. */
export function causeWords(locale: ProfessionalErpLocale, run: Pick<RunRow, "failureCode" | "department"> & { assignment?: string | null; stepType?: string | null }) {
  const t = workText(locale);
  const code = run.failureCode || "";
  const say = (title: WorkKey, help: string) => ({ title: t(title), help });
  if (code === "WORKFLOW_ASSIGNEE_NOT_FOUND") {
    const title: WorkKey = run.stepType === "NOTIFICATION" ? "wf.why.nobodyTold" : run.stepType === "CREATE_APPROVAL" ? "wf.why.nobodyDecides" : "wf.why.nobodyFound";
    const department = run.department ? (locale === "en" && run.department.labelEn) || run.department.labelFr : "";
    return say(title, run.assignment === "DEPARTMENT_MANAGER" ? department ? t("wf.why.noManager", { name: department }) : t("wf.why.noDepartment") : run.assignment === "SPECIFIC_USER" ? t("wf.why.noUser") : run.assignment === "SPECIFIC_ROLE" ? t("wf.why.noRole") : run.assignment === "ENTITY_ASSIGNEE" ? t("wf.why.noAssignee") : run.assignment === "ENTITY_BUYER" ? t("wf.why.noBuyer") : t("wf.why.noOne"));
  }
  if (code === "WORKFLOW_SELF_APPROVAL_BLOCKED") return say("wf.why.self", t("wf.why.selfHelp"));
  if (code === "WORKFLOW_APPROVER_MODULE_DENIED") return say("wf.why.rights", t("wf.why.rightsHelp"));
  if (["APPROVER_NOT_ELIGIBLE", "WORKFLOW_EXECUTION_MANDATE_REVOKED"].includes(code)) return say("wf.why.nobodyDecides", t("wf.why.rightsBoth"));
  if (["WORKFLOW_APPROVAL_CONFLICT", "WORKFLOW_APPROVAL_ALREADY_LINKED", "PENDING_APPROVAL_EXISTS"].includes(code)) return say("wf.why.conflict", t("wf.why.conflictHelp"));
  if (code.startsWith("WORKFLOW_SOURCE_") || code.endsWith("_NOT_FOUND")) return say("wf.why.gone", t("wf.why.goneHelp"));
  if (code.startsWith("WORKFLOW_APPROVAL_TARGET") || code.startsWith("WORKFLOW_CANONICAL")) return say("wf.why.target", t("wf.why.targetHelp"));
  if (code === "WORKFLOW_ACTION_RECONCILIATION_REQUIRED") return say("wf.why.check", t("wf.why.checkHelp"));
  if (code === "WORKFLOW_DOMAIN_ACTION_DENIED" || code.includes("TRANSITION") || code.startsWith("INVALID_") && code.endsWith("_STATE") || code.endsWith("_REQUIRED") || code === "REVISION_CONFLICT" || code.startsWith("TASK_")) return say("wf.why.action", `wk.err.${code}` in words ? t(`err.${code}` as WorkKey) : t("wf.why.actionHelp"));
  if (code.startsWith("INVALID_") || ["WORKFLOW_CONDITION_INVALID", "WORKFLOW_CONDITION_FIELD_DENIED", "WORKFLOW_WAIT_FIELD_DENIED", "WORKFLOW_WAIT_DATE_INVALID", "WORKFLOW_NEXT_STEP_MISSING", "WORKFLOW_PLACEHOLDER_NOT_ALLOWED", "WORKFLOW_STEP_TYPE_UNSUPPORTED"].includes(code)) return say("wf.why.set", t("wf.why.setHelp"));
  return say("wf.why.other", t("wf.why.otherHelp"));
}

export type TrailStep = { key: string; title: ReactNode; detail?: ReactNode; state: "done" | "now" | "stopped" | "ahead" };
/** The steps one under the other, and how far it went. The state is written for whoever does not see the marks. */
export function Trail({ steps, locale, label }: { steps: TrailStep[]; locale: ProfessionalErpLocale; label: string }) {
  const t = workText(locale);
  return <ol aria-label={label} className="grid min-w-0">{steps.map((step, index) => <li key={step.key} data-trail={step.state} className="relative flex min-h-11 min-w-0 gap-3 pb-3 last:pb-0">
    {index < steps.length - 1 ? <span aria-hidden="true" className={`absolute left-[11px] top-7 h-[calc(100%-1.5rem)] w-0.5 ${step.state === "done" ? "bg-dtsc-success" : "bg-dtsc-border"}`} /> : null}
    <span aria-hidden="true" className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-caption font-semibold tabular-nums ${step.state === "done" ? "border-transparent bg-dtsc-success-soft text-dtsc-success" : step.state === "stopped" ? "border-dtsc-danger bg-dtsc-danger-soft text-dtsc-danger" : step.state === "now" ? "border-dtsc-ink bg-dtsc-selected text-dtsc-ink" : "border-dtsc-border text-dtsc-muted"}`}>{step.state === "done" ? <Check className="size-3.5" /> : index + 1}</span>
    <span className="min-w-0"><span className={`block text-body [overflow-wrap:anywhere] ${step.state === "ahead" ? "text-dtsc-muted" : step.state === "done" ? "text-dtsc-ink" : "font-semibold text-dtsc-ink"}`}>{step.title}{step.state === "done" ? null : <span className="sr-only"> · {t(step.state === "ahead" ? "wf.ahead" : step.state === "stopped" ? "wf.run.BLOCKED" : "wf.now")}</span>}</span>
      {step.detail ? <span className="block text-meta text-dtsc-muted [overflow-wrap:anywhere]">{step.detail}</span> : null}</span>
  </li>)}</ol>;
}
/** A length of time in the unit that says it best. */
export function lengthWords(locale: ProfessionalErpLocale, ms: number) {
  const t = workText(locale);
  const minutes = Math.round(ms / 60_000);
  return minutes < 2 ? t("wf.minute") : minutes < 120 ? t("wf.minutes", { count: minutes }) : minutes < 2880 ? t("wf.hours", { count: Math.round(minutes / 60) }) : t("wf.days", { count: Math.round(minutes / 1440) });
}
