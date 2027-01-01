"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Copy, Plus, Redo2, Send, Settings2, Trash2, Undo2 } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { workError, workText } from "@/components/enterprise/professional/work-parts";
import { PublishWorkflowDialog, WorkflowSettingsForm } from "@/components/enterprise/professional/workflow-forms";
import { blankStep, StepForm, Warning, type StepAnswers } from "@/components/enterprise/professional/workflow-step-form";
import { leadsWords, NO_PEOPLE, stepWords, triggerWords, type DefinitionRecord, type People } from "@/components/enterprise/professional/workflow-words";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { WorkflowStepType } from "@/lib/enterprise/workflows/constants";
import { ADDABLE, draftOf, duplicateStep, insertStep, removeStep, setWay, stepsInOrder, updateStep, waysOf, type Answer, type Draft } from "@/lib/enterprise/workflows/draft-editing";
import { getWorkflowValidationFieldMessage } from "@/lib/enterprise/workflows/recovery-messages";
import { workflowVersionSchema } from "@/lib/enterprise/workflows/validators";
import { workflowReadinessMessage } from "@/lib/enterprise/workflows/readiness-messages";

type Adding = { after: string; answer: Answer; type: WorkflowStepType };

/** A computer shows the step beside the list; a phone opens it in a window. */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => { const query = window.matchMedia("(min-width: 1024px)"); const say = () => setWide(query.matches); say(); query.addEventListener("change", say); return () => query.removeEventListener("change", say); }, []);
  return wide;
}

