"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CopyPlus, Eye, Play, Plus, PowerOff, Send, Trash2, XCircle } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceAccountingReferenceSelect, type FinanceAccountingReferenceOption } from "@/components/enterprise/core-v2/finance-accounting-reference-select";
import { codeAndName, inputDate } from "@/components/enterprise/professional/accounting-shared";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, financeMoney, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceDecisionDialog, FinanceFormDialog, FinanceRecordDialog, FinanceRefusalNote, FinanceRegister, HeaderActionLabel, useFinanceLink, useFinanceRegister, useFinanceSaver, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { fetchOperationalFinanceRecord, useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Name = { id?: string; code?: string; nameFr?: string; nameEn?: string } | null;
type SavedLine = { id: string; ledgerAccountId?: string; ledgerAccount?: Name; side?: string; allocationPercent?: string | number; description?: string | null } & Record<string, unknown>;
type Template = FinanceRecord & {
  version?: number; nameFr?: string; nameEn?: string; operationType?: string; cadence?: string; journalId?: string; journal?: Name; defaultAmount?: string | number; autoReverse?: boolean; startDate?: string; endDate?: string | null;
  lines?: SavedLine[]; executions?: Array<{ id: string; accountingDate?: string; journalEntryId?: string | null; journalEntryNumber?: string | null; status?: string }>;
  refusal?: { reason: string } | null;
  capabilities?: { canSubmit?: boolean; canApprove?: boolean; canReject?: boolean; canExecute?: boolean; canDeactivate?: boolean; canVersion?: boolean };
};
type Line = { key: number; ledgerAccountId: string; chosen: FinanceAccountingReferenceOption | null; side: string; allocationPercent: string; description: string; dimensions: Record<string, unknown> };
type Props = { organizationId: string; organizationName?: string; locale: FinanceLocale; canCreate: boolean; canSubmit: boolean; canApprove: boolean; canManage: boolean };

const TYPES: Record<string, EnterpriseFinanceKey> = { RECURRING: "periodicRecurring", ACCRUAL: "periodicAccrual", DEFERRAL: "periodicDeferral", ALLOCATION: "periodicAllocation" };
const CADENCES: Record<string, EnterpriseFinanceKey> = { MONTHLY: "cadenceMonthly", QUARTERLY: "cadenceQuarterly", YEARLY: "cadenceYearly", MANUAL: "cadenceManual" };
const STATUSES = ["DRAFT", "PENDING_APPROVAL", "ACTIVE", "REJECTED", "INACTIVE", "SUPERSEDED"];
const NEXT_STEPS = ["SUBMIT", "APPROVE", "EXECUTE", "VERSION"];
/** What a line can be attached to: a new version keeps what the former one said. */
const DIMENSIONS = ["businessPartyId", "projectId", "departmentId", "siteId", "assetId", "inventoryItemId", "analyticReference"];
let seed = 0;
const freshLine = (side: string, percent = "100"): Line => ({ key: ++seed, ledgerAccountId: "", chosen: null, side, allocationPercent: percent, description: "", dimensions: {} });

/** Entries that come back: the model, its approval, then each run told before it is posted. */
export function PeriodicAccountingPanel({ organizationId, organizationName = "", locale, canCreate, canSubmit, canApprove, canManage }: Props) {
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const router = useRouter();
  const { context } = useEnterpriseBusinessContext(organizationId);
  const register = useFinanceRegister();
  const { busy, error, setError, save } = useFinanceSaver(locale);
  const [detail, setDetail] = useState<Template | null>(null);
  const [editing, setEditing] = useState<{ source: Template | null } | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [decision, setDecision] = useState<FinanceDecision | null>(null);

  const endpoint = `/api/enterprise/${organizationId}/periodic-accounting`;
  const filters = useMemo(() => ({}), []);
  const collection = useOperationalFinanceCollection<Template>({ endpoint, page: register.page, search: register.search, status: register.view, filters, refreshKey: register.refreshKey });
  const missing = professionalErpT(locale, "common.recordUnavailable");
  const clearLink = useFinanceLink<Template>({ params: ["template"], entityType: "EnterprisePeriodicAccountingTemplate", soleKind: true, load: (id) => fetchOperationalFinanceRecord<Template>(endpoint, id), onFound: setDetail, onMissing: (cause) => setError(cause ? safeFinanceError(cause, missing, locale) : missing) });
  const closeDetail = () => { setDetail(null); clearLink(); };

  const nameOf = (item: Template) => (locale === "en" ? item.nameEn || item.nameFr : item.nameFr || item.nameEn) || item.code || t("periodicModel");
  const amount = (item: Template) => financeMoney(item.defaultAmount || 0, item.currencyCode, locale);
  const done = (message: EnterpriseFinanceKey) => { setDecision(null); setEditing(null); closeDetail(); register.refresh(); return t(message); };

  function edit(source: Template | null) {
    setError("");
    setLines(source?.lines?.length ? source.lines.map((line) => ({
      key: ++seed, ledgerAccountId: line.ledgerAccountId || "", chosen: line.ledgerAccountId ? { id: line.ledgerAccountId, label: codeAndName(line.ledgerAccount, locale) } : null,
      side: line.side === "CREDIT" ? "CREDIT" : "DEBIT", allocationPercent: String(Number(line.allocationPercent || 0)), description: line.description || "",
      dimensions: Object.fromEntries(DIMENSIONS.filter((key) => line[key]).map((key) => [key, line[key]])),
    })) : [freshLine("DEBIT"), freshLine("CREDIT")]);
    setEditing({ source });
  }
  const change = (key: number, part: Partial<Line>) => setLines((current) => current.map((line) => line.key === key ? { ...line, ...part } : line));
  const share = (side: string) => lines.filter((line) => line.side === side).reduce((sum, line) => sum + Number(String(line.allocationPercent).replace(",", ".") || 0), 0);
  const sharesReady = ["DEBIT", "CREDIT"].every((side) => Math.abs(share(side) - 100) < 0.0001);

  function saveTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || "");
    const source = editing?.source;
    void save(() => financeMutation(source ? `${endpoint}/${source.id}/versions` : endpoint, {
      ...(source ? {} : { code: text("code") }), nameFr: text("nameFr"), nameEn: text("nameEn"), operationType: text("operationType"), journalId: text("journalId"), cadence: text("cadence"), startDate: text("startDate"), endDate: text("endDate") || null,
      defaultAmount: Number(text("defaultAmount").replace(",", ".")), currencyCode: text("currencyCode").toUpperCase(), autoReverse: form.get("autoReverse") === "on",
      lines: lines.map((line) => ({ ...line.dimensions, ledgerAccountId: line.ledgerAccountId, side: line.side, allocationPercent: Number(String(line.allocationPercent).replace(",", ".")), description: line.description.trim() || null })),
    }), () => done(source ? "periodicVersionSaved" : "periodicSaved"), t("periodicFailed"));
  }

  const actionsFor = (item: Template): BusinessContextAction[] => {
    const can = item.capabilities || {};
    const ask = (action: "SUBMIT" | "APPROVE" | "REJECT" | "DEACTIVATE", label: EnterpriseFinanceKey, consequence: EnterpriseFinanceKey, success: EnterpriseFinanceKey, more: Partial<FinanceDecision> = {}) => () => { setError(""); setDecision({
      title: `${t(label)} · ${nameOf(item)}`, description: amount(item), confirmLabel: t(label), consequence: t(consequence), ...more,
      submit: (form) => save(() => financeMutation(`${endpoint}/${item.id}/transition`, { action, revision: item.revision, reason: String(form.get("reason") || "").trim() || undefined }), () => done(success), t("periodicFailed")),
    }); };
    return [
      { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => { setError(""); setDetail(item); } },
      ...(can.canSubmit ? [{ id: "SUBMIT", label: t("actionSubmit"), icon: Send, onSelect: ask("SUBMIT", "actionSubmit", "periodicSubmitHelp", "periodicSubmitted") }] : []),
      ...(can.canApprove ? [{ id: "APPROVE", label: t("actionApprove"), icon: CheckCircle2, onSelect: ask("APPROVE", "actionApprove", "periodicApproveHelp", "periodicApproved") }] : []),
      ...(canManage && can.canExecute ? [{ id: "EXECUTE", label: t("runPeriodic"), icon: Play, onSelect: () => { setError(""); setDecision({
        title: `${t("runPeriodic")} · ${nameOf(item)}`, description: amount(item), confirmLabel: t("runPeriodic"), consequence: t(item.autoReverse ? "runPeriodicReversedHelp" : "runPeriodicHelp"),
        fields: <Field label={t("accountingDate")}><Input name="accountingDate" type="date" defaultValue={context?.businessDate || ""} required /></Field>,
        submit: (form) => save(() => financeMutation(`${endpoint}/${item.id}/execute`, { accountingDate: String(form.get("accountingDate") || "") }), () => done("periodicRun"), t("periodicFailed")),
      }); } }] : []),
      ...(can.canVersion ? [{ id: "VERSION", label: t(item.status === "REJECTED" ? "correctInNewVersion" : "newVersion"), icon: CopyPlus, onSelect: () => edit(item) }] : []),
      ...(can.canReject ? [{ id: "REJECT", label: t("actionReject"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: ask("REJECT", "actionReject", "periodicRejectHelp", "periodicRefused", { reason: "required", destructive: true }) }] : []),
      ...(canManage && can.canDeactivate ? [{ id: "DEACTIVATE", label: t("deactivate"), icon: PowerOff, destructive: true, separatorBefore: true, onSelect: ask("DEACTIVATE", "deactivate", "periodicDeactivateHelp", "periodicDeactivated", { destructive: true }) }] : []),
    ];
  };
  const viewName = (value: string) => value === "PENDING_APPROVAL" ? t("toApprove") : value === "ACTIVE" ? t("periodicActive") : value === "DRAFT" ? t("drafts") : financeStatusLabel(value, locale);
  const standing = (item: Template, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={amount(item)}>{item.capabilities?.canApprove ? <StatusBadge tone="warning">{t("decisionRequired")}</StatusBadge> : <StatusBadge tone={financeStatusTone(item.status)}>{financeStatusLabel(item.status, locale)}</StatusBadge>}</RegisterStanding>;
  const nature = (item: Template) => [t(TYPES[item.operationType || ""] || "periodicRecurring"), t(CADENCES[item.cadence || ""] || "cadenceManual")].join(" · ");
  const lastRun = (item: Template) => item.executions?.[0]?.accountingDate ? `${t("lastRun")} ${financeDate(item.executions[0].accountingDate, locale)}` : t("neverRun");
  const columns: FinanceExportColumn[] = [
    { key: "code", labelFr: "Code", labelEn: "Code", get: (row) => String(row.code || "") }, { key: "version", labelFr: "Version", labelEn: "Version", get: (row) => String(row.version || "") },
    { key: "name", labelFr: "Modèle", labelEn: "Model", get: (row) => nameOf(row as Template) }, { key: "nature", labelFr: "Nature", labelEn: "Kind", get: (row) => nature(row as Template) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(String(row.status || ""), locale) }, { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode || "") },
    { key: "amount", labelFr: "Montant", labelEn: "Amount", get: (row) => String(row.defaultAmount ?? "") }, { key: "last", labelFr: "Dernière exécution", labelEn: "Last run", get: (row) => financeDate((row as Template).executions?.[0]?.accountingDate, locale) },
  ];
  const detailActions = detail ? actionsFor(detail).filter((action) => action.id !== "open") : [];
  const source = editing?.source;

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={t("periodicAccountingTitle")} primaryAction={canCreate ? <Button className="min-w-11" aria-label={t("newPeriodicModel")} disabled={busy} onClick={() => edit(null)}><Plus aria-hidden="true" /><HeaderActionLabel label={t("newPeriodicModel")} /></Button> : undefined} />
    {error && !(detail || editing || decision) ? <ProfessionalError message={error} notify={false} /> : null}

    <FinanceRegister<Template> id="finance-periodic-register" locale={locale} organizationName={organizationName} title={t("periodicAccountingTitle")} searchLabel={t("searchByCodeOrName")}
      endpoint={endpoint} columns={columns} register={register} collection={collection} query={{ status: register.view }}
      quickViews={["ACTIVE", ...(canApprove ? ["PENDING_APPROVAL"] : []), ...(canSubmit ? ["DRAFT"] : []), "REJECTED"]} statuses={STATUSES} viewName={viewName} periodName={null}
      empty={{ title: t("noPeriodicYet"), help: t("noPeriodicYetHelp") }} nameOf={nameOf} actionsFor={actionsFor} onOpen={(item) => { setError(""); setDetail(item); }}
      row={(item) => ({ title: nameOf(item), status: standing(item), meta: [nature(item), `${item.code} v${item.version}`].join(" · "), description: item.status === "ACTIVE" ? lastRun(item) : undefined })} />

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail ? nameOf(detail) : ""} description={detail ? `${detail.code} v${detail.version}` : undefined} actions={detailActions} next={NEXT_STEPS.find((id) => detailActions.some((action) => action.id === id))} busy={busy} error={error} onClose={closeDetail}>
      {detail ? <>
        {standing(detail, true)}
        <FinanceRefusalNote locale={locale} refusal={detail.refusal} />
        <ul aria-label={t("postingLines")} className="divide-y divide-dtsc-border border-y border-dtsc-border">{(detail.lines || []).map((line) => <li key={line.id} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 text-body text-dtsc-ink">
          <span className="min-w-0 break-words">{codeAndName(line.ledgerAccount, locale)}{line.description ? <span className="text-dtsc-muted"> · {line.description}</span> : null}</span><span className="tabular-nums">{t(line.side === "CREDIT" ? "credit" : "debit")} {Number(line.allocationPercent || 0).toLocaleString(locale === "en" ? "en-GB" : "fr-FR")} %</span></li>)}</ul>
        <RecordFacts facts={[
          { label: t("periodicKind"), value: nature(detail) }, { label: t("journal"), value: codeAndName(detail.journal, locale) },
          { label: t("start"), value: financeDate(detail.startDate, locale) }, { label: t("end"), value: detail.endDate ? financeDate(detail.endDate, locale) : t("noEndDate") },
          ...(detail.autoReverse ? [{ label: t("reversalLabel"), value: t("reversedNextPeriod") }] : []),
        ]} />
        {detail.executions?.length ? <section aria-label={t("pastRuns")} className="min-w-0"><h3 className="text-heading text-dtsc-ink">{t("pastRuns")}</h3>
          <ul className="mt-2 divide-y divide-dtsc-border border-y border-dtsc-border">{detail.executions.map((run) => <li key={run.id} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 py-1 text-body text-dtsc-ink"><span>{financeDate(run.accountingDate, locale)}</span>
            {run.journalEntryId ? <button type="button" className="min-h-11 font-medium underline underline-offset-4" onClick={() => router.push(`/enterprise-modules/FINANCE_ACCOUNTING?tab=entries&entry=${encodeURIComponent(run.journalEntryId || "")}`)}>{run.journalEntryNumber || t("openJournalEntry")}</button> : <span>{financeStatusLabel(run.status, locale)}</span>}</li>)}</ul></section> : null}
      </> : null}
    </FinanceRecordDialog>

    <FinanceFormDialog open={Boolean(editing)} locale={locale} title={source ? `${t("newVersion")} · ${source.code}` : t("newPeriodicModel")} formId="periodic-accounting-form" submitLabel={t("saveDraft")} busy={busy} error={error} disabled={!sharesReady} onClose={() => setEditing(null)} onSubmit={saveTemplate}>
      <ProfessionalFormSection title={t("periodicModel")}>
        {source ? null : <Field label={t("code")} help={t("periodicCodeHelp")}><Input name="code" minLength={2} maxLength={40} pattern="[A-Za-z0-9_\-]+" required disabled={busy} /></Field>}
        <Field label={t("frenchLabel")}><Input name="nameFr" defaultValue={source?.nameFr || ""} minLength={2} maxLength={160} required disabled={busy} /></Field>
        <Field label={t("englishLabel")}><Input name="nameEn" defaultValue={source?.nameEn || ""} minLength={2} maxLength={160} required disabled={busy} /></Field>
        <Field label={t("periodicKind")}><NativeSelect name="operationType" defaultValue={source?.operationType || "RECURRING"} required disabled={busy} items={Object.entries(TYPES).map(([id, key]) => ({ id, label: t(key) }))} /></Field>
        <Field label={t("cadence")}><NativeSelect name="cadence" defaultValue={source?.cadence || "MONTHLY"} required disabled={busy} items={Object.entries(CADENCES).map(([id, key]) => ({ id, label: t(key) }))} /></Field>
        <Field label={t("journal")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="journal" name="journalId" label={t("journal")} locale={locale} required disabled={busy} initialOption={source?.journalId ? { id: source.journalId, label: codeAndName(source.journal, locale) } : null} /></Field>
      </ProfessionalFormSection>
      <ProfessionalFormSection title={t("amountAndDates")}>
        <Field label={t("amount")}><Input name="defaultAmount" inputMode="decimal" defaultValue={source?.defaultAmount === undefined ? "" : String(Number(source.defaultAmount))} required disabled={busy} /></Field>
        <Field label={t("currency")}><Input key={context?.functionalCurrencyCode || "currency"} name="currencyCode" defaultValue={source?.currencyCode || context?.functionalCurrencyCode || ""} minLength={3} maxLength={3} autoCapitalize="characters" required disabled={busy} /></Field>
        <Field label={t("start")}><Input key={context?.businessDate || "start"} name="startDate" type="date" defaultValue={inputDate(source?.startDate) || context?.businessDate || ""} required disabled={busy} /></Field>
        <Field label={t("endOptional")}><Input name="endDate" type="date" defaultValue={inputDate(source?.endDate)} disabled={busy} /></Field>
      </ProfessionalFormSection>
      <label className="flex min-h-11 min-w-0 items-start gap-3 text-body text-dtsc-ink"><input type="checkbox" name="autoReverse" className="mt-0.5 h-5 w-5 shrink-0" defaultChecked={Boolean(source?.autoReverse)} disabled={busy} /><span>{t("autoReverseChoice")}</span></label>
      <section aria-label={t("postingLines")} className="min-w-0">
        <h3 className="text-heading text-dtsc-ink">{t("postingLines")}</h3>
        <p className="mt-1 text-meta text-dtsc-muted">{t("sharesHelp")}</p>
        <div className="mt-2 divide-y divide-dtsc-border border-y border-dtsc-border">{lines.map((line, index) => <fieldset key={line.key} aria-label={`${t("lineNumber")} ${index + 1}`} className="grid min-w-0 grid-cols-2 items-end gap-3 py-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_8rem_7rem_auto]">
          <div className="col-span-2 min-w-0 lg:col-span-1"><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="ledger-account" name={`periodic-account-${index}`} label={`${t("accountLabel")} ${index + 1}`} locale={locale} required disabled={busy} initialOption={line.chosen} onOptionChange={(option) => change(line.key, { ledgerAccountId: option?.id || "", chosen: option })} /></div>
          <div className="col-span-2 min-w-0 lg:col-span-1"><Field label={t("lineNarrative")}><Input value={line.description} onChange={(event) => change(line.key, { description: event.target.value })} maxLength={500} disabled={busy} /></Field></div>
          <Field label={t("side")}><NativeSelect value={line.side} onChange={(value) => change(line.key, { side: value || "DEBIT" })} required disabled={busy} items={[{ id: "DEBIT", label: t("debit") }, { id: "CREDIT", label: t("credit") }]} /></Field>
          <Field label={t("sharePercent")}><Input inputMode="decimal" value={line.allocationPercent} onChange={(event) => change(line.key, { allocationPercent: event.target.value })} required disabled={busy} className="text-right tabular-nums" /></Field>
          <div className="col-span-2 flex justify-end lg:col-span-1"><Button type="button" variant="ghost" size="icon" className="h-11 w-11" disabled={busy || lines.length <= 2} aria-label={`${t("remove")} ${t("lineNumber")} ${index + 1}`} onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button></div>
        </fieldset>)}</div>
        <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="outline" disabled={busy} onClick={() => setLines((current) => [...current, freshLine("DEBIT", "")])}><Plus aria-hidden="true" />{t("addLine")}</Button>
          <p role="status" className={`text-body tabular-nums ${sharesReady ? "text-dtsc-success" : "text-dtsc-warning"}`}>{t("debit")} {share("DEBIT").toLocaleString(locale)} % · {t("credit")} {share("CREDIT").toLocaleString(locale)} %</p>
        </div>
      </section>
    </FinanceFormDialog>
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} busy={busy} error={error} onClose={() => { if (!busy) setDecision(null); }} />
  </ModuleWorkspace>;
}
