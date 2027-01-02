"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive, CheckCircle2, ClipboardCheck, ListPlus, MessageCircleQuestion, Pencil, Plus, Reply, RotateCcw, Send, UserCheck, XCircle } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { RequestCoordinationPanel } from "@/components/enterprise/core-v2/request-coordination-panel";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { FinanceRecordDialog, HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { professionalErpDate, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalLoading, ProfessionalTabs, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { ProjectActDialog, type ProjectAct } from "@/components/enterprise/professional/project-acts";
import { RecordHistory } from "@/components/enterprise/professional/record-sections";
import { RecordFacts, useAddress } from "@/components/enterprise/professional/register-parts";
import { RequestForm, TaskForm } from "@/components/enterprise/professional/work-forms";
import { departmentColumn, departmentLabel, dueColumn, dueFact, dueWords, FormerRecords, priorityItems, priorityName, priorityWords, readerToday, useWorkSender, workError, workHistory, WorkStanding, workStatus, workText, type Choice, type FormerRecord, type RequestRecord, type RequestRow } from "@/components/enterprise/professional/work-parts";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { isCoordinationAction, type RequestAction } from "@/lib/enterprise/core-v2/work-rules";
import { requestTypeChoices, requestTypeLabel } from "@/lib/standard-work-coordination/request-i18n";

type Tab = "TODO" | "MINE" | "ALL";
type Extra = { lists?: Partial<Record<Tab, number>>; statusTotals?: Record<string, number>; currentUserId?: string };
const STATUSES = ["DRAFT", "SUBMITTED", "IN_REVIEW", "APPROVED", "FULFILLED", "REJECTED", "CANCELLED"];
type Offered = Exclude<RequestAction, "FULFILL" | "CLOSE">;
const ICONS: Record<Offered, BusinessContextAction["icon"]> = { SUBMIT: Send, TAKE: UserCheck, REQUEST_INFORMATION: MessageCircleQuestion, RESPOND: Reply, RESOLVE: CheckCircle2, REOPEN: RotateCcw, CANCEL: XCircle, ARCHIVE: Archive };
/** What someone does next comes first. */
const ORDER: Offered[] = ["SUBMIT", "TAKE", "RESPOND", "RESOLVE", "REQUEST_INFORMATION", "REOPEN", "CANCEL", "ARCHIVE"];
const ID = /^[A-Za-z0-9_-]{1,191}$/;

