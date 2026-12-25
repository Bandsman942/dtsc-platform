"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { ArchiveRestore, CalendarCheck2, Eye, Plus } from "lucide-react";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceAccountingReferenceSelect } from "@/components/enterprise/core-v2/finance-accounting-reference-select";
import type { FinanceWorkspaceProps } from "@/components/enterprise/professional/enterprise-finance-advanced-workspace";
import { FinanceAmountsDialog } from "@/components/enterprise/professional/finance-amounts-dialog";
import { formatAnalyticsAmount, type FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, financeEnumLabel, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceDecisionDialog, FinanceFormDialog, FinanceRecordDialog, FinanceRegister, HeaderActionLabel, useFinanceLink, useFinanceRegister, useFinanceSaver, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { fetchOperationalFinanceRecord, useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Schedule = { id: string; scheduledDate?: string; depreciationAmount?: string | number; status?: string };
type Asset = FinanceRecord & {
  asset?: { id?: string; code?: string; name?: string; serialNumber?: string | null; site?: { name?: string } | null } | null;
  depreciationMethod?: string; usefulLifeMonths?: number; inServiceDate?: string;
  originalCost?: string | number; residualValue?: string | number; accumulatedDepreciation?: string | null; netBookValue?: string | null;
  schedules?: Schedule[];
  capabilities?: { canRunDepreciation?: boolean; canDispose?: boolean };
};
const STATUSES = ["ACTIVE", "DISPOSED"];

/** What the company owns, what it is still worth in the books, and the depreciation to post. */
export function EnterpriseFinanceAssetsWorkspace({ organizationId, organizationName, definition, locale: rawLocale, canManage }: FinanceWorkspaceProps) {
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const { context } = useEnterpriseBusinessContext(organizationId);
  const register = useFinanceRegister();
  const { busy, error, setError, save } = useFinanceSaver(locale);
  const [detail, setDetail] = useState<Asset | null>(null);
  const [creating, setCreating] = useState(false);
  const [currency, setCurrency] = useState<{ id: string; label: string } | null>(null);
  const [amountsOpen, setAmountsOpen] = useState(false);
  const [decision, setDecision] = useState<FinanceDecision | null>(null);

  const base = `/api/enterprise/${organizationId}`;
  const endpoint = `${base}/asset-accounting`;
  const filters = useMemo(() => ({ dateFrom: register.from, dateTo: register.to }), [register.from, register.to]);
  const collection = useOperationalFinanceCollection<Asset>({ endpoint, page: register.page, search: register.search, status: register.view, filters, refreshKey: register.refreshKey });
  const valuationReview = Array.isArray(collection.metrics.assetValuationUnavailableScopes) && collection.metrics.assetValuationUnavailableScopes.length > 0;
  const missing = professionalErpT(locale, "common.recordUnavailable");
  const clearLink = useFinanceLink<Asset>({ params: ["assetProfileId", "asset"], entityType: "EnterpriseAssetAccountingProfile", soleKind: true, load: (id) => fetchOperationalFinanceRecord<Asset>(endpoint, id), onFound: setDetail, onMissing: (cause) => setError(cause ? safeFinanceError(cause, missing, locale) : missing) });
  const closeDetail = () => { setDetail(null); clearLink(); };

  /** A value the ledger does not prove is said to be checked, never shown as zero. */
  const amount = (item: Asset, key: "originalCost" | "residualValue" | "accumulatedDepreciation" | "netBookValue") => item[key] == null || !item.currencyCode ? t("toVerify") : formatAnalyticsAmount({ amount: String(item[key]), currencyCode: item.currencyCode }, locale, "symbol");
  const nameOf = (item: Asset) => item.asset?.name || item.asset?.code || t("fixedAsset");
  const plan = (item: Asset) => `${financeEnumLabel(item.depreciationMethod || "STRAIGHT_LINE", locale)} · ${item.usefulLifeMonths || 0} ${t("months")}`;

  function capitalize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || "");
    void save(() => financeMutation(endpoint, {
      assetId: text("assetId"), capitalizationSourceType: "OPERATIONAL_ASSET", currencyCode: text("currencyCode"), originalCost: text("originalCost") || "0", residualValue: text("residualValue") || "0",
      usefulLifeMonths: Number(form.get("usefulLifeMonths") || 60), inServiceDate: text("inServiceDate"), assetAccountId: text("assetAccountId"), accumulatedDepreciationAccountId: text("accumulatedDepreciationAccountId"), depreciationExpenseAccountId: text("depreciationExpenseAccountId"),
    }), () => { setCreating(false); register.refresh(); return t("assetCapitalized"); }, t("accountingActionFailed"));
  }
  const runDepreciation = () => { setError(""); setDecision({
    title: t("runDepreciationTitle"), confirmLabel: t("post"), consequence: t("runDepreciationHelp"),
    fields: <Field label={t("depreciationThrough")}><Input name="throughDate" type="date" defaultValue={context?.businessDate || ""} required /></Field>,
    submit: (form) => save(() => financeMutation(`${base}/asset-depreciation/run`, { throughDate: String(form.get("throughDate") || "") }) as Promise<{ postedCount?: number }>, (result) => { setDecision(null); register.refresh(); return t(result?.postedCount === 0 ? "nothingToDepreciate" : "depreciationDone"); }, t("accountingActionFailed")),
  }); };

  const actionsFor = (item: Asset): BusinessContextAction[] => [{ id: "open", label: t("openRecord"), icon: Eye, onSelect: () => { setError(""); setDetail(item); } }];
  const standing = (item: Asset, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={amount(item, "netBookValue")}>{item.status !== "ACTIVE" ? <StatusBadge tone={financeStatusTone(item.status)}>{financeStatusLabel(item.status, locale)}</StatusBadge> : null}</RegisterStanding>;
  const columns: FinanceExportColumn[] = [
    { key: "code", labelFr: "Code", labelEn: "Code", get: (row) => String((row as Asset).asset?.code || "") },
    { key: "name", labelFr: "Immobilisation", labelEn: "Asset", get: (row) => nameOf(row as Asset) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(String(row.status || ""), locale) },
    { key: "date", labelFr: "Mise en service", labelEn: "In service", get: (row) => financeDate(row.inServiceDate, locale) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode || "") },
    { key: "originalCost", labelFr: "Coût d’acquisition", labelEn: "Acquisition cost", get: (row) => String(row.originalCost ?? t("toVerify")) },
    { key: "accumulatedDepreciation", labelFr: "Amortissements comptabilisés", labelEn: "Posted depreciation", get: (row) => String(row.accumulatedDepreciation ?? t("toVerify")) },
    { key: "netBookValue", labelFr: "Valeur nette comptable", labelEn: "Net book value", get: (row) => String(row.netBookValue ?? t("toVerify")) },
  ];
  const title = locale === "en" ? definition.labelEn : definition.labelFr;
  const schedules = detail?.schedules || [];
  const posted = schedules.filter((schedule) => schedule.status === "POSTED").length;
  const nextSchedule = schedules.find((schedule) => !["POSTED", "CANCELLED"].includes(String(schedule.status)));

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title}
      secondaryActions={<>
        {canManage ? <Button type="button" variant="outline" disabled={busy} onClick={runDepreciation}><CalendarCheck2 aria-hidden="true" />{t("postDepreciation")}</Button> : null}
        <Button asChild variant="outline"><Link href="/enterprise-modules/FINANCE_ASSETS/disposals"><ArchiveRestore aria-hidden="true" />{t("assetDisposalsTitle")}</Link></Button>
      </>}
      primaryAction={canManage ? <Button className="min-w-11" aria-label={t("newFixedAsset")} disabled={busy} onClick={() => { setError(""); setCurrency(null); setCreating(true); }}><Plus aria-hidden="true" /><HeaderActionLabel label={t("newFixedAsset")} /></Button> : undefined} />
    {error && !(detail || creating || decision) ? <ProfessionalError message={error} notify={false} /> : null}

    <FinanceRegister<Asset> id="finance-assets-register" locale={locale} organizationName={organizationName} title={title} searchLabel={t("searchAssets")}
      endpoint={endpoint} columns={columns} register={register} collection={collection} query={{ ...filters, status: register.view }}
      quickViews={STATUSES} statuses={STATUSES} viewName={(value) => value === "ACTIVE" ? t("inUse") : t("disposedAssets")} periodName={t("inServiceDate")} onAmounts={() => setAmountsOpen(true)}
      above={valuationReview ? <p role="status" className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t("assetTotalsToVerify")}</p> : null}
      empty={{ title: t("noFixedAssetYet"), help: t("noFixedAssetYetHelp") }} nameOf={nameOf} actionsFor={actionsFor} onOpen={(item) => { setError(""); setDetail(item); }}
      row={(item) => ({
        title: nameOf(item), status: standing(item),
        meta: [item.asset?.code, item.asset?.site?.name, `${t("inServiceSince")} ${financeDate(item.inServiceDate, locale)}`].filter(Boolean).join(" · "),
        description: `${t("acquisitionCost")} ${amount(item, "originalCost")} · ${t("accumulatedDepreciation")} ${amount(item, "accumulatedDepreciation")}`,
      })} />
    <FinanceAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={locale} rows={collection.filteredTotals} />
    <ProfessionalHelp moduleCode="FINANCE_ASSETS" />

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail ? nameOf(detail) : ""} description={detail?.asset?.code} actions={[]} busy={busy} error={error} onClose={closeDetail}>
      {detail ? <>
        {standing(detail, true)}
        <RecordFacts facts={[
          { label: t("acquisitionCost"), value: amount(detail, "originalCost") }, { label: t("accumulatedDepreciation"), value: amount(detail, "accumulatedDepreciation") },
          { label: t("netBookValueLabel"), value: amount(detail, "netBookValue") }, { label: t("residualValue"), value: amount(detail, "residualValue") },
          { label: t("inServiceDate"), value: financeDate(detail.inServiceDate, locale) }, { label: t("depreciationPlan"), value: plan(detail) },
          ...(detail.asset?.serialNumber ? [{ label: t("serialNumber"), value: detail.asset.serialNumber }] : []),
          ...(schedules.length ? [{ label: t("postedPeriods"), value: `${posted} / ${detail.usefulLifeMonths || schedules.length}` }] : []),
          ...(nextSchedule ? [{ label: t("nextSchedule"), value: [financeDate(nextSchedule.scheduledDate, locale), nextSchedule.depreciationAmount != null && detail.currencyCode ? formatAnalyticsAmount({ amount: String(nextSchedule.depreciationAmount), currencyCode: detail.currencyCode }, locale, "symbol") : ""].filter(Boolean).join(" · ") }] : []),
        ]} />
        {detail.capabilities?.canDispose ? <Link href={`/enterprise-modules/FINANCE_ASSETS/disposals?dispose=${encodeURIComponent(detail.id)}`} className="inline-flex min-h-11 w-fit items-center text-body font-medium underline underline-offset-4">{t("prepareDisposalLink")}</Link> : null}
      </> : null}
    </FinanceRecordDialog>

    <FinanceFormDialog open={creating} locale={locale} title={t("newFixedAsset")} formId="finance-asset-form" submitLabel={t("save")} busy={busy} error={error} onClose={() => setCreating(false)} onSubmit={capitalize}>
      <p className="text-meta text-dtsc-muted">{t("newFixedAssetHelp")}</p>
      <ProfessionalFormSection title={t("fixedAsset")}>
        <Field label={t("fixedAsset")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ASSETS" kind="asset" name="assetId" label={t("fixedAsset")} locale={rawLocale} required disabled={busy} onOptionChange={(option) => { if (option?.currency) setCurrency({ id: option.currency, label: option.currency }); }} /></Field>
        <Field label={t("currency")}><FinanceAccountingReferenceSelect key={currency?.id || "currency"} organizationId={organizationId} moduleCode="FINANCE_ASSETS" kind="currency" name="currencyCode" label={t("currency")} locale={rawLocale} required disabled={busy} initialOption={currency} /></Field>
        <Field label={t("inServiceDate")}><Input name="inServiceDate" type="date" required disabled={busy} /></Field>
      </ProfessionalFormSection>
      <ProfessionalFormSection title={t("valueAndDuration")}>
        <Field label={t("acquisitionCost")}><Input name="originalCost" type="number" inputMode="decimal" step="0.01" min="0.01" required disabled={busy} /></Field>
        <Field label={t("residualValue")} help={t("residualValueHelp")}><Input name="residualValue" type="number" inputMode="decimal" step="0.01" min="0" defaultValue="0" required disabled={busy} /></Field>
        <Field label={t("usefulLifeMonths")}><Input name="usefulLifeMonths" type="number" inputMode="numeric" min="1" max="600" defaultValue="60" required disabled={busy} /></Field>
      </ProfessionalFormSection>
      <ProfessionalFormSection title={t("ledgerAccountsSection")}>
        <Field label={t("assetAccount")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ASSETS" kind="ledger-account" name="assetAccountId" label={t("assetAccount")} locale={rawLocale} accountType="ASSET" required disabled={busy} /></Field>
        <Field label={t("accumulatedDepreciationAccount")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ASSETS" kind="ledger-account" name="accumulatedDepreciationAccountId" label={t("accumulatedDepreciationAccount")} locale={rawLocale} accountType="ASSET" required disabled={busy} /></Field>
        <Field label={t("depreciationExpenseAccount")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ASSETS" kind="ledger-account" name="depreciationExpenseAccountId" label={t("depreciationExpenseAccount")} locale={rawLocale} accountType="EXPENSE" required disabled={busy} /></Field>
      </ProfessionalFormSection>
    </FinanceFormDialog>
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} rawLocale={rawLocale} busy={busy} error={error} onClose={() => { if (!busy) setDecision(null); }} />
  </ModuleWorkspace>;
}
