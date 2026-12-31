"use client";

import { CheckCircle2, LogOut, PlayCircle, RotateCcw, Undo2, Wrench, XCircle } from "lucide-react";
import { currencyChoices, Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { assetText, conditionLabel, retireReasons, type AssetRecord, type Incident, type Work } from "@/components/enterprise/professional/asset-parts";
import { FINANCE_TEXTAREA } from "@/components/enterprise/professional/finance-register";
import { type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { professionalMutation } from "@/components/enterprise/professional/professional-erp-ui";
import type { ProjectAct } from "@/components/enterprise/professional/project-acts";
import { Input } from "@/components/ui/input";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ASSET_CONDITIONS } from "@/lib/enterprise/projects-assets/asset-rules";

type Start = (act: ProjectAct) => void;
const said = (form: FormData, name = "reason") => String(form.get(name) || "").trim() || null;

/** What the person adds in their own words, read as the comment of the decision. */
const Words = ({ label }: { label: string }) => <Field label={label} help=""><textarea name="reason" rows={3} maxLength={4000} className={FINANCE_TEXTAREA} /></Field>;

/** An asset leaves with its reason, or comes back. */
export function assetActions(locale: ProfessionalErpLocale, base: string, asset: AssetRecord, start: Start): BusinessContextAction[] {
  const t = assetText(locale);
  const about = `${asset.name} · ${asset.code}`;
  const url = `${base}/assets/${asset.id}/lifecycle`;
  return [
    ...(asset.canRetire ? [{ id: "retire", label: t("as.retire"), icon: LogOut, destructive: true, onSelect: () => start({
      about, title: t("as.retire"), consequence: t("as.told.retire"), confirmLabel: t("as.retire"), destructive: true, done: t("as.done.asset"),
      fields: <>
        {asset.accounts?.status === "ACTIVE" ? <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t("as.told.retireAccounts")}</p> : null}
        <Field label={t("as.why")} required help=""><NativeSelect name="why" required defaultValue={asset.accounts?.status === "DISPOSED" ? "SOLD" : "SCRAPPED"} items={retireReasons(locale)} /></Field>
        <Words label={t("as.whyLeft")} />
      </>,
      write: (form) => professionalMutation(url, { action: "RETIRE", revision: asset.revision, reason: said(form, "why"), comment: said(form) }),
    }) }] : []),
    ...(asset.canRestore ? [{ id: "restore", label: t("as.restore"), icon: Undo2, onSelect: () => start({
      about, title: t("as.restore"), consequence: t("as.told.restore"), confirmLabel: t("as.restore"), reason: "required", done: t("as.done.asset"),
      write: (form) => professionalMutation(url, { action: "RESTORE", revision: asset.revision, comment: said(form) }),
    }) }] : []),
  ];
}

/** What can be done on a work, from its asset and from the list of all works alike. */
export function workActions(locale: ProfessionalErpLocale, base: string, work: Work, asset: { name: string; condition: string; currency: string | null }, start: Start): BusinessContextAction[] {
  const t = assetText(locale);
  const about = `${work.title} · ${asset.name}`;
  const send = (body: (form: FormData) => Record<string, unknown>) => (form: FormData) => professionalMutation(`${base}/asset-maintenance/${work.id}/transition`, { revision: work.revision, comment: said(form), ...body(form) });
  const steps = {
    START: { id: "start", label: t("assets.start"), icon: PlayCircle, onSelect: () => start({ about, title: t("assets.start"), consequence: t("as.told.start"), confirmLabel: t("assets.start"), done: t("as.done.work"), write: send(() => ({ action: "START" })) }) },
    COMPLETE: { id: "complete", label: t("assets.complete"), icon: CheckCircle2, onSelect: () => start({
      about, title: t("assets.complete"), consequence: t("as.told.complete"), confirmLabel: t("assets.complete"), done: t("as.done.work"),
      fields: <CompletionFields locale={locale} work={work} asset={asset} />,
      write: send((form) => ({ action: "COMPLETE", finalCost: said(form, "finalCost") ? Number(said(form, "finalCost")) : null, currency: said(form, "currency"), condition: said(form, "condition"), nextDueAt: said(form, "nextDueAt"), resolveIncident: form.get("resolveIncident") === "on" })),
    }) },
    CANCEL: { id: "cancel", label: t("as.cancelWork"), icon: XCircle, destructive: true, onSelect: () => start({ about, title: t("as.cancelWork"), consequence: t("as.told.cancel"), confirmLabel: t("as.cancelWork"), destructive: true, reason: "required", done: t("as.done.work"), write: send(() => ({ action: "CANCEL" })) }) },
  } satisfies Record<Work["actions"][number], BusinessContextAction>;
  return work.actions.map((action) => steps[action]);
}