/** The steps of a draft, in the order they are met. Each change is kept at once: nothing is lost by leaving the page. */
export function WorkflowEditor({ endpoint, id, onLeave }: { endpoint: string; id: string; onLeave: (changed: boolean) => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const wide = useWide();
  const [record, setRecord] = useState<DefinitionRecord | null>(null);
  const [people, setPeople] = useState<People>(NO_PEOPLE);
  const [failed, setFailed] = useState("");
  const [selected, setSelected] = useState("");
  const [adding, setAdding] = useState<Adding | null>(null);
  const [window_, setWindow] = useState<"" | "publish" | "settings">("");
  // What was there before each change, and what was taken back: both can be found again.
  const [former, setFormer] = useState<Draft[]>([]);
  const [undone, setUndone] = useState<Draft[]>([]);
  const [notice, setNotice] = useState("");
  const dirty = useRef(false);
  const changed = useRef(false);
  const panel = useRef<HTMLElement>(null);
  useToastMessage(notice, "warning");

  const load = useCallback(async () => {
    try { const body = await professionalRequest<DefinitionRecord>(`${endpoint}/${id}`); setRecord(body); setFailed(""); return body; }
    catch (issue) { setFailed(workError(locale, issue).message); return null; }
  }, [endpoint, id, locale]);
  useEffect(() => { void load(); void professionalRequest<People>(`${endpoint}/${id}/assignees`).then(setPeople).catch(() => undefined); }, [endpoint, id, load]);
  const { saving, error, setError, save } = useHrSaver(() => { changed.current = true; });

  const version = record?.definition.versions.find((entry) => entry.status === "DRAFT");
  const working = record?.definition.versions.find((entry) => entry.status === "PUBLISHED");
  const draft = version ? draftOf(version) : null;
  const steps = draft ? stepsInOrder(draft) : [];
  const blockers = version ? record?.readiness[version.id]?.blockers || [] : [];
  const trigger = record ? triggerWords(locale, record.definition, true) : "";
  const chosen = steps.find((step) => step.code === selected);
  const ends = { refused: t("wf.name.refused") };

  /** The whole draft is sent with the version that was read: someone else’s change is never written over. */
  const write = (next: Draft, done: string, { select = selected, step }: { select?: string; step?: "undo" | "redo" } = {}) => save(async () => {
    if (!draft || !version || !record) return;
    const checked = workflowVersionSchema.safeParse(next);
    if (!checked.success) throw new Error(getWorkflowValidationFieldMessage(checked.error.issues, locale, next.steps.map((entry) => entry.name)));
    try { await professionalMutation(`${endpoint}/${id}/versions/${version.id}`, { ...next, editToken: record.editTokens[version.id] }, "PATCH"); }
    catch (issue) { await load(); throw workError(locale, issue); }
    setFormer((list) => step === "undo" ? list.slice(0, -1) : [...list, draft].slice(-20));
    setUndone((list) => step === "undo" ? [...list, draft].slice(-20) : step === "redo" ? list.slice(0, -1) : []);
    dirty.current = false;
    await load();
    setSelected(select);
  }, done, () => setAdding(null));
  const guarded = (then: () => void) => { if (dirty.current && wide) { setNotice(""); setNotice(t("wf.edit.dirty")); panel.current?.querySelector<HTMLElement>("input,select,textarea")?.focus(); return; } setError(""); then(); };
  const open = (code: string) => guarded(() => { setAdding(null); setSelected(code); });
  const close = () => { dirty.current = false; setAdding(null); setSelected(""); setError(""); };
  const add = (after?: string) => guarded(() => {
    if (!draft) return;
    // By default, right before the end of what goes well.
    const place = (after && draft.steps.find((step) => step.code === after)) || [...steps].reverse().find((step) => step.stepType !== "END" && waysOf(draft, step)[0]?.to && draft.steps.some((entry) => entry.code === waysOf(draft, step)[0].to && entry.stepType === "END" && entry.configuration.outcome !== "REJECTED")) || steps[0];
    const way = place ? waysOf(draft, place).find((entry) => !entry.kept) : undefined;
    if (place && way) { setSelected(""); setAdding({ after: place.code, answer: way.answer, type: ADDABLE.find((type) => type !== "CREATE_APPROVAL" || record?.choices.canAskApproval) || "NOTIFICATION" }); }
  });
  const change = (answers: StepAnswers) => {
    if (!draft) return;
    if (adding) {
      const { draft: grown, code } = insertStep(draft, adding, answers.content, ends);
      // A question that is added leads on when the answer is yes; when it is no, the workflow ends until someone says otherwise.
      const end = grown.steps.find((step) => step.stepType === "END" && step.configuration.outcome !== "REJECTED")?.code;
      void write(adding.type === "CONDITION" && end ? setWay(grown, code, "FALSE", end) : grown, t("wf.edit.added"), { select: wide ? code : "" });
    } else if (chosen) {
      let next = updateStep(draft, chosen.code, answers.content);
      for (const [answer, to] of Object.entries(answers.ways)) next = setWay(next, chosen.code, answer as Answer, to);
      void write(next, t("wf.edit.saved"), { select: wide ? chosen.code : "" });
    }
  };
  const menuOf = (code: string, type: string, name: string): BusinessContextAction[] => draft ? [
    ...(type === "END" ? [] : [{ id: "after", label: t("wf.edit.addAfter"), icon: Plus, disabled: saving, onSelect: () => add(code) }]),
    ...(["START", "END"].includes(type) ? [] : [{ id: "duplicate", label: t("wf.edit.duplicate"), icon: Copy, disabled: saving, onSelect: () => guarded(() => { const copy = duplicateStep(draft, code, t("wf.name.copy", { name }), ends); void write(copy.draft, t("wf.edit.added"), { select: wide ? copy.code : "" }); }) },
      { id: "remove", label: t("wf.edit.remove"), icon: Trash2, destructive: true, disabled: saving, onSelect: () => guarded(() => void write(removeStep(draft, code), t("wf.edit.removed"), { select: "" })) }]),
  ] : [];

  if (!record || !draft || !version) return <ModuleWorkspace density="compact">
    <Button type="button" variant="ghost" className="w-fit" onClick={() => onLeave(changed.current)}><ArrowLeft aria-hidden="true" />{t("wf.edit.back")}</Button>
    {failed ? <ProfessionalError message={failed} /> : record ? <ProfessionalError message={t("wf.edit.notDraft")} notify={false} /> : <ProfessionalLoading />}
  </ModuleWorkspace>;

  const title = adding ? t("wf.edit.add") : chosen ? chosen.stepType === "START" ? t("wf.kind.START") : chosen.name : "";
  const places = steps.filter((step) => step.stepType !== "END").flatMap((step) => waysOf(draft, step).filter((way) => !way.kept && way.answer !== "CANCELLED").map((way) => ({ id: `${step.code}:${way.answer}`, label: way.answer === "DEFAULT" ? step.stepType === "START" ? trigger : step.name : t("wf.edit.whereWay", { name: step.name, way: t(`wf.way.${way.answer}`) }) })));
  const types = ADDABLE.filter((type) => (type !== "CREATE_APPROVAL" || record.choices.canAskApproval) && (type !== "DOMAIN_ACTION" || record.choices.actions.length) && (type !== "CONDITION" || record.choices.fields.length));
  const form = adding ? <StepForm key={`new:${adding.type}`} id="workflow-step" draft={draft} step={blankStep(adding.type, record.choices, locale)} choices={record.choices} people={people} onDirty={() => { dirty.current = true; }} onSubmit={change}>
    <Field label={t("wf.edit.where")} help=""><NativeSelect value={`${adding.after}:${adding.answer}`} onChange={(place) => { const [after, answer] = place.split(":"); setAdding({ ...adding, after, answer: answer as Answer }); }} items={places} /></Field>
  </StepForm> : chosen ? <StepForm key={`${chosen.code}:${record.editTokens[version.id]}`} id="workflow-step" draft={draft} step={chosen} choices={record.choices} people={people} blockers={blockers.filter((blocker) => blocker.stepCode === chosen.code)} onDirty={() => { dirty.current = true; }} onSubmit={change} /> : null;
  const kinds = adding ? <Field label={t("wf.edit.kind")} help={t(`wf.told.${adding.type as "CONDITION"}`)}><NativeSelect value={adding.type} onChange={(type) => setAdding({ ...adding, type: type as WorkflowStepType })} items={types.map((type) => ({ id: type, label: t(`wf.kind.${type}`) }))} /></Field> : null;
  const buttons = <><Button type="button" variant="outline" disabled={saving} onClick={close}>{t("wf.edit.cancel")}</Button><Button type="submit" form="workflow-step" disabled={saving}>{t(adding ? "add" : "wf.edit.save")}</Button></>;
  const body = <>{error ? <ProfessionalError message={error} notify={false} /> : null}{kinds}{chosen?.stepType === "START" ? <p className="text-body text-dtsc-ink">{trigger}</p> : null}{form}</>;

  return <ModuleWorkspace density="compact">
    <div className="flex min-w-0 items-center justify-between gap-2">
      <Button type="button" variant="ghost" className="-ml-3 w-fit" onClick={() => guarded(() => onLeave(changed.current))}><ArrowLeft aria-hidden="true" />{t("wf.edit.back")}</Button>
      <ContextActions label={t("actionsFor", { name: record.definition.name })} actions={[
        { id: "settings", label: t("wf.act.SETTINGS"), icon: Settings2, onSelect: () => guarded(() => setWindow("settings")) },
        ...(former.length ? [{ id: "undo", label: t("wf.edit.undo"), icon: Undo2, disabled: saving, onSelect: () => guarded(() => void write(former[former.length - 1], t("wf.edit.undone"), { select: "", step: "undo" })) }] : []),
        ...(undone.length ? [{ id: "redo", label: t("wf.edit.redo"), icon: Redo2, disabled: saving, onSelect: () => guarded(() => void write(undone[undone.length - 1], t("wf.edit.redone"), { select: "", step: "redo" })) }] : []),
      ]} />
    </div>
    <ModuleHeader compact title={record.definition.name} primaryAction={record.actions.includes("PUBLISH") ? <Button className="min-w-11" disabled={saving} aria-label={t("wf.act.PUBLISH")} onClick={() => guarded(() => setWindow("publish"))}><Send aria-hidden="true" /><HeaderActionLabel label={t("wf.act.PUBLISH")} /></Button> : undefined} />
    <div className="flex min-w-0 flex-wrap items-center gap-2"><StatusBadge>{t("wf.edit.draft", { count: version.versionNumber })}</StatusBadge><StatusBadge tone={blockers.length ? "warning" : "success"}>{blockers.length ? t("wf.edit.blockers", { count: blockers.length }) : t("wf.edit.ready")}</StatusBadge></div>
    <p className="text-body text-dtsc-muted">{working ? t("wf.edit.goesOn", { count: working.versionNumber }) : t("wf.edit.first")}</p>
    {blockers.filter((blocker) => !blocker.stepCode).map((blocker) => <Warning key={blocker.code}>{workflowReadinessMessage(blocker.code, locale)}</Warning>)}
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)] lg:items-start">
      <section aria-label={t("wf.steps")} className="min-w-0">
        <ol className="grid min-w-0" data-workflow-steps>{steps.map((step, index) => {
          const wrong = blockers.some((blocker) => blocker.stepCode === step.code), on = step.code === selected;
          return <li key={step.code} className="relative min-w-0 pb-3 last:pb-0">
            {index < steps.length - 1 ? <span aria-hidden="true" className="absolute bottom-0 left-7 h-3 w-0.5 bg-dtsc-border" /> : null}
            <div className={`flex min-w-0 items-start gap-1 rounded-group border bg-dtsc-surface p-1 ${on ? "border-dtsc-ink bg-dtsc-selected" : "border-dtsc-border"}`}>
              <button type="button" aria-pressed={on} onClick={() => open(step.code)} className="flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-control p-2 text-left hover:bg-dtsc-page/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
                <span aria-hidden="true" className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border border-dtsc-border text-caption font-semibold tabular-nums text-dtsc-muted">{index + 1}</span>
                <span className="min-w-0 flex-1"><span className="block text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{step.stepType === "START" ? trigger : step.name}</span>
                  {step.stepType === "START" || stepWords(locale, step, { people, choices: record.choices, trigger }) === step.name ? null : <span className="block text-meta text-dtsc-muted [overflow-wrap:anywhere]">{stepWords(locale, step, { people, choices: record.choices, trigger })}</span>}
                  {leadsWords(locale, draft, step, steps[index + 1]?.code).map((way) => <span key={way} className="block text-meta text-dtsc-muted [overflow-wrap:anywhere]">{way}</span>)}
                  {wrong ? <span className="mt-1 block"><StatusBadge tone="warning">{t("wf.edit.review")}</StatusBadge></span> : null}</span>
              </button>
              {menuOf(step.code, step.stepType, step.name).length ? <ContextActions label={t("actionsFor", { name: step.stepType === "START" ? trigger : step.name })} actions={menuOf(step.code, step.stepType, step.name)} /> : null}
            </div>
          </li>;
        })}</ol>
        <Button type="button" variant="outline" className="mt-3 w-full" disabled={saving} onClick={() => add()}><Plus aria-hidden="true" />{t("wf.edit.add")}</Button>
      </section>
      {wide ? <aside ref={panel} aria-label={title || t("wf.edit.pick")} className="sticky top-4 flex max-h-[calc(100dvh-7rem)] min-w-0 flex-col overflow-hidden rounded-group border border-dtsc-border bg-dtsc-surface">
        {form ? <><div className="grid min-h-0 min-w-0 gap-4 overflow-y-auto p-4"><h2 className="text-heading text-dtsc-ink [overflow-wrap:anywhere]">{title}</h2>{body}</div><div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-dtsc-border p-4">{buttons}</div></> : <p className="p-4 text-body text-dtsc-muted">{t("wf.edit.pick")}</p>}
      </aside> : null}
    </div>
    {wide ? null : <Dialog open={Boolean(form)} title={title} onClose={() => { if (!saving) close(); }} footer={buttons}><div className="grid min-w-0 gap-4">{body}</div></Dialog>}
    {window_ === "publish" ? <PublishWorkflowDialog endpoint={endpoint} record={record} people={people} onClose={() => setWindow("")} onChanged={() => onLeave(true)} onFix={(code) => { setWindow(""); open(code); }} /> : null}
    {window_ === "settings" ? <WorkflowSettingsForm endpoint={endpoint} definition={record.definition} onClose={() => setWindow("")} onChanged={() => { changed.current = true; void load(); }} /> : null}
  </ModuleWorkspace>;
}
