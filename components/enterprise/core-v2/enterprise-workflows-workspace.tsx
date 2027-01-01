"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive, CircleStop, ExternalLink, Pencil, Play, Plus, RotateCw, Send, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { FinanceRecordDialog, HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { professionalErpDateTime, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalLoading, ProfessionalTabs, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { ProjectActDialog, type ProjectAct } from "@/components/enterprise/professional/project-acts";
import { useAddress } from "@/components/enterprise/professional/register-parts";
import { FormerRecords, workError, workText, type FormerRecord } from "@/components/enterprise/professional/work-parts";
import { WorkflowEditor } from "@/components/enterprise/professional/workflow-editor";
import { NewWorkflowForm, PublishWorkflowDialog, StartWorkflowForm, type Start } from "@/components/enterprise/professional/workflow-forms";
import { DefinitionBody, RunBody } from "@/components/enterprise/professional/workflow-record";
import { causeWords, DefinitionStanding, entityName, lengthWords, NO_PEOPLE, runStatusWords, RunStanding, runTitle, triggerWords, type DefinitionRecord, type DefinitionRow, type People, type RunRecord, type RunRow, type Template } from "@/components/enterprise/professional/workflow-words";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { isStopped, type DefinitionAction, type RunAction } from "@/lib/enterprise/workflows/run-rules";

type Tab = "STOPPED" | "ALL" | "RUNS";
type Timing = { completedSamples: number; completedLatency: { p50: number | null }; waitingSamples: number; oldestWaitingAgeMs: number | null };
type DefinitionExtra = { stopped?: number; templates?: Template[]; starts?: Start[]; statusTotals?: Record<string, number> };
type RunExtra = { stopped?: number; observability?: Timing; statusTotals?: Record<string, number> };
type Asked = { kind: "new" } | { kind: "start"; definition: Pick<DefinitionRow, "id" | "name"> } | { kind: "publish"; record: DefinitionRecord };
const DEFINITION_ICONS: Record<DefinitionAction, BusinessContextAction["icon"]> = { START: Play, PUBLISH: Send, EDIT: Pencil, RETIRE: CircleStop, ARCHIVE: Archive };
const RUN_ICONS: Record<RunAction, BusinessContextAction["icon"]> = { RETRY: RotateCw, RESTART: Play, CANCEL: XCircle };
const RUN_STATUSES = ["RUNNING", "WAITING_APPROVAL", "WAITING_TIME", "BLOCKED", "COMPLETED", "REJECTED", "CANCELLED"];
const ID = /^[A-Za-z0-9_-]{1,191}$/;

