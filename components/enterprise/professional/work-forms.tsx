"use client";

import { useState, type FormEvent } from "react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { priorityItems, workText, type Choice } from "@/components/enterprise/professional/work-parts";
import { Input } from "@/components/ui/input";
import { TASK_TYPES } from "@/lib/enterprise/core-v2/constants";
import { requestTypeChoices } from "@/lib/standard-work-coordination/request-i18n";

const text = (data: FormData, name: string) => String(data.get(name) || "").trim();
const orNull = (data: FormData, name: string) => text(data, name) || null;
/** What the record holds stays among the choices, even when it is no longer offered: opening a form must not empty it. */
const keeping = (choices: Choice[], id: string | null | undefined, label: string | null | undefined) => id && !choices.some((choice) => choice.id === id) ? [{ id, label: label || id }, ...choices] : choices;

const GRID = "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2";
const WIDE = "min-w-0 md:col-span-2";

type Written = { title: string; description: string | null; priority: string; assignedToUserId: string | null; assigneeName?: string | null; departmentId: string | null; dueDay: string | null };
type Common = { members: Choice[]; departments: Choice[]; onClose: () => void; onChanged: () => void; send: (body: Record<string, unknown>) => Promise<unknown> };

/** Who, by when and how urgent: the same three questions for a task and for a request. */
function Handling({ value, members, departments, assignee, assigneeHelp, nobody }: { value?: Partial<Written>; members: Choice[]; departments: Choice[]; assignee: string; assigneeHelp: string; nobody: string }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  return <>
    <Field label={assignee} help={assigneeHelp}><NativeSelect name="assignedToUserId" defaultValue={value?.assignedToUserId || ""} items={[{ id: "", label: nobody }, ...keeping(members, value?.assignedToUserId, value?.assigneeName)]} /></Field>
    <Field label={t("due")} help=""><Input name="dueOn" type="date" defaultValue={value?.dueDay || ""} /></Field>
    <Field label={t("priority")} help=""><NativeSelect name="priority" required defaultValue={value?.priority || "NORMAL"} items={priorityItems(locale)} /></Field>
    <Field label={t("department")} help=""><NativeSelect name="departmentId" defaultValue={value?.departmentId || ""} items={[{ id: "", label: t("noDepartment") }, ...keeping(departments, value?.departmentId, null)]} /></Field>
  </>;
}
const handling = (data: FormData) => ({ assignedToUserId: orNull(data, "assignedToUserId"), dueOn: orNull(data, "dueOn"), priority: text(data, "priority"), departmentId: orNull(data, "departmentId") });

/** A task, written or corrected. `value` without `editing`: what is proposed for a new one. */
export function TaskForm({ value, editing = false, members, departments, onClose, onChanged, send }: Common & { value?: Partial<Written> & { taskType?: string }; editing?: boolean }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save(() => send({ ...(editing ? {} : { taskType: text(data, "taskType") }), title: text(data, "title"), description: orNull(data, "description"), ...handling(data) }), t(editing ? "saved" : "t.created"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(editing ? "t.editTitle" : "t.new")} formId="work-task" submitLabel={t(editing ? "save" : "t.create")} busy={saving} error={error} className="max-w-2xl" onClose={onClose} onSubmit={submit}>
    <div className={GRID}>
      <div className={WIDE}><Field label={t("title")} help={t("t.titleHint")}><Input name="title" required minLength={3} maxLength={180} defaultValue={value?.title || ""} autoComplete="off" /></Field></div>
      <Handling value={value} members={members} departments={departments} assignee={t("t.assignee")} assigneeHelp={t("t.assigneeHelp")} nobody={t("nobody")} />
      <div className={WIDE}><Field label={t("description")} help=""><textarea name="description" rows={4} maxLength={5000} defaultValue={value?.description || ""} className={FINANCE_TEXTAREA} /></Field></div>
      {editing ? null : <Field label={t("t.kind")} help=""><NativeSelect name="taskType" required defaultValue={value?.taskType || "TASK"} items={TASK_TYPES.map((id) => ({ id, label: t(`t.kind.${id}`) }))} /></Field>}
    </div>
  </FinanceFormDialog>;
}

/** A request is sent as soon as it is written. It is kept as a draft only when its author asks for it. */
export function RequestForm({ value, proposed, members, departments, onClose, onChanged, send }: Common & { value?: Written & { requestType: string; status: string }; /** What a new request starts from, such as a decision. */ proposed?: Partial<Written> }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  const [draft, setDraft] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save(() => send({ requestType: text(data, "requestType"), title: text(data, "title"), description: text(data, "description"), ...handling(data), ...(value ? {} : { submit: !draft }) }), t(value ? "saved" : draft ? "r.drafted" : "r.created"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(value ? "r.editTitle" : "r.new")} formId="work-request" submitLabel={t(value || draft ? "save" : "r.send")} busy={saving} error={error} className="max-w-2xl" onClose={onClose} onSubmit={submit}>
    <div className={GRID}>
      <div className={WIDE}><Field label={t("r.kind")} help=""><NativeSelect name="requestType" required defaultValue={value?.requestType || "GENERAL"} items={requestTypeChoices(locale)} /></Field></div>
      <div className={WIDE}><Field label={t("title")} help=""><Input name="title" required minLength={3} maxLength={180} defaultValue={(value || proposed)?.title || ""} autoComplete="off" /></Field></div>
      <div className={WIDE}><Field label={t("description")} help=""><textarea name="description" required minLength={3} maxLength={5000} rows={4} defaultValue={(value || proposed)?.description || ""} className={FINANCE_TEXTAREA} /></Field></div>
      <Handling value={value || proposed} members={members} departments={departments} assignee={t("r.assignee")} assigneeHelp={t("r.assigneeHelp")} nobody={t("r.nobody")} />
      {value ? null : <label className="flex min-h-11 min-w-0 items-center gap-3 md:col-span-2 text-body text-dtsc-ink"><input type="checkbox" checked={draft} onChange={(event) => setDraft(event.target.checked)} className="size-5 shrink-0 accent-[var(--dtsc-action)]" /><span className="min-w-0">{t("r.keepDraft")}</span></label>}
    </div>
  </FinanceFormDialog>;
}