/** What is known once the work is done: what it cost, how the asset is, and when to come back. */
function CompletionFields({ locale, work, asset }: { locale: ProfessionalErpLocale; work: Work; asset: { condition: string; currency: string | null } }) {
  const t = assetText(locale);
  const currency = work.currency || asset.currency || "";
  const currencies = currencyChoices(locale);
  return <div className="grid min-w-0 gap-4 sm:grid-cols-2">
    <div className="sm:col-span-2"><Words label={t("as.workDone")} /></div>
    <Field label={t("as.finalCost")} help=""><Input name="finalCost" type="number" inputMode="decimal" min="0" step="0.01" defaultValue={work.indicativeCost == null ? "" : String(work.indicativeCost)} /></Field>
    <Field label={t("assets.currency")} help=""><NativeSelect name="currency" defaultValue={currency} items={[{ id: "", label: t("as.noCurrency") }, ...(currency && !currencies.some((choice) => choice.id === currency) ? [{ id: currency, label: currency }] : []), ...currencies]} /></Field>
    <Field label={t("as.conditionAfter")} help=""><NativeSelect name="condition" defaultValue={asset.condition} items={ASSET_CONDITIONS.map((id) => ({ id, label: conditionLabel(locale, id) }))} /></Field>
    <Field label={t("as.nextService")} help={t("as.nextServiceHelp")}><Input name="nextDueAt" type="date" /></Field>
    {work.incident?.status === "OPEN" ? <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-body text-dtsc-ink sm:col-span-2"><input name="resolveIncident" type="checkbox" defaultChecked className="size-5 shrink-0" /><span className="min-w-0 [overflow-wrap:anywhere]">{t("as.resolveToo", { name: work.incident.title })}</span></label> : null}
  </div>;
}

export function incidentActions(locale: ProfessionalErpLocale, base: string, incident: Incident, assetName: string, start: Start, repair: () => void): BusinessContextAction[] {
  const t = assetText(locale);
  const about = `${incident.title} · ${assetName}`;
  return [
    ...(incident.canResolve ? [{ id: "resolve", label: t("as.resolve"), icon: CheckCircle2, onSelect: () => start({
      about, title: t("as.resolve"), consequence: t("as.told.resolve"), confirmLabel: t("as.resolve"), done: t("as.done.incident"),
      fields: <Field label={t("as.solution")} required help=""><textarea name="resolution" rows={4} minLength={3} maxLength={6000} required className={FINANCE_TEXTAREA} /></Field>,
      write: (form) => professionalMutation(`${base}/asset-incidents/${incident.id}/resolve`, { revision: incident.revision, resolution: said(form, "resolution") }),
    }) }] : []),
    ...(incident.canRepair ? [{ id: "repair", label: t("as.repair"), icon: Wrench, onSelect: repair }] : []),
    ...(incident.canReopen ? [{ id: "reopen", label: t("as.reopen"), icon: RotateCcw, onSelect: () => start({
      about, title: t("as.reopen"), consequence: t("as.told.reopen"), confirmLabel: t("as.reopen"), reason: "required", done: t("as.done.incident"),
      write: (form) => professionalMutation(`${base}/asset-incidents/${incident.id}/reopen`, { revision: incident.revision, comment: said(form) }),
    }) }] : []),
  ];
}
