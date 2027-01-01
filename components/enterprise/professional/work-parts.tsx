"use client";

import { useRef, type ReactNode } from "react";
import { statusLabel } from "@/components/enterprise/core-v2/erp-v2-ui";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { professionalErpDate, professionalErpT, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalApiError, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import type { RecordChange, RecordEvent } from "@/components/enterprise/professional/record-sections";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import type { RequestAction, TaskAction } from "@/lib/enterprise/core-v2/work-rules";
import type { ProfessionalErpKey } from "@/lib/i18n";
import words from "@/locales/professional-erp-work.fr.json";

export type WorkKey = Extract<ProfessionalErpKey, `wk.${string}`> extends `wk.${infer Key}` ? Key : never;
type Values = Record<string, string | number>;
/** The words of the daily work: tasks, requests, approvals and reminders. */
export const workText = (locale: ProfessionalErpLocale) => (key: WorkKey, values?: Values) => professionalErpT(locale, `wk.${key}` as Parameters<typeof professionalErpT>[1], values);
/** A word that may not exist: `fallback` takes its place. */
const known = (locale: ProfessionalErpLocale, key: string) => `wk.${key}` in words ? workText(locale)(key as WorkKey) : null;

export type Choice = { id: string; label: string };
type Department = { labelFr: string; labelEn: string } | null;
type Due = { dueDay: string | null; dueTime: string | null; late: boolean; today: boolean };
type Shared = Due & { id: string; revision: number; title: string; description: string | null; status: string; priority: string; assignedToUserId: string | null; assigneeName: string | null; departmentId: string | null; department: Department; createdAt: string; canEdit: boolean };
export type TaskRow = Shared & { taskType: string; creatorName: string | null; checklist: { total: number; done: number } | null; blockedBy: string | null; completedAt: string | null; actions: TaskAction[] };
export type TaskRecord = TaskRow & {
  points: Array<{ id: string; title: string; isCompleted: boolean; position: number }>;
  blockers: Array<{ id: string; reason: string; status: string; resolutionComment: string | null; createdAt: string; responsibleName: string | null; createdByName: string | null }>;
  links: Array<{ id: string; waitsFor: boolean; task: { id: string; title: string; status: string } | null }>;
  source: { kind: "REQUEST" | "MEETING" | "OTHER"; title: string | null; url: string | null } | null;
};
export type RequestRow = Shared & { requestType: string; requestedByUserId: string; requesterName: string | null; asked: boolean; actions: RequestAction[] };
export type RequestRecord = RequestRow & {
  awaitsDecision: boolean; canCreateTask: boolean; canAskApproval: boolean;
  comments: Array<{ id: string; content: string; at: string; author: string | null; mine: boolean }>;
  tasks: Array<{ id: string; title: string; status: string; assigneeName: string | null }>;
  approvals: Array<{ id: string; status: string; approverName: string | null; requestedAt: string; comment: string | null }>;
};
export type FormerRecord = { id: string; title: string; description: string | null; status: string; updatedAt: string };

export const PRIORITIES = ["CRITICAL", "HIGH", "NORMAL", "LOW"];
export const priorityName = (locale: ProfessionalErpLocale, priority: string) => known(locale, `p.${priority}`) || priority;
export const priorityItems = (locale: ProfessionalErpLocale): Choice[] => PRIORITIES.map((id) => { const name = priorityName(locale, id); return { id, label: name.charAt(0).toUpperCase() + name.slice(1) }; });
/** Said only when it says something: most of the work is of normal priority. */
export const priorityWords = (locale: ProfessionalErpLocale, priority: string) => priority === "NORMAL" ? "" : workText(locale)("priorityIs", { value: priorityName(locale, priority) });
export const departmentLabel = (locale: ProfessionalErpLocale, department: Department) => department ? (locale === "en" ? department.labelEn || department.labelFr : department.labelFr) : "";

/** Days between two dates written YYYY-MM-DD, whatever the clock of the device. */
const daysLate = (dueDay: string, today: string) => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDay}T00:00:00Z`)) / 86_400_000);
export function dueWords(locale: ProfessionalErpLocale, due: Due) {
  const t = workText(locale);
  if (!due.dueDay) return "";
  const date = professionalErpDate(due.dueDay, locale);
  return due.dueTime ? t("dueAtTime", { date, time: due.dueTime }) : t("dueOn", { date });
}

/** Where a task or a request stands; `many`: what a filter opens. */
export const workStatus = (locale: ProfessionalErpLocale, status: string, many = false) => known(locale, `${many ? "sts" : "st"}.${status}`) || statusLabel(locale, status);
/** In a record, the name of the fact already says what the day is. */
export const dueFact = (locale: ProfessionalErpLocale, due: Due) => due.dueDay ? [professionalErpDate(due.dueDay, locale), due.dueTime].filter(Boolean).join(" · ") : workText(locale)("noDue");

const TONES: Record<string, StatusBadgeTone> = { TODO: "neutral", DRAFT: "neutral", SUBMITTED: "warning", IN_PROGRESS: "info", IN_REVIEW: "info", BLOCKED: "danger", REJECTED: "danger", DONE: "success", FULFILLED: "success", APPROVED: "success", CANCELLED: "neutral" };
/** Where the work stands. A date that has passed, or that is today, is said first: it is what someone looks for. */
export function WorkStanding({ work, locale, today, extra, inRecord = false, card = false }: { work: Pick<Shared, "status" | "dueDay" | "dueTime" | "late" | "today">; locale: ProfessionalErpLocale; /** The day of the reader: how late the work is. */ today: string; extra?: ReactNode; inRecord?: boolean; /** On a card of the board, whose column already says the status. */ card?: boolean }) {
  const t = workText(locale);
  const late = work.late && work.dueDay ? Math.max(1, daysLate(work.dueDay, today)) : 0;
  return <RegisterStanding inRecord={inRecord || card}>
    {late ? <StatusBadge tone="danger">{late === 1 ? t("lateOne") : t("lateSince", { count: late })}</StatusBadge> : work.today ? <StatusBadge tone="warning">{work.dueTime ? t("dueTodayAt", { time: work.dueTime }) : t("today")}</StatusBadge> : null}
    {extra}
    {card ? null : inRecord || (!late && !work.today && !extra) || work.status === "BLOCKED" ? <StatusBadge tone={TONES[work.status] || "neutral"}>{workStatus(locale, work.status)}</StatusBadge> : null}
  </RegisterStanding>;
}

const CONFLICTS = ["REVISION_CONFLICT", "VERSION_MISMATCH", "INVALID_TASK_TRANSITION", "INVALID_REQUEST_TRANSITION", "INVALID_STATE", "INVALID_MEETING_TRANSITION", "ALREADY_DECIDED", "APPROVAL_ALREADY_DECIDED"];
export const isConflict = (issue: unknown) => issue instanceof ProfessionalApiError && CONFLICTS.includes(issue.code);
/** What went wrong, in the language of the reader. A sentence written by the server is French: it is not shown in English. */
export function workError(locale: ProfessionalErpLocale, issue: unknown) {
  const code = issue instanceof ProfessionalApiError ? issue.code : "";
  const words = code ? known(locale, `err.${code}`) : null;
  if (words) return new Error(words);
  return locale === "fr" && issue instanceof Error ? issue : new Error(workText(locale)("failed"));
}

/**
 * Sends a step on one record. The record may have moved since it was read: it is read again, so that the same step can be
 * asked again from the same window with what is true now. A form does not do so (`strict`): it would write over what someone else has just written.
 */
export function useWorkSender({ endpoint, locale, revisionOf, onStale }: { endpoint: string; locale: ProfessionalErpLocale; revisionOf: (body: Record<string, unknown>) => number | undefined; onStale: () => void }) {
  const revisions = useRef(new Map<string, number>());
  return async (record: { id: string; revision: number }, path: string, body: Record<string, unknown>, { method = "POST", strict = false }: { method?: "POST" | "PATCH" | "DELETE"; strict?: boolean } = {}) => {
    const revision = strict ? record.revision : Math.max(record.revision, revisions.current.get(record.id) ?? 0);
    try { return await professionalMutation(`${endpoint}/${record.id}${path}`, { ...body, revision }, method); }
    catch (issue) {
      if (!isConflict(issue)) throw workError(locale, issue);
      if (strict) throw new Error(workText(locale)("err.EDIT_CONFLICT"));
      const fresh = await professionalRequest(`${endpoint}/${record.id}`).catch(() => null);
      const now = fresh ? revisionOf(fresh) : undefined;
      if (now) revisions.current.set(record.id, now);
      onStale();
      throw workError(locale, issue);
    }
  };
}

const FIELDS: Record<string, WorkKey> = { title: "title", description: "description", priority: "priority", assignedToUserId: "t.assignee", departmentId: "department", dueAt: "due", requestType: "r.kind" };
export const workHistory = (locale: ProfessionalErpLocale) => {
  const t = workText(locale);
  return {
    say: (entry: RecordEvent) => ({ what: known(locale, `ev.${entry.type.replace(/^ENTERPRISE_/, "")}`) || t("ev.other"), comment: entry.comment }),
    field: (name: string) => FIELDS[name] ? t(FIELDS[name]) : t("ev.other"),
    // The former title and the former description say what changed. A code or an identifier says nothing.
    former: (change: RecordChange) => change.from === null || change.from === "" ? "" : change.field === "priority" ? priorityName(locale, String(change.from)) : change.field === "dueAt" ? professionalErpDate(String(change.from), locale)
      : ["title", "assignedToUserId"].includes(change.field) ? String(change.from) : "",
  };
};

/** The day of the reader, written YYYY-MM-DD. */
export function readerToday(now = new Date()) { const pad = (value: number) => String(value).padStart(2, "0"); return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; }

export const dueColumn: FinanceExportColumn = { key: "due", labelFr: "Échéance", labelEn: "Due date", get: (row) => String(row.dueDay || "") };
export const departmentColumn = (locale: ProfessionalErpLocale): FinanceExportColumn => ({ key: "department", labelFr: "Département", labelEn: "Department", get: (row) => departmentLabel(locale, row.department as Department) });

/** What an older version kept is read here, and changed no more. */
export function FormerRecords({ records, locale }: { records: FormerRecord[]; locale: ProfessionalErpLocale }) {
  const t = workText(locale);
  return records.length ? <ModuleSection title={t("former")} description={t("formerHelp")} count={records.length}>
    <BusinessList ariaLabel={t("former")}>{records.map((record) => <BusinessListItem key={record.id} title={record.title} status={<StatusBadge>{statusLabel(locale, record.status)}</StatusBadge>} meta={professionalErpDate(record.updatedAt, locale)} description={record.description || undefined} />)}</BusinessList>
  </ModuleSection> : null;
}
