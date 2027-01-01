"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive, CheckCircle2, PauseCircle, Pencil, Play, Plus, RotateCcw, XCircle } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { TaskCoordinationPanel } from "@/components/enterprise/core-v2/task-coordination-panel";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { FinanceRecordDialog, HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { professionalErpDate, professionalErpEnumLabel, useProfessionalErpLocale, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, ProfessionalTabs, professionalMutation, professionalRequest, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { ProjectActDialog, type ProjectAct } from "@/components/enterprise/professional/project-acts";
import { RecordHistory, RecordWords } from "@/components/enterprise/professional/record-sections";
import { RecordFacts, useAddress } from "@/components/enterprise/professional/register-parts";
import { TaskBoard } from "@/components/enterprise/professional/task-board";
import { TaskForm } from "@/components/enterprise/professional/work-forms";
import { departmentColumn, departmentLabel, dueColumn, dueFact, dueWords, FormerRecords, priorityItems, priorityName, priorityWords, readerToday, useWorkSender, workError, workHistory, WorkStanding, workStatus, workText, type Choice, type FormerRecord, type TaskRecord, type TaskRow, type WorkKey } from "@/components/enterprise/professional/work-parts";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { ViewSwitch } from "@/components/workspace/view-switch";
import { TASK_REASONED, type TaskAction } from "@/lib/enterprise/core-v2/work-rules";

type Tab = "MINE" | "TEAM" | "PROJECTS";
type Extra = { lists?: Partial<Record<Tab, number>>; canSeeAll?: boolean; statusTotals?: Record<string, number> };
type ProjectWork = { id: string; kind: "MILESTONE" | "DELIVERABLE" | "ISSUE"; title: string; reference: string; status: string; project: string; dueDay: string | null; late: boolean; today: boolean; url: string };
const STATUSES = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELLED"];
const ICONS: Record<TaskAction, BusinessContextAction["icon"]> = { START: Play, COMPLETE: CheckCircle2, RESUME: Play, BLOCK: PauseCircle, REOPEN: RotateCcw, CANCEL: XCircle, ARCHIVE: Archive };
/** What someone does next comes first. */
const ORDER: TaskAction[] = ["START", "COMPLETE", "RESUME", "REOPEN", "BLOCK", "CANCEL", "ARCHIVE"];
const ID = /^[A-Za-z0-9_-]{1,191}$/;

