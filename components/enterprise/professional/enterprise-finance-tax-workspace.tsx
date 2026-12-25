"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Eye, Plus } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceAccountingReferenceSelect } from "@/components/enterprise/core-v2/finance-accounting-reference-select";
import type { FinanceWorkspaceProps } from "@/components/enterprise/professional/enterprise-finance-advanced-workspace";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, financeEnumLabel, financeStatusLabel, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceFormDialog, FinanceRecordDialog, FinanceRegister, useFinanceLink, useFinanceRegister, useFinanceSaver } from "@/components/enterprise/professional/finance-register";
import { FinanceTemplateImportControls } from "@/components/enterprise/professional/finance-template-import-controls";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp, ProfessionalTabs } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RegisterStanding, useAddress } from "@/components/enterprise/professional/register-parts";
import { TaxCatalogPanel } from "@/components/enterprise/professional/tax-catalog-panel";
import { TaxCountryField } from "@/components/enterprise/professional/tax-country-field";
import { TaxRulesPanel } from "@/components/enterprise/professional/tax-rules-panel";
import { fetchOperationalFinanceRecord, useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { TAX_CATEGORIES } from "@/lib/enterprise/accounting/constants";
import { taxCountryOptions } from "@/lib/enterprise/accounting/tax-jurisdictions";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type AccountName = { code: string; nameFr: string; nameEn: string } | null;
type Tax = FinanceRecord & {
  nameFr?: string; nameEn?: string; category?: string; jurisdiction?: string | null; taxTreatment?: string; autoApply?: boolean;
  sourceTemplateCode?: string | null; sourceTemplateVersion?: string | null;
  rates?: Array<{ rate: string | number; effectiveFrom: string; effectiveTo?: string | null }>;
  rules?: Array<{ isActive: boolean }>;
  payableAccount?: AccountName; recoverableAccount?: AccountName;
};
type Tab = "taxes" | "rules" | "models";
const TABS: Tab[] = ["taxes", "rules", "models"];
const TREATMENTS: Record<string, EnterpriseFinanceKey> = { STANDARD: "taxStandard", ZERO_RATED: "zeroRated", EXEMPT: "exempt", OUT_OF_SCOPE: "taxOutOfScope" };

/** People write 16 for 16 %; the books keep 0.16. The digits are moved, never rounded. */
export function percentToRate(value: string) {
  const match = value.trim().replace(",", ".").match(/^(\d{1,3})(?:\.(\d{1,4}))?$/);
  if (!match) return null;
  const digits = match[1].padStart(3, "0") + (match[2] || "");
  const rate = `${digits.slice(0, -(2 + (match[2] || "").length)) || "0"}.${digits.slice(-(2 + (match[2] || "").length))}`;
  return Number(rate) <= 1 ? String(Number(rate)) : null;
}
export const ratePercent = (rate: string | number | undefined, locale: FinanceLocale) => rate === undefined ? "—" : `${(Number(rate) * 100).toLocaleString(locale === "en" ? "en-GB" : "fr-FR", { maximumFractionDigits: 4 })} %`;

/** The taxes of the company, the rules that stack them, and the models DTSC has checked. */
export function EnterpriseFinanceTaxWorkspace({ organizationId, organizationName, definition, locale: rawLocale, canCreate, canManage }: FinanceWorkspaceProps) {
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const [searchParams, changeAddress] = useAddress();
  const asked = searchParams.get("tab") as Tab;
  const tab: Tab = TABS.includes(asked) ? asked : "taxes";
  const { context } = useEnterpriseBusinessContext(organizationId);
  const register = useFinanceRegister();
  const { busy, error, setError, save } = useFinanceSaver(locale);
  const [detail, setDetail] = useState<Tax | null>(null);
  const [creating, setCreating] = useState(false);
  const [proposing, setProposing] = useState(false);

  const endpoint = `/api/enterprise/${organizationId}/taxes`;
  const filters = useMemo(() => ({ dateFrom: register.from, dateTo: register.to }), [register.from, register.to]);
  const collection = useOperationalFinanceCollection<Tax>({ endpoint, page: register.page, search: register.search, status: register.view, filters, refreshKey: register.refreshKey });
  const missing = professionalErpT(locale, "common.recordUnavailable");
  const clearLink = useFinanceLink<Tax>({ params: ["taxId"], entityType: "EnterpriseTaxCode", load: (id) => fetchOperationalFinanceRecord<Tax>(endpoint, id), onFound: setDetail, onMissing: (cause) => setError(cause ? safeFinanceError(cause, missing, locale) : missing) });
  const closeDetail = () => { setDetail(null); clearLink(); };
  const openTab = (next: Tab) => { setError(""); changeAddress((params) => { ["taxId", "rule", "recordId", "entityType"].forEach((name) => params.delete(name)); if (next === "taxes") params.delete("tab"); else params.set("tab", next); }); };

  const countries = useMemo(() => new Map<string, string>(taxCountryOptions(locale).map((country) => [country.code, country.label])), [locale]);
  const nameOf = (item: Tax) => (locale === "en" ? item.nameEn || item.nameFr : item.nameFr || item.nameEn) || item.code || t("tax");
  const accountName = (account?: AccountName) => account ? `${account.code} · ${locale === "en" ? account.nameEn : account.nameFr}` : t("notSet");
  const country = (item: Tax) => item.jurisdiction ? countries.get(item.jurisdiction) || item.jurisdiction : "";

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || "");
    const rate = percentToRate(text("rate"));
    if (rate === null) { setError(t("taxRateInvalid")); return; }
    void save(() => financeMutation(endpoint, {
      code: text("code"), nameFr: text("nameFr"), nameEn: text("nameEn"), category: text("category") || "VAT", jurisdiction: text("jurisdiction") || undefined,
      payableAccountId: text("payableAccountId") || undefined, recoverableAccountId: text("recoverableAccountId") || undefined,
      roundingRule: "HALF_UP", taxTreatment: text("taxTreatment") || "STANDARD", autoApply: form.get("autoApply") === "on", rate, effectiveFrom: text("effectiveFrom"),
    }), () => { setCreating(false); register.refresh(); return t("taxCreated"); }, t("accountingActionFailed"));
  }

  const actionsFor = (item: Tax): BusinessContextAction[] => [{ id: "open", label: t("openRecord"), icon: Eye, onSelect: () => { setError(""); setDetail(item); } }];
  const standing = (item: Tax, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={ratePercent(item.rates?.[0]?.rate, locale)}>{item.status === "INACTIVE" ? <StatusBadge tone="neutral">{financeStatusLabel(item.status, locale)}</StatusBadge> : null}</RegisterStanding>;
  const columns: FinanceExportColumn[] = [
    { key: "code", labelFr: "Code", labelEn: "Code", get: (row) => String(row.code || "") },
    { key: "name", labelFr: "Taxe", labelEn: "Tax", get: (row) => nameOf(row as Tax) },
    { key: "category", labelFr: "Catégorie", labelEn: "Category", get: (row) => financeEnumLabel(String(row.category || ""), locale) },
    { key: "country", labelFr: "Pays", labelEn: "Country", get: (row) => country(row as Tax) },
    { key: "rate", labelFr: "Taux", labelEn: "Rate", get: (row) => ratePercent((row as Tax).rates?.[0]?.rate, locale) },
    { key: "from", labelFr: "Applicable depuis", labelEn: "Applies from", get: (row) => financeDate((row as Tax).rates?.[0]?.effectiveFrom, locale) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(String(row.status || ""), locale) },
  ];
  const title = locale === "en" ? definition.labelEn : definition.labelFr;
  const primary = !canCreate || tab === "models" ? null : tab === "rules" ? { label: t("newTaxRule"), start: () => setProposing(true) } : { label: t("newTax"), start: () => { setError(""); setCreating(true); } };

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} primaryAction={primary ? <Button className="min-w-11" disabled={busy} onClick={primary.start}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{primary.label}</span></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={openTab} items={[{ id: "taxes", label: t("taxesTab") }, { id: "rules", label: t("taxRulesTab") }, { id: "models", label: t("taxModelsTab") }]} label={t("financeModuleViews")} />
    {error && !(detail || creating) ? <ProfessionalError message={error} notify={false} /> : null}

    {tab === "taxes" ? <>
      <FinanceRegister<Tax> id="finance-tax-register" locale={locale} organizationName={organizationName} title={title} searchLabel={t("searchTaxes")}
        endpoint={endpoint} columns={columns} register={register} collection={collection} query={{ ...filters, status: register.view }}
        quickViews={["ACTIVE", "INACTIVE"]} statuses={["ACTIVE", "INACTIVE"]} viewName={(value) => t(value === "ACTIVE" ? "taxesActive" : "taxesInactive")} periodName={t("createdOnPeriod")}
        empty={{ title: t("noTaxYet"), help: t("noTaxYetHelp") }} nameOf={nameOf} actionsFor={actionsFor} onOpen={(item) => { setError(""); setDetail(item); }}
        row={(item) => ({ title: nameOf(item), status: standing(item), meta: [item.code, financeEnumLabel(item.category || "", locale), country(item)].filter(Boolean).join(" · "), description: item.autoApply ? t("taxAppliedAutomatically") : t("taxAppliedByHand") })} />
      <FinanceTemplateImportControls kind="tax" organizationId={organizationId} organizationName={organizationName} locale={locale} canImport={canCreate} onImported={() => register.refresh()} />
    </> : null}
    {tab === "rules" ? <TaxRulesPanel organizationId={organizationId} locale={locale} canCreate={canCreate} canManage={canManage} proposing={proposing} onProposed={() => setProposing(false)} onChanged={() => register.refresh()} /> : null}
    {tab === "models" ? <TaxCatalogPanel organizationId={organizationId} locale={locale} canCreate={canCreate} onAdopted={() => register.refresh()} /> : null}
    <ProfessionalHelp moduleCode="FINANCE_TAX" />

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail ? nameOf(detail) : ""} description={detail?.code} actions={[]} busy={busy} error={error} onClose={closeDetail}>
      {detail ? <>
        {standing(detail, true)}
        <RecordFacts facts={[
          { label: t("category"), value: financeEnumLabel(detail.category || "", locale) }, { label: t("taxCountry"), value: country(detail) || "—" },
          { label: t("effectiveFrom"), value: financeDate(detail.rates?.[0]?.effectiveFrom, locale) }, { label: t("taxTreatment"), value: t(TREATMENTS[detail.taxTreatment || "STANDARD"] || "taxStandard") },
          { label: t("payableAccount"), value: accountName(detail.payableAccount) }, { label: t("recoverableAccount"), value: accountName(detail.recoverableAccount) },
          { label: t("taxApplication"), value: detail.autoApply ? t("taxAppliedAutomatically") : t("taxAppliedByHand") }, { label: t("activeTaxRules"), value: String(detail.rules?.filter((rule) => rule.isActive).length || 0) },
          { label: t("origin"), value: detail.sourceTemplateCode ? t("dtscModel") : t("companyConfiguration") },
        ]} />
        {(detail.rates?.length || 0) > 1 ? <section aria-label={t("formerRates")} className="min-w-0"><h3 className="text-heading text-dtsc-ink">{t("formerRates")}</h3>
          <ul className="mt-2 divide-y divide-dtsc-border border-y border-dtsc-border">{detail.rates?.slice(1).map((rate) => <li key={rate.effectiveFrom} className="flex flex-wrap justify-between gap-x-4 py-2 text-body text-dtsc-ink"><span>{financeDate(rate.effectiveFrom, locale)}{rate.effectiveTo ? ` → ${financeDate(rate.effectiveTo, locale)}` : ""}</span><span className="tabular-nums">{ratePercent(rate.rate, locale)}</span></li>)}</ul></section> : null}
      </> : null}
    </FinanceRecordDialog>

    <FinanceFormDialog open={creating} locale={locale} title={t("newTax")} formId="finance-tax-form" submitLabel={t("save")} busy={busy} error={error} onClose={() => setCreating(false)} onSubmit={create}>
      <ProfessionalFormSection title={t("tax")}>
        <Field label={t("code")}><Input name="code" maxLength={40} required disabled={busy} autoCapitalize="characters" /></Field>
        <Field label={t("category")}><NativeSelect name="category" defaultValue="VAT" required disabled={busy} items={TAX_CATEGORIES.filter((code) => code !== "EXEMPT" && code !== "ZERO_RATED").map((id) => ({ id, label: financeEnumLabel(id, locale) }))} /></Field>
        <Field label={t("frenchLabel")}><Input name="nameFr" minLength={2} maxLength={160} required disabled={busy} /></Field>
        <Field label={t("englishLabel")}><Input name="nameEn" minLength={2} maxLength={160} required disabled={busy} /></Field>
      </ProfessionalFormSection>
      <ProfessionalFormSection title={t("rate")}>
        <Field label={t("ratePercentLabel")} help={t("ratePercentHelp")}><Input name="rate" inputMode="decimal" placeholder="16" required disabled={busy} /></Field>
        <Field label={t("effectiveFrom")}><Input name="effectiveFrom" type="date" defaultValue={context?.businessDate || ""} required disabled={busy} /></Field>
        <Field label={t("taxTreatment")}><NativeSelect name="taxTreatment" defaultValue="STANDARD" required disabled={busy} items={Object.entries(TREATMENTS).map(([id, key]) => ({ id, label: t(key) }))} /></Field>
        <TaxCountryField organizationId={organizationId} locale={locale} disabled={busy} />
      </ProfessionalFormSection>
      <ProfessionalFormSection title={t("ledgerAccountsSection")}>
        <Field label={t("payableAccount")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TAX" kind="ledger-account" name="payableAccountId" label={t("payableAccount")} locale={rawLocale} disabled={busy} /></Field>
        <Field label={t("recoverableAccount")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TAX" kind="ledger-account" name="recoverableAccountId" label={t("recoverableAccount")} locale={rawLocale} disabled={busy} /></Field>
      </ProfessionalFormSection>
      <label className="flex min-h-11 min-w-0 items-start gap-3 text-body text-dtsc-ink"><input type="checkbox" name="autoApply" className="mt-0.5 h-5 w-5 shrink-0" disabled={busy} /><span>{t("taxAutoApplyChoice")}</span></label>
    </FinanceFormDialog>
  </ModuleWorkspace>;
}