/** What the company lets run by itself: what needs someone first, then the workflows, then everything they did. */
export function EnterpriseWorkflowsWorkspace({ organizationId, organizationName, title, former = [], footer }: { organizationId: string; organizationName: string; title: string; /** Kept by an older version of the module: read here, and never run. */ former?: FormerRecord[]; footer?: ReactNode }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const router = useRouter();
  const endpoint = `/api/enterprise/${organizationId}/workflows`, runsEndpoint = `/api/enterprise/${organizationId}/workflow-runs`;
  const [address, changeAddress] = useAddress();
  const asksTab = address.get("tab");
  const tab: Tab = asksTab === "STOPPED" ? "STOPPED" : asksTab === "RUNS" ? "RUNS" : "ALL";
  const editing = address.get("edit") || "";
  const [refreshKey, setRefreshKey] = useState(0);
  const [stopped, setStopped] = useState(0);
  const [extra, setExtra] = useState<DefinitionExtra>({});
  const [total, setTotal] = useState<number>();
  const [canCreate, setCanCreate] = useState(false);
  const [names, setNames] = useState<Array<{ id: string; name: string }>>([]);
  const [workflow, setWorkflow] = useState("");
  const [entity, setEntity] = useState("");
  const [openedRun, setOpenedRun] = useState<{ id: string; name: string } | null>(null);
  const [run, setRun] = useState<RunRecord | null>(null);
  const [openedId, setOpenedId] = useState<{ id: string; name: string } | null>(null);
  const [record, setRecord] = useState<DefinitionRecord | null>(null);
  const [people, setPeople] = useState<People>(NO_PEOPLE);
  const [recordError, setRecordError] = useState("");
  const [asked, setAsked] = useState<Asked | null>(null);
  const [act, setAct] = useState<ProjectAct | null>(null);
  const [message, setMessage] = useState("");
  const request = useRef(0);
  useToastMessage(message, "error");
  const warn = useCallback((text: string) => { setMessage(""); setMessage(text); }, []);

  const openRun = useCallback(async (id: string, name = "", keep = false) => {
    const mine = ++request.current;
    setOpenedRun({ id, name });
    if (!keep) setRun(null);
    setRecordError("");
    try { const body = await professionalRequest<{ run: RunRecord }>(`${runsEndpoint}/${encodeURIComponent(id)}`); if (mine === request.current) setRun(body.run); return body.run; }
    catch { if (mine === request.current) setRecordError(workText(locale)("unavailable")); return null; }
  }, [locale, runsEndpoint]);
  const openDefinition = useCallback(async (id: string, name = "", keep = false) => {
    const mine = ++request.current;
    setOpenedId({ id, name });
    if (!keep) setRecord(null);
    setRecordError("");
    try {
      const body = await professionalRequest<DefinitionRecord>(`${endpoint}/${encodeURIComponent(id)}`);
      if (mine === request.current) setRecord(body);
      return body;
    } catch { if (mine === request.current) setRecordError(workText(locale)("unavailable")); return null; }
  }, [endpoint, locale]);
  const readable = Boolean(record?.actions.includes("EDIT"));
  const shownId = record?.definition.id;
  // The names behind a person or a role are given to whoever can change the workflow.
  useEffect(() => { if (readable && shownId) void professionalRequest<People>(`${endpoint}/${shownId}/assignees`).then(setPeople).catch(() => setPeople(NO_PEOPLE)); else setPeople(NO_PEOPLE); }, [endpoint, readable, shownId]);

  const refresh = useCallback(() => setRefreshKey((value) => value + 1), []);
  const changed = useCallback(() => {
    refresh();
    setOpenedRun((current) => { if (current) void openRun(current.id, current.name, true); return current; });
    setOpenedId((current) => { if (current) void openDefinition(current.id, current.name, true); return current; });
  }, [openDefinition, openRun, refresh]);
  const { saving, error: stepError, setError, save } = useHrSaver(changed);

  // A notification or another module names one run, or one workflow, in the address.
  const linkedRun = address.get("run") || address.get("runId") || (address.get("entityType") === "EnterpriseWorkflowRun" ? address.get("recordId") : "") || "";
  const linked = address.get("workflow") || "";
  useEffect(() => { if (ID.test(linkedRun)) void openRun(linkedRun).then((found) => { if (!found) { setOpenedRun(null); warn(workText(locale)("unavailable")); } }); }, [linkedRun, locale, openRun, warn]);
  useEffect(() => { if (ID.test(linked)) void openDefinition(linked).then((found) => { if (!found) { setOpenedId(null); warn(workText(locale)("unavailable")); } }); }, [linked, locale, openDefinition, warn]);
  const close = () => {
    request.current++; setOpenedRun(null); setRun(null); setOpenedId(null); setRecord(null); setRecordError(""); setError("");
    if (linkedRun || linked) changeAddress((params) => ["run", "runId", "recordId", "entityType", "workflow"].forEach((name) => params.delete(name)));
  };
  // A step taken from the foot of a record closes it first. It is put back under the dialog that follows.
  const over = (then: () => void) => () => { const kept = { openedRun, run, openedId, record }; then(); setOpenedRun(kept.openedRun); setRun(kept.run); setOpenedId(kept.openedId); setRecord(kept.record); };
  const show = (next: Tab) => changeAddress((search) => { if (next === "ALL") search.delete("tab"); else search.set("tab", next); });
  const edit = (id: string) => { close(); changeAddress((params) => { params.delete("workflow"); params.set("edit", id); }); };

  const retry = (item: RunRow) => over(() => void save(async () => {
    try {
      const { run: now } = await professionalMutation(`${runsEndpoint}/${item.id}/retry`, { reason: t("wf.retryReason") }) as { run: { status: string } };
      // It started again, and stopped at once for the same reason: that is not a success.
      if (isStopped(now.status)) { changed(); throw new Error(t("wf.stillStopped")); }
    } catch (issue) { throw issue instanceof Error && issue.message === t("wf.stillStopped") ? issue : workError(locale, issue); }
  }, t("wf.retried"), () => {}));
  const restart = (item: RunRow) => over(() => void save(async () => {
    try { const { run: next } = await professionalMutation(`${runsEndpoint}/start`, { workflowDefinitionId: item.definition.id, sourceEntityType: item.sourceEntityType, sourceEntityId: item.sourceEntityId }) as { run: { id: string } }; setOpenedRun({ id: next.id, name: runTitle(locale, item) }); }
    catch (issue) { throw workError(locale, issue); }
  }, t("wf.restarted"), () => {}));
  const cancel = (item: RunRow) => over(() => setAct({
    about: `${runTitle(locale, item)} · ${item.definition.name}`, title: t("wf.act.CANCEL"), consequence: t("wf.cancelTold"), confirmLabel: t("wf.act.CANCEL"), destructive: true, reason: "required", done: t("wf.cancelled"),
    write: async (data) => {
      const send = (revision: number) => professionalMutation(`${runsEndpoint}/${item.id}/cancel`, { reason: String(data.get("reason") || "").trim(), revision });
      // A run moves by itself while it is read: what is asked bears on the run as it stands now.
      try { const { run: now } = await professionalRequest<{ run: RunRecord }>(`${runsEndpoint}/${item.id}`); await send(now.revision); } catch (issue) { throw workError(locale, issue); }
    },
  }));
  const RUN_STEPS: Record<RunAction, (item: RunRow) => () => void> = { RETRY: retry, RESTART: restart, CANCEL: cancel };
  const runActionsOf = (item: RunRow): BusinessContextAction[] => [
    ...item.actions.map((action) => ({ id: action, label: t(`wf.act.${action}`), icon: RUN_ICONS[action], destructive: action === "CANCEL", disabled: saving, onSelect: RUN_STEPS[action](item) })),
    ...(item.url ? [{ id: "record", label: t("wf.openRecord"), icon: ExternalLink, onSelect: () => router.push(item.url as string) }] : []),
  ];

  const stop = (id: string, name: string) => over(() => setAct({
    about: name, title: t("wf.act.RETIRE"), consequence: t("wf.retireTold"), confirmLabel: t("wf.act.RETIRE"), destructive: true, done: t("wf.retired"),
    write: async () => { try { const { definition } = await professionalRequest<DefinitionRecord>(`${endpoint}/${id}`); await professionalMutation(`${endpoint}/${id}/versions/${definition.currentVersionId}/retire`, {}); } catch (issue) { throw workError(locale, issue); } },
  }));
  const archive = (id: string, name: string) => over(() => setAct({
    about: name, title: t("wf.act.ARCHIVE"), consequence: t("wf.archiveTold"), confirmLabel: t("wf.act.ARCHIVE"), destructive: true, done: t("wf.archived"),
    write: async () => { try { await professionalMutation(`${endpoint}/${id}`, {}, "DELETE"); } catch (issue) { throw workError(locale, issue); } close(); },
  }));
  /** A published version is never changed: a copy of it is prepared, and the former one works until the copy is published. */
  const change = (id: string, hasDraft: boolean) => () => hasDraft ? edit(id) : void save(async () => { try { await professionalMutation(`${endpoint}/${id}/versions`, {}); } catch (issue) { throw workError(locale, issue); } }, t("wf.n.created"), () => edit(id));
  const publish = (id: string) => over(() => { void (record?.definition.id === id ? Promise.resolve(record) : professionalRequest<DefinitionRecord>(`${endpoint}/${id}`)).then((found) => setAsked({ kind: "publish", record: found })).catch((issue) => warn(workError(locale, issue).message)); });
  const definitionActionsOf = (item: { id: string; name: string; draft: boolean; actions: DefinitionAction[] }): BusinessContextAction[] => item.actions.map((action) => ({
    id: action, label: t(action === "EDIT" && item.draft ? "wf.act.EDITDRAFT" : `wf.act.${action}`), icon: DEFINITION_ICONS[action], destructive: action === "RETIRE" || action === "ARCHIVE", disabled: saving,
    onSelect: { START: over(() => setAsked({ kind: "start", definition: item })), PUBLISH: publish(item.id), EDIT: change(item.id, item.draft), RETIRE: stop(item.id, item.name), ARCHIVE: archive(item.id, item.name) }[action],
  }));

  const onDefinitions = useCallback((seen: Partial<DefinitionExtra>, rights: { canWrite: boolean }) => {
    if (seen.stopped === undefined) return;
    setStopped(seen.stopped); setExtra(seen); setCanCreate(rights.canWrite); setTotal(Object.values(seen.statusTotals || {}).reduce((sum, count) => sum + count, 0));
  }, []);
  const onRuns = useCallback((seen: Partial<RunExtra>) => { if (seen.stopped !== undefined) setStopped(seen.stopped); }, []);
  // The list of the workflows stays known while another view is shown.
  useEffect(() => {
    let active = true;
    void professionalRequest<DefinitionExtra & { items: DefinitionRow[]; canWrite: boolean; pagination: { total: number } }>(`${endpoint}?pageSize=100`).then((body) => { if (!active) return; setNames(body.items.map(({ id, name }) => ({ id, name }))); onDefinitions(body, body); }).catch(() => undefined);
    return () => { active = false; };
  }, [endpoint, onDefinitions, refreshKey]);

  const runColumns = useMemo<FinanceExportColumn[]>(() => { const say = workText(locale); return [
    { key: "record", labelFr: "Fiche", labelEn: "Record", get: (row) => runTitle(locale, row as unknown as RunRow) }, { key: "workflow", labelFr: "Workflow", labelEn: "Workflow", get: (row) => (row as unknown as RunRow).definition.name },
    { key: "status", labelFr: "État", labelEn: "Status", get: (row) => runStatusWords(locale, String(row.status)) }, { key: "step", labelFr: "Étape", labelEn: "Step", get: (row) => String(row.stepName || "") },
    { key: "cause", labelFr: "Cause", labelEn: "Cause", get: (row) => isStopped(String(row.status)) ? causeWords(locale, row as unknown as RunRow).title : "" }, { key: "by", labelFr: "Lancé par", labelEn: "Started by", get: (row) => String(row.startedByName || say("wf.alone")) },
    { key: "start", labelFr: "Lancé le", labelEn: "Started on", get: (row) => professionalErpDateTime(String(row.startedAt), locale) }, { key: "end", labelFr: "Terminé le", labelEn: "Ended on", get: (row) => row.completedAt ? professionalErpDateTime(String(row.completedAt), locale) : "" },
  ]; }, [locale]);
  const definitionColumns = useMemo<FinanceExportColumn[]>(() => [
    { key: "name", labelFr: "Workflow", labelEn: "Workflow", get: (row) => String(row.name || "") }, { key: "start", labelFr: "Départ", labelEn: "Start", get: (row) => triggerWords(locale, row as unknown as DefinitionRow, true) },
    { key: "status", labelFr: "État", labelEn: "Status", get: (row) => workText(locale)(row.status === "ACTIVE" ? "wf.st.ACTIVE" : row.status === "DRAFT" ? "wf.st.DRAFT" : "wf.st.RETIRED") },
    { key: "runs", labelFr: "Passages en 30 jours", labelEn: "Runs in 30 days", get: (row) => Number(row.runs || 0) }, { key: "toFix", labelFr: "À corriger", labelEn: "To fix", get: (row) => Number(row.toFix || 0) },
  ], [locale]);
  const used = (item: DefinitionRow) => [
    item.status === "DRAFT" ? t("wf.notYet") : item.runs === 0 ? t("wf.timesNone") : item.runs === 1 ? t("wf.timesOne") : t("wf.times", { count: item.runs }),
    item.toFix ? t("wf.nToFix", { count: item.toFix }) : "", item.draft && item.status !== "DRAFT" ? t("wf.changing", { count: item.draft }) : "",
  ].filter(Boolean).join(" · ");
  const standsAt = (item: RunRow) => isStopped(item.status) ? causeWords(locale, item).title : item.waitsFor ? t("wf.waitsFor", { name: item.waitsFor }) : item.resumeAt && item.status === "WAITING_TIME" ? t("wf.waitsUntil", { date: professionalErpDateTime(item.resumeAt, locale) }) : item.stepName || "";
  const runRow = (item: RunRow) => <BusinessListItem key={item.id} title={runTitle(locale, item)} status={<RunStanding run={item} locale={locale} />} meta={item.definition.name} description={[standsAt(item), t("wf.startedOn", { date: professionalErpDateTime(item.startedAt, locale) })].filter(Boolean).join(" · ")}
    onOpen={() => void openRun(item.id, runTitle(locale, item))} openLabel={t("open", { name: runTitle(locale, item) })} actions={runActionsOf(item).length ? <ContextActions label={t("actionsFor", { name: runTitle(locale, item) })} actions={runActionsOf(item)} /> : undefined} />;
  const pace = (seen: Partial<RunExtra>) => { const timing = seen.observability; return timing?.completedLatency.p50 != null ? <p className="text-meta text-dtsc-muted">{t("wf.pace", { time: lengthWords(locale, timing.completedLatency.p50) })}{timing.oldestWaitingAgeMs ? t("wf.paceWait", { time: lengthWords(locale, timing.oldestWaitingAgeMs) }) : ""}</p> : null; };
  const entities = [...new Set((extra.templates || []).map((template) => template.triggerEntityType).concat((extra.starts || []).map((start) => start.entityType)))];
  const shared = { organizationId, organizationName, refreshKey };
  const opened = openedId && record ? { id: record.definition.id, name: record.definition.name, draft: record.definition.versions.some((version) => version.status === "DRAFT"), actions: record.actions } : null;

  if (ID.test(editing)) return <WorkflowEditor key={editing} endpoint={endpoint} id={editing} onLeave={(moved) => { changeAddress((params) => params.delete("edit")); if (moved) refresh(); void openDefinition(editing); }} />;
  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} primaryAction={canCreate ? <Button className="min-w-11" aria-label={t("wf.new")} onClick={() => setAsked({ kind: "new" })}><Plus aria-hidden="true" /><HeaderActionLabel label={t("wf.new")} /></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={show} label={t("views")} items={[...(stopped || tab === "STOPPED" ? [{ id: "STOPPED" as const, label: t("wf.toFix"), count: stopped }] : []), { id: "ALL" as const, label: t("wf.all"), count: total }, { id: "RUNS" as const, label: t("wf.history") }]} />
    {tab === "ALL" ? <HrRegister<DefinitionRow, DefinitionExtra> key="ALL" {...shared} kind={{ id: "workflows", columns: definitionColumns }} endpoint={endpoint} title={t("wf.all")} searchLabel={t("wf.search")} onRead={onDefinitions} quick={[]}
      statuses={[{ id: "ACTIVE", label: t("wf.st.ACTIVE") }, { id: "DRAFT", label: t("wf.st.DRAFT") }, { id: "RETIRED", label: t("wf.st.RETIRED") }]} empty={{ title: t("wf.none"), description: t(canCreate ? "wf.noneHelp" : "wf.noneRead") }}
      item={(item) => { const actions = definitionActionsOf({ ...item, draft: item.draft !== null }); return <BusinessListItem key={item.id} title={item.name} status={<DefinitionStanding definition={item} locale={locale} />} meta={triggerWords(locale, item)} description={used(item)} onOpen={() => void openDefinition(item.id, item.name)} openLabel={t("open", { name: item.name })} actions={actions.length ? <ContextActions label={t("actionsFor", { name: item.name })} actions={actions} /> : undefined} />; }} />
      : <HrRegister<RunRow, RunExtra> key={tab} {...shared} kind={{ id: "workflow-runs", columns: runColumns }} endpoint={runsEndpoint} title={t(tab === "STOPPED" ? "wf.toFix" : "wf.history")} searchLabel={t("wf.search")} onRead={onRuns} quick={[]}
        statuses={tab === "STOPPED" ? [] : RUN_STATUSES.map((id) => ({ id, label: runStatusWords(locale, id) }))} empty={{ title: t(tab === "STOPPED" ? "wf.noneStopped" : "wf.noneRun"), description: t(tab === "STOPPED" ? "wf.noneStoppedHelp" : "wf.noneRunHelp") }}
        narrowed={{
          params: { ...(tab === "STOPPED" ? { scope: "STOPPED" } : {}), workflow, entityType: entity },
          applied: [...(workflow ? [{ key: "workflow", label: names.find((entry) => entry.id === workflow)?.name || t("wf.one"), onRemove: () => setWorkflow("") }] : []), ...(entity ? [{ key: "entity", label: entityName(locale, entity), onRemove: () => setEntity("") }] : [])],
          fields: <>
            <Field label={t("wf.which")} help=""><NativeSelect value={workflow} onChange={setWorkflow} items={[{ id: "", label: t("wf.allWorkflows") }, ...names.map(({ id, name }) => ({ id, label: name }))]} /></Field>
            {entities.length ? <Field label={t("wf.entity")} help=""><NativeSelect value={entity} onChange={setEntity} items={[{ id: "", label: t("wf.allEntities") }, ...entities.map((id) => ({ id, label: entityName(locale, id) }))]} /></Field> : null}
          </>,
        }} item={runRow} after={tab === "RUNS" ? pace : undefined} />}
    {tab === "ALL" ? <FormerRecords records={former} locale={locale} /> : null}
    {footer}

    <FinanceRecordDialog open={Boolean(openedRun) && !asked && !act} wide locale={locale} title={run ? runTitle(locale, run) : openedRun?.name || t("wf.run")} description={run?.definition.name} actions={run ? runActionsOf(run) : []} next={run?.actions.find((action) => action !== "CANCEL") || "record"} busy={saving} error={recordError || stepError} onClose={close}>
      {run ? <RunBody run={run} /> : recordError ? null : <ProfessionalLoading />}
    </FinanceRecordDialog>
    <FinanceRecordDialog open={Boolean(openedId) && !openedRun && !asked && !act} wide locale={locale} title={record?.definition.name || openedId?.name || t("wf.one")} description={record ? entityName(locale, record.definition.triggerEntityType) : undefined} actions={opened ? definitionActionsOf(opened) : []} next={opened ? (["PUBLISH", "EDIT", "START"] as const).find((action) => opened.actions.includes(action)) : undefined} busy={saving} error={recordError || stepError} onClose={close}>
      {record ? <DefinitionBody record={record} people={people} onRuns={() => { const id = record.definition.id; close(); setWorkflow(id); show("RUNS"); }} /> : recordError ? null : <ProfessionalLoading />}
    </FinanceRecordDialog>
    <ProjectActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={changed} />
    {asked?.kind === "new" ? <NewWorkflowForm endpoint={endpoint} templates={extra.templates || []} starts={extra.starts || []} onClose={() => setAsked(null)} onCreated={edit} /> : null}
    {asked?.kind === "start" ? <StartWorkflowForm runsEndpoint={runsEndpoint} definition={asked.definition} onClose={() => setAsked(null)} onStarted={(id) => { refresh(); setOpenedId(null); setRecord(null); void openRun(id); }} /> : null}
    {asked?.kind === "publish" ? <PublishWorkflowDialog endpoint={endpoint} record={asked.record} people={people} onClose={() => setAsked(null)} onChanged={changed} onFix={() => { const id = asked.record.definition.id; setAsked(null); edit(id); }} /> : null}
  </ModuleWorkspace>;
}