/** The tasks of a person, then the ones of the others, then what the projects expect from them. */
export function EnterpriseTasksWorkspace({ organizationId, organizationName, title, members, departments, canCreate, legacyRecords = [], footer }: { organizationId: string; organizationName: string; title: string; members: Choice[]; departments: Choice[]; canCreate: boolean; legacyRecords?: FormerRecord[]; footer?: ReactNode }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const endpoint = `/api/enterprise/${organizationId}/tasks`;
  const [address, changeAddress] = useAddress();
  const tab: Tab = address.get("tab") === "TEAM" ? "TEAM" : address.get("tab") === "PROJECTS" ? "PROJECTS" : "MINE";
  const [refreshKey, setRefreshKey] = useState(0);
  const [read, setRead] = useState<Extra>({});
  const [priority, setPriority] = useState("");
  const [assignee, setAssignee] = useState("");
  const [department, setDepartment] = useState("");
  const [opened, setOpened] = useState<{ id: string; name: string } | null>(null);
  const [task, setTask] = useState<TaskRecord | null>(null);
  const [recordError, setRecordError] = useState("");
  const [form, setForm] = useState<{ editing?: TaskRow } | null>(null);
  const [act, setAct] = useState<ProjectAct | null>(null);
  const [message, setMessage] = useState("");
  const [today] = useState(() => readerToday());
  const request = useRef(0);
  const wide = useWide();
  const board = wide && address.get("view") === "board";
  useToastMessage(message, "error");

  const open = useCallback(async (id: string, name = "", keep = false) => {
    const mine = ++request.current;
    setOpened({ id, name });
    if (!keep) setTask(null);
    setRecordError("");
    try {
      const body = await professionalRequest<{ task: TaskRecord }>(`${endpoint}/${encodeURIComponent(id)}`);
      if (mine === request.current) setTask(body.task);
      return true;
    } catch { if (mine === request.current) setRecordError(workText(locale)("unavailable")); return false; }
  }, [endpoint, locale]);
  const changed = useCallback(() => { setRefreshKey((value) => value + 1); setOpened((current) => { if (current) void open(current.id, current.name, true); return current; }); }, [open]);
  const { saving, error: stepError, setError, save } = useHrSaver(changed);
  const send = useWorkSender({ endpoint, locale, revisionOf: (body) => (body.task as TaskRecord | undefined)?.revision, onStale: changed });

  // A notification or another module names one task in the address.
  const linked = address.get("task") || (address.get("entityType") === "EnterpriseTask" ? address.get("recordId") : "") || "";
  useEffect(() => {
    if (!ID.test(linked)) return;
    void open(linked).then((found) => { if (!found) { setOpened(null); setMessage(""); setMessage(workText(locale)("unavailable")); } });
  }, [linked, locale, open]);
  const close = () => { request.current++; setOpened(null); setTask(null); setError(""); if (linked) changeAddress((params) => ["task", "recordId", "entityType"].forEach((name) => params.delete(name))); };
  // A step taken from the foot of a record closes it first. It is put back under the dialog that follows.
  const over = (then: () => void) => () => { const current = opened; const record = task; then(); setOpened(current); setTask(record); };
  const start = (next: ProjectAct) => over(() => setAct(next))();

  function step(entry: TaskRow, action: TaskAction) {
    const label = t(`t.act.${action}`);
    if (!TASK_REASONED.includes(action)) { void save(() => send(entry, "/actions", { action }), t(`t.done.${action}` as WorkKey), () => {}); return; }
    const destructive = action === "CANCEL" || action === "ARCHIVE";
    start({
      about: entry.title, title: label, consequence: t(`t.told.${action}` as WorkKey), confirmLabel: label, destructive, reason: "required", done: t("t.done.other"),
      fields: action === "BLOCK" ? <Field label={t("t.blockerPerson")} help={t("t.assigneeHelp")}><NativeSelect name="responsibleUserId" items={[{ id: "", label: t("nobody") }, ...members]} /></Field> : undefined,
      write: async (data) => {
        const reason = String(data.get("reason") || "").trim();
        // A blocker names who can lift it: this person is told as well.
        if (action === "BLOCK") { try { await professionalMutation(`${endpoint}/${entry.id}/coordination`, { action: "ADD_BLOCKER", reason, responsibleUserId: String(data.get("responsibleUserId") || "") || null }); } catch (issue) { throw workError(locale, issue); } }
        else await send(entry, "/actions", { action, comment: reason });
        if (action === "ARCHIVE") close();
      },
    });
  }
  const actionsOf = (entry: TaskRow): BusinessContextAction[] => {
    const steps = ORDER.filter((action) => entry.actions.includes(action)).map((action) => ({ id: action, label: t(`t.act.${action}`), icon: ICONS[action], destructive: action === "CANCEL" || action === "ARCHIVE", disabled: saving, onSelect: over(() => step(entry, action)) }));
    const edit = entry.canEdit ? [{ id: "edit", label: t("edit"), icon: Pencil, onSelect: over(() => setForm({ editing: entry })) }] : [];
    const at = steps.findIndex((action) => action.destructive);
    return at < 0 ? [...steps, ...edit] : [...steps.slice(0, at), ...edit, ...steps.slice(at)];
  };
  const menuOf = (entry: TaskRow) => { const actions = actionsOf(entry); return actions.length ? <ContextActions label={t("actionsFor", { name: entry.title })} actions={actions} /> : undefined; };
  const recordActions = task ? actionsOf(task) : [];
  const next = ["RESUME", "START", "COMPLETE", "REOPEN"].find((id) => recordActions.some((action) => action.id === id));

  const columns = useMemo<FinanceExportColumn[]>(() => [
    { key: "title", labelFr: "Tâche", labelEn: "Task", get: (row) => String(row.title || "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => workStatus(locale, String(row.status || "")) },
    { key: "assignee", labelFr: "Confiée à", labelEn: "Given to", get: (row) => String(row.assigneeName || "") },
    { key: "creator", labelFr: "Créée par", labelEn: "Created by", get: (row) => String(row.creatorName || "") },
    dueColumn,
    { key: "priority", labelFr: "Priorité", labelEn: "Priority", get: (row) => priorityName(locale, String(row.priority || "")) },
    departmentColumn(locale),
    { key: "done", labelFr: "Terminée le", labelEn: "Done on", get: (row) => String(row.completedAt || "").slice(0, 10) },
    { key: "description", labelFr: "Description", labelEn: "Description", get: (row) => String(row.description || "") },
  ], [locale]);
  const nameIn = (choices: Choice[], id: string) => choices.find((choice) => choice.id === id)?.label || "";
  const others = tab === "TEAM";
  const params = { list: tab, counts: "1", priority, department, assignee: others ? assignee : "" };
  const applied = [
    ...(priority ? [{ key: "priority", label: nameIn(priorityItems(locale), priority), onRemove: () => setPriority("") }] : []),
    ...(others && assignee ? [{ key: "assignee", label: nameIn(members, assignee), onRemove: () => setAssignee("") }] : []),
    ...(department ? [{ key: "department", label: nameIn(departments, department), onRemove: () => setDepartment("") }] : []),
  ];
  const onRead = useCallback((extra: Partial<Extra>) => { if (extra.lists) setRead({ lists: extra.lists, canSeeAll: extra.canSeeAll }); }, []);
  const tabs = [
    { id: "MINE" as const, label: t("t.mine"), count: read.lists?.MINE }, { id: "TEAM" as const, label: t(read.canSeeAll === false ? "t.given" : "t.team"), count: read.lists?.TEAM },
    ...(read.lists?.PROJECTS !== undefined || tab === "PROJECTS" ? [{ id: "PROJECTS" as const, label: t("t.projects"), count: read.lists?.PROJECTS }] : []),
  ];
  const layout = (id: "list" | "board") => () => changeAddress((search) => { if (id === "board") search.set("view", id); else search.delete("view"); });

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} primaryAction={canCreate ? <Button className="min-w-11" aria-label={t("t.new")} onClick={() => setForm({})}><Plus aria-hidden="true" /><HeaderActionLabel label={t("t.new")} /></Button> : undefined} />
    <div className="flex min-w-0 items-center justify-between gap-4"><div className="min-w-0 flex-1"><ProfessionalTabs value={tab} onChange={(id) => changeAddress((search) => { if (id === "MINE") search.delete("tab"); else search.set("tab", id); })} items={tabs} label={t("views")} /></div>
      {wide && tab !== "PROJECTS" ? <ViewSwitch className="shrink-0" label={t("display")} items={[{ label: t("list"), active: !board, onSelect: layout("list") }, { label: t("board"), active: board, onSelect: layout("board") }]} /> : null}</div>
    {tab === "PROJECTS" ? <ProjectTasks endpoint={endpoint} locale={locale} refreshKey={refreshKey} onRead={onRead} /> : <HrRegister<TaskRow, Extra> key={tab} kind={{ id: "tasks", columns }} endpoint={endpoint} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
      title={t("t.register")} searchLabel={t("t.search")} onRead={onRead} scopes={[{ id: "LATE", label: t("late") }, { id: "TODAY", label: t("today") }]} statuses={STATUSES.map((id) => ({ id, label: workStatus(locale, id, true) }))} quick={["LATE", "TODAY", "BLOCKED"]}
      narrowed={{ params, applied, fields: <>
        {others ? <Field label={t("t.assignee")} help=""><NativeSelect value={assignee} onChange={setAssignee} items={[{ id: "", label: t("everyone") }, ...members]} /></Field> : null}
        <Field label={t("priority")} help=""><NativeSelect value={priority} onChange={setPriority} items={[{ id: "", label: t("allPriorities") }, ...priorityItems(locale)]} /></Field>
        <Field label={t("department")} help=""><NativeSelect value={department} onChange={setDepartment} items={[{ id: "", label: t("allDepartments") }, ...departments]} /></Field>
      </> }}
      instead={board ? (filters) => <TaskBoard endpoint={endpoint} filters={filters} refreshKey={refreshKey} today={today} menu={menuOf} onOpen={(entry) => void open(entry.id, entry.title)} onMove={step} onRefused={() => { setMessage(""); setMessage(t("t.cannotMove")); }} /> : undefined}
      empty={{ title: t("t.none"), description: t("t.noneHelp") }}
      item={(entry) => <BusinessListItem key={entry.id} title={entry.title} status={<WorkStanding work={entry} locale={locale} today={today} />}
        meta={[others ? entry.assigneeName || t("nobody") : "", entry.today ? "" : dueWords(locale, entry) || t("noDue"), others ? "" : departmentLabel(locale, entry.department)].filter(Boolean).join(" · ") || undefined}
        description={[entry.blockedBy, priorityWords(locale, entry.priority), entry.checklist ? t("t.points", entry.checklist) : ""].filter(Boolean).join(" · ") || undefined}
        onOpen={() => void open(entry.id, entry.title)} openLabel={t("open", { name: entry.title })} actions={menuOf(entry)} />} />}
    <FormerRecords records={legacyRecords} locale={locale} />
    {footer}

    <FinanceRecordDialog open={Boolean(opened) && !form && !act} wide locale={locale} title={task?.title || opened?.name || t("t.kind.TASK")} description={task ? [t(`t.kind.${task.taskType}` as WorkKey), departmentLabel(locale, task.department)].filter(Boolean).join(" · ") : undefined}
      actions={recordActions} next={next} busy={saving} error={recordError || stepError} onClose={close}>
      {!task ? recordError ? null : <ProfessionalLoading /> : <>
        <WorkStanding work={task} locale={locale} today={today} inRecord />
        <RecordFacts facts={[
          { label: t("t.assignee"), value: task.assigneeName || t("nobody") }, { label: t("due"), value: dueFact(locale, task) },
          { label: t("priority"), value: nameIn(priorityItems(locale), task.priority) || task.priority }, ...(task.creatorName ? [{ label: t("t.creator"), value: task.creatorName }] : []),
          ...(task.completedAt ? [{ label: t("t.finished"), value: professionalErpDate(task.completedAt, locale) }] : []),
          ...(task.source ? [{ label: t("t.source"), value: task.source.url ? <Link href={task.source.url} className="font-semibold text-dtsc-blue underline-offset-4 hover:underline">{task.source.title || t(`t.source.${task.source.kind}`)}</Link> : t(`t.source.${task.source.kind}`) }] : []),
        ]} />
        {task.description ? <RecordWords title={t("description")}>{task.description}</RecordWords> : null}
        <TaskCoordinationPanel key={task.id} endpoint={endpoint} task={task} locale={locale} onChanged={changed} onOpenTask={(id, name) => void open(id, name)} start={start} />
        <RecordHistory key={`${task.id}:${task.revision}`} endpoint={`${endpoint}/${task.id}?part=history`} {...workHistory(locale)} />
      </>}
    </FinanceRecordDialog>
    <ProjectActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={changed} />
    {form ? <TaskForm value={form.editing} editing={Boolean(form.editing)} members={members} departments={departments} onClose={() => setForm(null)} onChanged={changed}
      send={async (body) => { if (form.editing) return send(form.editing, "", body, { method: "PATCH", strict: true }); try { return await professionalMutation(endpoint, body); } catch (issue) { throw workError(locale, issue); } }} /> : null}
  </ModuleWorkspace>;
}

/** The board needs its four columns side by side: a narrower screen keeps the list. */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => { const query = window.matchMedia("(min-width: 1024px)"); const say = () => setWide(query.matches); say(); query.addEventListener("change", say); return () => query.removeEventListener("change", say); }, []);
  return wide;
}

