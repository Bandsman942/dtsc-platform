"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ExternalLink } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { workError, workText } from "@/components/enterprise/professional/work-parts";
import { Warning } from "@/components/enterprise/professional/workflow-step-form";
import { entityName, stepDetail, Trail, triggerWords, type Blocker, type DefinitionRecord, type DefinitionRow, type People, type SavedVersion, type Template } from "@/components/enterprise/professional/workflow-words";
import { Input } from "@/components/ui/input";
import { ChoiceChip } from "@/components/workspace/view-switch";
import { draftOf, emptyDraft, stepsInOrder } from "@/lib/enterprise/workflows/draft-editing";
import { workflowReadinessMessage } from "@/lib/enterprise/workflows/readiness-messages";

const said = (data: FormData, name: string) => String(data.get(name) || "").trim();
const CHECK = "flex min-h-11 items-center gap-3 text-body text-dtsc-ink";
const BOX = "size-5 shrink-0 accent-[var(--dtsc-action)]";
export type Start = { entityType: string; events: string[] };

/** A workflow begins as a draft: from a template, or with its start and its end only. */
export function NewWorkflowForm({ endpoint, templates, starts, onClose, onCreated }: { endpoint: string; templates: Template[]; starts: Start[]; onClose: () => void; onCreated: (id: string) => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(() => undefined);
  const ready = templates.filter((template) => template.compatibility.ready);
  const [from, setFrom] = useState<"template" | "scratch">(ready.length ? "template" : "scratch");
  const [code, setCode] = useState(ready[0]?.code || "");
  const [entity, setEntity] = useState(starts[0]?.entityType || "");
  const template = ready.find((entry) => entry.code === code);
  const events = starts.find((entry) => entry.entityType === entity)?.events || [];
  const event = (id: string) => triggerWords(locale, { triggerType: "DOMAIN_EVENT", triggerEventType: id, allowManualStart: false });
  function submit(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    const data = new FormData(form.currentTarget);
    let id = "";
    void save(async () => {
      try {
        if (from === "template") id = (await professionalMutation(endpoint, { templateCode: code, locale }) as { definition: { id: string } }).definition.id;
        else {
          const { definition } = await professionalMutation(endpoint, { name: said(data, "name"), triggerType: "DOMAIN_EVENT", triggerEntityType: entity, triggerEventType: said(data, "event"), allowManualStart: data.get("manual") === "on", singleActiveRun: true }) as { definition: { id: string } };
          id = definition.id;
          const { definition: written, editTokens } = await professionalRequest<DefinitionRecord>(`${endpoint}/${id}`);
          await professionalMutation(`${endpoint}/${id}/versions/${written.versions[0].id}`, { ...emptyDraft({ start: t("wf.name.start"), end: t("wf.name.end") }), editToken: editTokens[written.versions[0].id] }, "PATCH");
        }
      } catch (issue) { throw workError(locale, issue); }
    }, t("wf.n.created"), () => { onClose(); onCreated(id); });
  }
  return <FinanceFormDialog open locale={locale} title={t("wf.new")} formId="new-workflow" submitLabel={t("wf.n.create")} busy={saving} error={error} disabled={from === "template" ? !template : !events.length} editor={false} className="max-w-xl" onClose={onClose} onSubmit={submit}>
    <fieldset className="min-w-0"><legend className="mb-2 text-heading text-dtsc-ink">{t("wf.n.from")}</legend><div className="flex flex-wrap gap-2">
      {ready.length ? <ChoiceChip name="workflowFrom" checked={from === "template"} onChange={() => setFrom("template")}>{t("wf.n.template")}</ChoiceChip> : null}<ChoiceChip name="workflowFrom" checked={from === "scratch"} onChange={() => setFrom("scratch")}>{t("wf.n.scratch")}</ChoiceChip>
    </div></fieldset>
    {from === "template" ? <>
      <Field label={t("wf.n.which")} help=""><NativeSelect name="template" value={code} onChange={setCode} items={ready.map((entry) => ({ id: entry.code, label: locale === "en" ? entry.nameEn : entry.nameFr }))} /></Field>
      {template ? <div className="grid gap-1 text-body text-dtsc-muted"><p>{event(template.triggerEventType)}.</p><p>{locale === "en" ? template.descriptionEn : template.descriptionFr}</p></div> : null}
    </> : <>
      <Field label={t("wf.n.name")} help=""><Input name="name" required minLength={2} maxLength={160} autoComplete="off" /></Field>
      <Field label={t("wf.n.entity")} help=""><NativeSelect value={entity} onChange={setEntity} items={starts.map((entry) => ({ id: entry.entityType, label: entityName(locale, entry.entityType) }))} /></Field>
      <Field label={t("wf.n.event")} help=""><NativeSelect key={entity} name="event" required items={events.map((id) => ({ id, label: event(id) }))} defaultValue={events[0]} /></Field>
      <label className={CHECK}><input type="checkbox" name="manual" defaultChecked className={BOX} />{t("wf.n.manual")}</label>
    </>}
  </FinanceFormDialog>;
}

/** Its name, and whether it can be started by hand: fixed once it has been published, because its runs rely on it. */
export function WorkflowSettingsForm({ endpoint, definition, onClose, onChanged }: { endpoint: string; definition: DefinitionRecord["definition"]; onClose: () => void; onChanged: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  const open = definition.status === "DRAFT";
  return <FinanceFormDialog open locale={locale} title={t("wf.n.settings")} formId="workflow-settings" submitLabel={t("save")} busy={saving} error={error} editor={false} className="max-w-xl" onClose={onClose} onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save(async () => { try { await professionalMutation(`${endpoint}/${definition.id}`, { name: said(data, "name"), description: said(data, "description") || null, ...(open ? { allowManualStart: data.get("manual") === "on" } : {}) }, "PATCH"); } catch (issue) { throw workError(locale, issue); } }, t("saved"), onClose);
  }}>
    <Field label={t("wf.n.name")} help=""><Input name="name" required minLength={2} maxLength={160} defaultValue={definition.name} autoComplete="off" /></Field>
    <Field label={t("description")} help=""><textarea name="description" rows={3} maxLength={1000} defaultValue={definition.description || ""} className={FINANCE_TEXTAREA} /></Field>
    {open ? <label className={CHECK}><input type="checkbox" name="manual" defaultChecked={definition.allowManualStart} className={BOX} />{t("wf.n.manual")}</label> : <p className="text-meta text-dtsc-muted">{t("wf.n.frozen")}</p>}
  </FinanceFormDialog>;
}

