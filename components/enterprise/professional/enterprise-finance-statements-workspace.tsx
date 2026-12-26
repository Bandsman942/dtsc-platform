"use client";

import { useMemo, useState, type FormEvent } from "react";
import { BadgeCheck, Eye, FilePlus2 } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceAccountingReferenceSelect } from "@/components/enterprise/core-v2/finance-accounting-reference-select";
import type { FinanceWorkspaceProps } from "@/components/enterprise/professional/enterprise-finance-advanced-workspace";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, financeEnumLabel, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceDecisionDialog, FinanceFormDialog, FinanceRegister, useFinanceLink, useFinanceRegister, useFinanceSaver, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp } from "@/components/enterprise/professional/professional-erp-ui";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { fetchOperationalFinanceRecord, useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { FinancialStatementReportDialog } from "@/components/reports/financial-statement-report-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Statement = FinanceRecord & { statementType?: string; periodStart?: string; periodEnd?: string; generatedAt?: string; publishedAt?: string | null; generatedByName?: string | null };
const TYPES = ["TRIAL_BALANCE", "GENERAL_LEDGER", "JOURNALS", "INCOME_STATEMENT", "BALANCE_SHEET", "CASH_FLOW", "ASSET_REGISTER"];
const LISTED_TYPES = [...TYPES, "INVENTORY_VALUATION"];

/** Every statement drawn from the books: a preview can be made again, a published version never changes. */
export function EnterpriseFinanceStatementsWorkspace({ organizationId, organizationName, organizationLogoUrl, definition, locale: rawLocale, canCreate, canManage }: FinanceWorkspaceProps) {
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const { context } = useEnterpriseBusinessContext(organizationId);
  const register = useFinanceRegister();
  const { busy, error, setError, save } = useFinanceSaver(locale);
  const [type, setType] = useState("");
  const [reading, setReading] = useState<Statement | null>(null);
  const [creating, setCreating] = useState(false);
  const [decision, setDecision] = useState<FinanceDecision | null>(null);

  const endpoint = `/api/enterprise/${organizationId}/financial-statements`;
  const filters = useMemo(() => ({ statementType: type, dateFrom: register.from, dateTo: register.to }), [register.from, register.to, type]);
  const collection = useOperationalFinanceCollection<Statement>({ endpoint, page: register.page, search: register.search, status: register.view, filters, refreshKey: register.refreshKey });
  const missing = professionalErpT(locale, "common.recordUnavailable");
  const clearLink = useFinanceLink<Statement>({ params: ["statement", "statementId"], entityType: "EnterpriseFinancialStatementSnapshot", soleKind: true, load: (id) => fetchOperationalFinanceRecord<Statement>(endpoint, id), onFound: setReading, onMissing: (cause) => setError(cause ? safeFinanceError(cause, missing, locale) : missing) });

  const typeName = (value?: string) => financeEnumLabel(value || "", locale);
  const dates = (item: Statement) => `${financeDate(item.periodStart, locale)} → ${financeDate(item.periodEnd, locale)}`;
  const generate = (input: Record<string, unknown>, publish: boolean) => save(() => financeMutation(endpoint, { ...input, publish }) as Promise<{ statement?: Statement }>, (result) => {
    setCreating(false); setDecision(null); register.refresh();
    if (result?.statement?.id) setReading({ ...result.statement });
    return t(publish ? "statementNowPublished" : "financialPreviewGenerated");
  }, t("accountingActionFailed"));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || "");
    void generate({ statementType: text("statementType"), periodStart: text("periodStart"), periodEnd: text("periodEnd"), currencyCode: text("currencyCode") }, false);
  }
  /** Publishing draws the same statement again from the books of today, then freezes it. */
  const publish = (item: Statement) => { setReading(null); clearLink(); setError(""); setDecision({
    title: `${t("publish")} · ${typeName(item.statementType)}`, description: dates(item), confirmLabel: t("publish"), consequence: t("publishStatementHelp"),
    submit: () => generate({ statementType: item.statementType, periodStart: String(item.periodStart).slice(0, 10), periodEnd: String(item.periodEnd).slice(0, 10), currencyCode: item.currencyCode }, true),
  }); };
  const actionsFor = (item: Statement): BusinessContextAction[] => [
    { id: "open", label: t("readStatement"), icon: Eye, onSelect: () => { setError(""); setReading(item); } },
    ...(canManage && item.status === "GENERATED" && item.statementType !== "INVENTORY_VALUATION" ? [{ id: "publish", label: t("publish"), icon: BadgeCheck, onSelect: () => publish(item) }] : []),
  ];
  const viewName = (value: string) => value === "GENERATED" ? t("previews") : value === "PUBLISHED" ? t("publishedVersions") : value;
  const columns: FinanceExportColumn[] = [
    { key: "statement", labelFr: "État", labelEn: "Statement", get: (row) => typeName(String(row.statementType || "")) },
    { key: "start", labelFr: "Début", labelEn: "Start", get: (row) => financeDate(row.periodStart, locale) },
    { key: "end", labelFr: "Fin", labelEn: "End", get: (row) => financeDate(row.periodEnd, locale) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode || "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(String(row.status || ""), locale) },
    { key: "generated", labelFr: "Généré le", labelEn: "Generated on", get: (row) => financeDate(row.generatedAt, locale) },
    { key: "by", labelFr: "Généré par", labelEn: "Generated by", get: (row) => String(row.generatedByName || "") },
  ];
  const title = locale === "en" ? definition.labelEn : definition.labelFr;
  const today = context?.businessDate || "";

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} primaryAction={canCreate ? <Button className="min-w-11" disabled={busy} onClick={() => { setError(""); setCreating(true); }}><FilePlus2 aria-hidden="true" /><span className="max-[374px]:sr-only">{t("newStatement")}</span></Button> : undefined} />
    {error && !(creating || decision) ? <ProfessionalError message={error} notify={false} /> : null}

    <FinanceRegister<Statement> id="finance-statements-register" locale={locale} organizationName={organizationName} title={title} searchLabel={t("searchStatements")}
      endpoint={endpoint} columns={columns} register={register} collection={collection} query={{ ...filters, status: register.view }}
      quickViews={["PUBLISHED", "GENERATED"]} statuses={["PUBLISHED", "GENERATED"]} viewName={viewName} periodName={t("coveredPeriod")}
      applied={type ? [{ key: "type", label: typeName(type), onRemove: () => { setType(""); register.setPage(1); } }] : []} onResetFilters={() => setType("")}
      extraReportFilters={type ? [{ label: t("statement"), value: typeName(type) }] : []}
      filters={<Field label={t("statement")}><NativeSelect value={type} onChange={(value) => { setType(value); register.setPage(1); }} items={[{ id: "", label: t("allFinancialStatements") }, ...LISTED_TYPES.map((id) => ({ id, label: typeName(id) }))]} /></Field>}
      empty={{ title: t("noFinancialStatementYet"), help: t("noFinancialStatementYetHelp") }} nameOf={(item) => typeName(item.statementType)} actionsFor={actionsFor} onOpen={(item) => { setError(""); setReading(item); }}
      row={(item) => ({
        title: typeName(item.statementType), status: <RegisterStanding><StatusBadge tone={item.status === "PUBLISHED" ? "success" : financeStatusTone(item.status)}>{item.status === "PUBLISHED" ? t("published") : t("previewStatus")}</StatusBadge></RegisterStanding>,
        meta: [dates(item), item.currencyCode].filter(Boolean).join(" · "),
        description: [item.publishedAt ? `${t("publishedOn")} ${financeDate(item.publishedAt, locale)}` : `${t("generatedOn")} ${financeDate(item.generatedAt, locale)}`, item.generatedByName].filter(Boolean).join(" · "),
      })} />
    <ProfessionalHelp moduleCode="FINANCE_STATEMENTS" />

    <FinancialStatementReportDialog key={reading?.id || "none"} open={Boolean(reading)} onClose={() => { setReading(null); clearLink(); }} organizationId={organizationId} organizationName={organizationName} organizationLogoUrl={organizationLogoUrl} statementId={reading?.id || ""} locale={rawLocale}
      action={reading && canManage && reading.status === "GENERATED" && reading.statementType !== "INVENTORY_VALUATION" ? <Button type="button" onClick={() => publish(reading)}><BadgeCheck aria-hidden="true" />{t("publish")}</Button> : undefined} />
    <FinanceFormDialog open={creating} locale={locale} title={t("newStatement")} formId="finance-statement-form" submitLabel={t("generatePreview")} busy={busy} error={error} className="max-w-3xl" onClose={() => setCreating(false)} onSubmit={submit}>
      <p className="text-meta text-dtsc-muted">{t("newStatementHelp")}</p>
      <ProfessionalFormSection title={t("statement")}>
        <Field label={t("statement")}><NativeSelect name="statementType" defaultValue="TRIAL_BALANCE" required disabled={busy} items={TYPES.map((id) => ({ id, label: typeName(id) }))} /></Field>
        <Field label={t("currency")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_STATEMENTS" kind="currency" name="currencyCode" label={t("currency")} locale={rawLocale} required disabled={busy} initialOption={context?.functionalCurrencyCode ? { id: context.functionalCurrencyCode, label: context.functionalCurrencyCode } : null} key={context?.functionalCurrencyCode || "currency"} /></Field>
        <Field label={t("start")}><Input name="periodStart" type="date" defaultValue={today ? `${today.slice(0, 7)}-01` : ""} required disabled={busy} /></Field>
        <Field label={t("end")}><Input name="periodEnd" type="date" defaultValue={today} required disabled={busy} /></Field>
      </ProfessionalFormSection>
    </FinanceFormDialog>
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} rawLocale={rawLocale} busy={busy} error={error} onClose={() => { if (!busy) setDecision(null); }} />
  </ModuleWorkspace>;
}