const PROJECTS = new URLSearchParams({ list: "PROJECTS" });
/** What a person has in charge in the projects. It is handled there: a line leads to it. */
function ProjectTasks({ endpoint, locale, refreshKey, onRead }: { endpoint: string; locale: ProfessionalErpLocale; refreshKey: number; onRead: (extra: Partial<Extra>) => void }) {
  const t = workText(locale);
  const collection = useProfessionalCollection<ProjectWork, Partial<Extra>>({ endpoint, params: PROJECTS, refreshKey });
  const { extra } = collection;
  useEffect(() => { onRead(extra); }, [extra, onRead]);
  return <section aria-label={t("t.projects")} className="grid min-w-0 gap-3">
    <p className="text-meta text-dtsc-muted">{t("t.projectsHelp")}</p>
    {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading /> : !collection.items.length ? <EmptyState compact title={t("t.noneProjects")} description={t("t.noneProjectsHelp")} />
      : <BusinessList ariaLabel={t("t.projects")}>{collection.items.map((item) => <BusinessListItem key={`${item.kind}:${item.id}`} title={item.title} href={item.url} openLabel={t("open", { name: item.title })}
        status={item.late ? <StatusBadge tone="danger">{t("late")}</StatusBadge> : item.today ? <StatusBadge tone="warning">{t("today")}</StatusBadge> : <StatusBadge>{professionalErpEnumLabel(locale, "projectStatus", item.status)}</StatusBadge>}
        meta={[t(`t.project.${item.kind}`), item.project].join(" · ")} description={[item.dueDay ? t("dueOn", { date: professionalErpDate(item.dueDay, locale) }) : t("noDue"), item.reference].join(" · ")} />)}</BusinessList>}
  </section>;
}