/** What this person has to handle, then what they asked for, then everything they may read. */
export function EnterpriseRequestsWorkspace({ organizationId, organizationName, title, members, departments, canCreate, legacyRecords = [], footer }: { organizationId: string; organizationName: string; title: string; members: Choice[]; departments: Choice[]; canCreate: boolean; legacyRecords?: FormerRecord[]; footer?: ReactNode }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const endpoint = `/api/enterprise/${organizationId}/requests`;
  const [address, changeAddress] = useAddress();
  const tab: Tab = address.get("tab") === "MINE" ? "MINE" : address.get("tab") === "ALL" ? "ALL" : "TODO";
  const [refreshKey, setRefreshKey] = useState(0);
  const [read, setRead] = useState<Pick<Extra, "lists" | "currentUserId">>({});
  const [type, setType] = useState("");
  const [priority, setPriority] = useState("");
  const [department, setDepartment] = useState("");
  const [opened, setOpened] = useState<{ id: string; name: string } | null>(null);
  const [request, setRequest] = useState<RequestRecord | null>(null);
  const [recordError, setRecordError] = useState("");
  const [form, setForm] = useState<{ kind: "request"; editing?: RequestRow } | { kind: "task"; from: RequestRecord } | null>(null);
  const [act, setAct] = useState<ProjectAct | null>(null);
  const [message, setMessage] = useState("");
  const [today] = useState(() => readerToday());
  const turn = useRef(0);
  useToastMessage(message, "error");

  const open = useCallback(async (id: string, name = "", keep = false) => {
    const mine = ++turn.current;
    setOpened({ id, name });
    if (!keep) setRequest(null);
    setRecordError("");
    try {
      const body = await professionalRequest<{ request: RequestRecord }>(`${endpoint}/${encodeURIComponent(id)}`);
      if (mine === turn.current) setRequest(body.request);
      return true;
    } catch { if (mine === turn.current) setRecordError(workText(locale)("unavailable")); return false; }
  }, [endpoint, locale]);
  const changed = useCallback(() => { setRefreshKey((value) => value + 1); setOpened((current) => { if (current) void open(current.id, current.name, true); return current; }); }, [open]);
  const { saving, error: stepError, setError, save } = useHrSaver(changed);
  const send = useWorkSender({ endpoint, locale, revisionOf: (body) => (body.request as RequestRecord | undefined)?.revision, onStale: changed });

  // A notification or another module names one request in the address.
  const linked = address.get("request") || (address.get("entityType") === "EnterpriseRequest" ? address.get("recordId") : "") || "";
  useEffect(() => {
    if (!ID.test(linked)) return;
    void open(linked).then((found) => { if (!found) { setOpened(null); setMessage(""); setMessage(workText(locale)("unavailable")); } });
  }, [linked, locale, open]);
  const close = () => { turn.current++; setOpened(null); setRequest(null); setError(""); if (linked) changeAddress((params) => ["request", "recordId", "entityType"].forEach((name) => params.delete(name))); };
  // A step taken from the foot of a record closes it first. It is put back under the dialog that follows.
  const over = (then: () => void) => () => { const current = opened; const record = request; then(); setOpened(current); setRequest(record); };
  const start = (next: ProjectAct) => over(() => setAct(next))();

  function step(entry: RequestRow, action: Offered) {
    const label = t(`r.act.${action}`);
    if (action === "TAKE" || action === "SUBMIT") { void save(() => send(entry, "/actions", { action }), t(`r.done.${action}`), () => {}); return; }
    const destructive = action === "CANCEL" || action === "ARCHIVE";
    start({
      about: entry.title, title: label, consequence: t(`r.told.${action}`), confirmLabel: label, destructive, reason: "required", done: t("r.done.other"),
      write: async (data) => {
        await send(entry, isCoordinationAction(action) ? "/coordination" : "/actions", { action, comment: String(data.get("reason") || "").trim() });
        if (action === "ARCHIVE") close();
      },
    });
  }
  const askApproval = (entry: RequestRecord) => start({
    about: entry.title, title: t("r.act.APPROVAL"), consequence: t("r.told.APPROVAL"), confirmLabel: t("r.act.APPROVAL"), done: t("r.done.other"), approver: "INTERNAL_REQUESTS", approverLabel: t("r.approver"),
    write: async (data) => { try { await professionalMutation(`/api/enterprise/${organizationId}/approvals`, { targetEntityType: "EnterpriseRequest", targetEntityId: entry.id, approverUserId: String(data.get("approverUserId") || "") }); } catch (issue) { throw workError(locale, issue); } },
  });
  const actionsOf = (entry: RequestRow): BusinessContextAction[] => {
    const record = entry.id === request?.id ? request : null;
    const steps = ORDER.filter((action) => entry.actions.includes(action)).map((action) => ({ id: action as string, label: t(`r.act.${action}`), icon: ICONS[action], destructive: action === "CANCEL" || action === "ARCHIVE", disabled: saving, onSelect: over(() => step(entry, action)) }));
    const more = [
      ...(record?.canCreateTask ? [{ id: "task", label: t("r.act.TASK"), icon: ListPlus, onSelect: over(() => setForm({ kind: "task", from: record })) }] : []),
      ...(record?.canAskApproval ? [{ id: "approval", label: t("r.act.APPROVAL"), icon: ClipboardCheck, onSelect: () => askApproval(record) }] : []),
      ...(entry.canEdit ? [{ id: "edit", label: t("edit"), icon: Pencil, onSelect: over(() => setForm({ kind: "request", editing: entry })) }] : []),
    ];
    const at = steps.findIndex((action) => action.destructive);
    return at < 0 ? [...steps, ...more] : [...steps.slice(0, at), ...more, ...steps.slice(at)];
  };
  const recordActions = request ? actionsOf(request) : [];
  // Whoever asked the question does not answer it: the requester does.
  const next = ["SUBMIT", "TAKE", ...(request?.requestedByUserId === read.currentUserId ? ["RESPOND"] : []), "RESOLVE", "REOPEN"].find((id) => recordActions.some((action) => action.id === id));

  const columns = useMemo<FinanceExportColumn[]>(() => [
    { key: "title", labelFr: "Demande", labelEn: "Request", get: (row) => String(row.title || "") },
    { key: "type", labelFr: "Type", labelEn: "Kind", get: (row) => requestTypeLabel(locale, String(row.requestType || "")) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => workStatus(locale, String(row.status || "")) },
    { key: "requester", labelFr: "Demandée par", labelEn: "Requested by", get: (row) => String(row.requesterName || "") },
    { key: "assignee", labelFr: "Destinataire", labelEn: "Recipient", get: (row) => String(row.assigneeName || "") },
    { key: "created", labelFr: "Créée le", labelEn: "Created on", get: (row) => String(row.createdAt || "").slice(0, 10) },
    dueColumn,
    { key: "priority", labelFr: "Priorité", labelEn: "Priority", get: (row) => priorityName(locale, String(row.priority || "")) },
    departmentColumn(locale),
    { key: "description", labelFr: "Description", labelEn: "Description", get: (row) => String(row.description || "") },
  ], [locale]);
  const nameIn = (choices: Choice[], id: string) => choices.find((choice) => choice.id === id)?.label || "";
  const applied = [
    ...(type ? [{ key: "type", label: requestTypeLabel(locale, type), onRemove: () => setType("") }] : []),
    ...(priority ? [{ key: "priority", label: nameIn(priorityItems(locale), priority), onRemove: () => setPriority("") }] : []),
    ...(department ? [{ key: "department", label: nameIn(departments, department), onRemove: () => setDepartment("") }] : []),
  ];
  const onRead = useCallback((extra: Partial<Extra>) => { if (extra.lists) setRead({ lists: extra.lists, currentUserId: extra.currentUserId }); }, []);
  const tabs = [
    { id: "TODO" as const, label: t("r.todo"), count: read.lists?.TODO }, { id: "MINE" as const, label: t("r.mine"), count: read.lists?.MINE },
    ...(read.lists?.ALL !== undefined || tab === "ALL" ? [{ id: "ALL" as const, label: t("r.all"), count: read.lists?.ALL }] : []),
  ];
  /** The person asked to clarify sees that it is their turn; the others see who is awaited. */
  const awaited = (entry: RequestRow) => entry.asked ? <StatusBadge tone="warning">{t(entry.requestedByUserId === read.currentUserId ? "r.answerWanted" : "r.askedRequester")}</StatusBadge> : undefined;

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} primaryAction={canCreate ? <Button className="min-w-11" aria-label={t("r.new")} onClick={() => setForm({ kind: "request" })}><Plus aria-hidden="true" /><HeaderActionLabel label={t("r.new")} /></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={(id) => changeAddress((search) => { if (id === "TODO") search.delete("tab"); else search.set("tab", id); })} items={tabs} label={t("views")} />
    <HrRegister<RequestRow, Extra> key={tab} kind={{ id: "requests", columns }} endpoint={endpoint} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
      title={t("r.register")} searchLabel={t("r.search")} onRead={onRead} scopes={[{ id: "LATE", label: t("late") }, { id: "NOBODY", label: t("r.nobody") }]} statuses={STATUSES.map((id) => ({ id, label: workStatus(locale, id, true) }))}
      quick={tab === "MINE" ? ["LATE", "DRAFT", "IN_REVIEW"] : ["LATE", "NOBODY", "IN_REVIEW"]}
      narrowed={{ params: { list: tab, type, priority, department }, applied, fields: <>
        <Field label={t("r.kind")} help=""><NativeSelect value={type} onChange={setType} items={[{ id: "", label: t("r.allKinds") }, ...requestTypeChoices(locale)]} /></Field>
        <Field label={t("priority")} help=""><NativeSelect value={priority} onChange={setPriority} items={[{ id: "", label: t("allPriorities") }, ...priorityItems(locale)]} /></Field>
        <Field label={t("department")} help=""><NativeSelect value={department} onChange={setDepartment} items={[{ id: "", label: t("allDepartments") }, ...departments]} /></Field>
      </> }}
      empty={{ title: t(`r.none.${tab}`), description: t("r.noneHelp") }}
      item={(entry) => { const actions = actionsOf(entry); return <BusinessListItem key={entry.id} title={entry.title} status={<WorkStanding work={entry} locale={locale} today={today} extra={awaited(entry)} />}
        meta={[tab === "MINE" ? entry.assigneeName || t("r.nobody") : entry.requesterName, professionalErpDate(entry.createdAt, locale)].filter(Boolean).join(" · ")}
        description={[requestTypeLabel(locale, entry.requestType), priorityWords(locale, entry.priority), dueWords(locale, entry), tab === "ALL" ? entry.assigneeName || t("r.nobody") : ""].filter(Boolean).join(" · ")}
        onOpen={() => void open(entry.id, entry.title)} openLabel={t("open", { name: entry.title })} actions={actions.length ? <ContextActions label={t("actionsFor", { name: entry.title })} actions={actions} /> : undefined} />; }} />
    <FormerRecords records={legacyRecords} locale={locale} />
    {footer}

    <FinanceRecordDialog open={Boolean(opened) && !form && !act} wide locale={locale} title={request?.title || opened?.name || t("r.register")} description={request ? requestTypeLabel(locale, request.requestType) : undefined}
      actions={recordActions} next={next} busy={saving} error={recordError || stepError} onClose={close}>
      {!request ? recordError ? null : <ProfessionalLoading /> : <>
        <WorkStanding work={request} locale={locale} today={today} inRecord extra={request.awaitsDecision ? <StatusBadge tone="warning">{t("r.awaitsDecision")}</StatusBadge> : awaited(request)} />
        {request.description ? <p className="whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{request.description}</p> : null}
        <RecordFacts facts={[
          { label: t("r.requester"), value: request.requesterName || "" }, { label: t("r.assignee"), value: request.assigneeName || t("r.nobody") },
          { label: t("r.sentOn"), value: professionalErpDate(request.createdAt, locale) }, { label: t("due"), value: dueFact(locale, request) },
          { label: t("priority"), value: nameIn(priorityItems(locale), request.priority) || request.priority }, ...(request.department ? [{ label: t("department"), value: departmentLabel(locale, request.department) }] : []),
        ].filter((fact) => fact.value)} />
        <RequestCoordinationPanel request={request} locale={locale} />
        <RecordHistory key={`${request.id}:${request.revision}`} endpoint={`${endpoint}/${request.id}?part=history`} {...workHistory(locale)} />
      </>}
    </FinanceRecordDialog>
    <ProjectActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={changed} />
    {form?.kind === "request" ? <RequestForm value={form.editing} members={members} departments={departments} onClose={() => setForm(null)} onChanged={changed}
      send={async (body) => { if (form.editing) return send(form.editing, "", body, { method: "PATCH", strict: true }); try { return await professionalMutation(endpoint, body); } catch (issue) { throw workError(locale, issue); } }} /> : null}
    {form?.kind === "task" ? <TaskForm value={{ title: form.from.title, description: form.from.description, priority: form.from.priority, departmentId: form.from.departmentId, dueDay: form.from.dueDay }} members={members} departments={departments} onClose={() => setForm(null)} onChanged={changed}
      send={async (body) => { try { return await professionalMutation(`${endpoint}/${form.from.id}/task`, body); } catch (issue) { throw workError(locale, issue); } }} /> : null}
  </ModuleWorkspace>;
}