type Sources = { sources: Array<{ id: string; label: string; status: string }>; sourceEntityType: string; emptyReason: "NO_RECORDS" | "NO_ELIGIBLE_RECORDS" | "NO_VISIBLE_RECORDS" | null; createModuleHref: string | null };
/** Starts a workflow on one record, by hand. */
export function StartWorkflowForm({ runsEndpoint, definition, onClose, onStarted }: { runsEndpoint: string; definition: Pick<DefinitionRow, "id" | "name">; onClose: () => void; onStarted: (id: string) => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(() => undefined);
  const [read, setRead] = useState<Sources | null>(null);
  const [failed, setFailed] = useState("");
  useEffect(() => {
    let active = true;
    void professionalRequest<Sources>(`${runsEndpoint}/sources?${new URLSearchParams({ definitionId: definition.id })}`).then((body) => { if (active) setRead(body); }).catch((issue) => { if (active) setFailed(workError(locale, issue).message); });
    return () => { active = false; };
  }, [definition.id, locale, runsEndpoint]);
  return <FinanceFormDialog open locale={locale} title={t("wf.s.title", { name: definition.name })} formId="start-workflow" submitLabel={t("wf.s.go")} busy={saving} error={error || failed} disabled={!read?.sources.length} editor={false} className="max-w-xl" onClose={onClose} onSubmit={(event) => {
    event.preventDefault();
    const sourceEntityId = said(new FormData(event.currentTarget), "source");
    let id = "";
    void save(async () => { try { id = (await professionalMutation(`${runsEndpoint}/start`, { workflowDefinitionId: definition.id, sourceEntityType: read?.sourceEntityType, sourceEntityId }) as { run: { id: string } }).run.id; } catch (issue) { throw workError(locale, issue); } }, t("wf.s.done"), () => { onClose(); onStarted(id); });
  }}>
    {!read ? failed ? null : <ProfessionalLoading rows={1} /> : read.sources.length ? <Field label={t("wf.s.which")} help=""><NativeSelect name="source" required defaultValue="" items={[{ id: "", label: t("wf.f.choose") }, ...read.sources]} /></Field>
      : <div className="grid gap-2"><p className="text-body text-dtsc-ink">{t(`wf.s.none.${read.emptyReason || "NO_RECORDS"}`)}</p>{read.createModuleHref ? <Link href={read.createModuleHref} className="inline-flex min-h-11 w-fit items-center gap-2 text-body font-semibold text-dtsc-blue hover:underline">{t("wf.s.openModule")}<ExternalLink className="size-4" aria-hidden="true" /></Link> : null}</div>}
  </FinanceFormDialog>;
}

type Review = { definition: DefinitionRow & { currentVersionId: string | null }; version: { id: string; versionNumber: number; configurationJson: unknown; steps: SavedVersion["steps"]; transitions: Array<{ fromStepCode: string; toStepCode: string; outcome: string | null; priority: number; conditionJson: unknown }> }; readiness: { ready: boolean; blockers: Blocker[] }; reviewToken: string };
/** The exact version that will work, read once more before it does. If it changes meanwhile, it is read again. */
export function PublishWorkflowDialog({ endpoint, record, people, onClose, onChanged, onFix }: { endpoint: string; record: DefinitionRecord; people: People; onClose: () => void; onChanged: () => void; onFix?: (code: string) => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  const [review, setReview] = useState<Review | null>(null);
  const [failed, setFailed] = useState("");
  const draft = record.definition.versions.find((version) => version.status === "DRAFT"), working = record.definition.versions.find((version) => version.status === "PUBLISHED");
  const url = `${endpoint}/${record.definition.id}/versions/${draft?.id}/publish`;
  const load = useCallback(() => professionalRequest<{ review: Review }>(url).then((body) => { setReview(body.review); setFailed(""); }).catch((issue) => setFailed(workError(locale, issue).message)), [locale, url]);
  useEffect(() => { void load(); }, [load]);
  const version = review ? draftOf({ ...review.version, transitions: review.version.transitions.map((route) => ({ ...route, fromStep: { code: route.fromStepCode }, toStep: { code: route.toStepCode } })) }) : null;
  const steps = version ? stepsInOrder(version) : [];
  const trigger = triggerWords(locale, record.definition, true);
  const named = (code?: string) => code ? steps.find((step) => step.code === code)?.name || code : "";
  return <FinanceFormDialog open locale={locale} title={t("wf.p.title")} formId="publish-workflow" submitLabel={t("wf.p.go")} busy={saving} error={error || failed} disabled={!review?.readiness.ready} editor={false} className="max-w-2xl" onClose={onClose} onSubmit={(event) => {
    event.preventDefault();
    if (!review) return;
    void save(async () => { try { await professionalMutation(url, { acknowledgeReadiness: true, reviewedVersionId: review.version.id, reviewToken: review.reviewToken }); } catch (issue) { void load(); throw workError(locale, issue); } }, t("wf.p.done"), onClose);
  }}>
    <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{record.definition.name}{review ? ` · ${t("wf.p.version", { count: review.version.versionNumber })}` : ""}</p>
    {!review || !version ? failed ? null : <ProfessionalLoading rows={3} /> : <>
      {review.readiness.ready ? <p className="text-body text-dtsc-muted">{t("wf.p.fine")} {working ? t("wf.p.replaces", { count: working.versionNumber }) : t("wf.p.firstTime")}</p> : <section className="grid gap-2"><h3 className="text-heading text-dtsc-ink">{t("wf.p.blocked")}</h3>
        {review.readiness.blockers.map((blocker, index) => <Warning key={`${blocker.code}:${index}`}>{blocker.stepCode ? <>{t("wf.p.stepIs", { name: named(blocker.stepCode), message: workflowReadinessMessage(blocker.code, locale) })}{onFix ? <button type="button" className="ml-1 inline-flex min-h-6 items-center font-semibold underline" onClick={() => onFix(blocker.stepCode as string)}>{t("wf.act.EDIT")}</button> : null}</> : workflowReadinessMessage(blocker.code, locale)}</Warning>)}</section>}
      <Trail locale={locale} label={t("wf.steps")} steps={steps.map((step, index) => ({ key: step.code, state: "ahead", title: <span className="text-dtsc-ink">{step.stepType === "START" ? trigger : step.name}</span>, detail: step.stepType === "START" ? undefined : stepDetail(locale, version, step, steps[index + 1]?.code, { people, choices: record.choices, trigger }) }))} />
    </>}
    {failed && !review ? <ProfessionalError message={failed} notify={false} /> : null}
  </FinanceFormDialog>;
}
