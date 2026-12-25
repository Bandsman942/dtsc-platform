"use client";

import { useMemo, useState } from "react";
import { BadgeCheck, Eye } from "lucide-react";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import type { FinanceWorkspaceProps } from "@/components/enterprise/professional/enterprise-finance-advanced-workspace";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeMoney, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceDecisionDialog, FinanceRecordDialog, FinanceRegister, useFinanceRegister, useFinanceSaver, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { InventoryUnvaluedReceiptsPanel } from "@/components/enterprise/professional/inventory-unvalued-receipts-panel";
import { ProfessionalHelp, ProfessionalTabs } from "@/components/enterprise/professional/professional-erp-ui";
import { knownTotal, RecordFacts, RegisterStanding, useAddress } from "@/components/enterprise/professional/register-parts";
import { useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { inventoryQuantityExportValue } from "@/lib/enterprise/inventory/quantity-display";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Valued = FinanceRecord & {
  inventoryItemName?: string; inventoryItemCode?: string | null; inventoryItemSku?: string | null; warehouseId?: string | null; warehouseName?: string;
  quantity?: string; quantityUnit?: string | null; quantityPrecisionMismatch?: boolean; value?: string; weightedAverageUnitCost?: string;
};
type Tab = "stock" | "unvalued";
const NO_FILTERS = {};

/** What the stock is worth at its average cost, and the receipts that still wait for theirs. */
export function EnterpriseFinanceInventoryWorkspace({ organizationId, organizationName, definition, locale: rawLocale, canManage }: Omit<FinanceWorkspaceProps, "organizationLogoUrl">) {
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const [address, changeAddress] = useAddress();
  const tab: Tab = address.get("tab") === "unvalued" ? "unvalued" : "stock";
  const { context } = useEnterpriseBusinessContext(organizationId);
  const register = useFinanceRegister();
  const { busy, error, setError, save } = useFinanceSaver(locale);
  const [detail, setDetail] = useState<Valued | null>(null);
  const [decision, setDecision] = useState<FinanceDecision | null>(null);
  const endpoint = `/api/enterprise/${organizationId}/inventory-valuation`;
  const collection = useOperationalFinanceCollection<Valued>({ endpoint, page: register.page, search: register.search, filters: NO_FILTERS, refreshKey: register.refreshKey });
  const totals = useMemo(() => (collection.filteredTotals as unknown as Array<{ currencyCode: string; value: string }>).filter((row) => row.value !== undefined), [collection.filteredTotals]);
  const shownTotals = knownTotal(collection, totals);

  const nameOf = (item: Valued) => item.inventoryItemName || item.inventoryItemCode || t("stockItem");
  const quantity = (item: Valued) => [item.quantity, item.quantityUnit].filter(Boolean).join(" ");
  const openTab = (next: Tab) => changeAddress((params) => { if (next === "stock") params.delete("tab"); else params.set("tab", next); });
  const actionsFor = (item: Valued): BusinessContextAction[] => [{ id: "open", label: t("openRecord"), icon: Eye, onSelect: () => setDetail(item) }];
  const columns: FinanceExportColumn[] = [
    { key: "code", labelFr: "Code", labelEn: "Code", get: (row) => String(row.inventoryItemCode || "") },
    { key: "name", labelFr: "Article", labelEn: "Item", get: (row) => String(row.inventoryItemName || "") },
    { key: "warehouse", labelFr: "Dépôt", labelEn: "Warehouse", get: (row) => String(row.warehouseName || "") },
    { key: "quantity", labelFr: "Quantité", labelEn: "Quantity", get: (row) => inventoryQuantityExportValue(String(row.quantity ?? "")) },
    { key: "unit", labelFr: "Unité", labelEn: "Unit", get: (row) => String(row.quantityUnit || "") },
    { key: "average", labelFr: "Coût moyen unitaire", labelEn: "Average unit cost", get: (row) => String(row.weightedAverageUnitCost || "") },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode || "") },
    { key: "value", labelFr: "Valeur", labelEn: "Value", get: (row) => String(row.value || "") },
  ];
  const publish = () => { setError(""); setDecision({
    title: t("publishValuation"), confirmLabel: t("publish"), consequence: t("publishValuationHelp"),
    fields: <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      <Field label={t("start")}><Input name="periodStart" type="date" defaultValue={context?.businessDate ? `${context.businessDate.slice(0, 7)}-01` : ""} required /></Field>
      <Field label={t("end")}><Input name="periodEnd" type="date" defaultValue={context?.businessDate || ""} required /></Field>
      <Field label={t("currency")}><Input name="currencyCode" defaultValue={context?.functionalCurrencyCode || ""} minLength={3} maxLength={3} pattern="[A-Za-z]{3}" autoCapitalize="characters" required /></Field>
    </div>,
    submit: (form) => save(() => financeMutation(`/api/enterprise/${organizationId}/financial-statements`, { statementType: "INVENTORY_VALUATION", periodStart: String(form.get("periodStart") || ""), periodEnd: String(form.get("periodEnd") || ""), currencyCode: String(form.get("currencyCode") || "").toUpperCase(), publish: true }),
      () => { setDecision(null); return t("valuationNowPublished"); }, t("accountingActionFailed")),
  }); };
  const title = locale === "en" ? definition.labelEn : definition.labelFr;

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} primaryAction={canManage && tab === "stock" ? <Button className="min-w-11" disabled={busy} onClick={publish}><BadgeCheck aria-hidden="true" /><span className="max-[374px]:sr-only">{t("publishValuationShort")}</span></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={openTab} items={[{ id: "stock", label: t("valuedStock") }, { id: "unvalued", label: t("receiptsToValue") }]} label={t("financeModuleViews")} />

    {tab === "stock" ? <>
      <FinanceRegister<Valued> id="finance-inventory-register" locale={locale} organizationName={organizationName} title={title} searchLabel={t("searchStockItems")}
        endpoint={endpoint} columns={columns} register={register} collection={collection} query={NO_FILTERS} quickViews={[]} statuses={[]} viewName={(value) => value} periodName={null}
        above={shownTotals?.length ? <ul aria-label={t("stockValue")} className="grid min-w-0 gap-0.5 text-body text-dtsc-muted">{shownTotals.map((row) => <li key={row.currencyCode} className="min-w-0 [overflow-wrap:anywhere]"><span className="font-semibold tabular-nums text-dtsc-ink">{financeMoney(row.value, row.currencyCode, locale)}</span> {t("stockValue")}</li>)}</ul> : null}
        empty={{ title: t("noValuedStockYet"), help: t("noValuedStockYetHelp") }} nameOf={nameOf} actionsFor={actionsFor} onOpen={setDetail}
        row={(item) => ({ title: nameOf(item), status: <RegisterStanding amount={financeMoney(item.value, item.currencyCode, locale)}>{item.quantityPrecisionMismatch ? <StatusBadge tone="warning">{t("toVerify")}</StatusBadge> : null}</RegisterStanding>,
          meta: [item.inventoryItemCode, item.warehouseName].filter(Boolean).join(" · "), description: `${quantity(item)} × ${financeMoney(item.weightedAverageUnitCost, item.currencyCode, locale)}` })} />
      <p className="text-meta text-dtsc-muted">{t("inventoryLiveShort")}</p>
    </> : <InventoryUnvaluedReceiptsPanel organizationId={organizationId} organizationName={organizationName} locale={locale} canManage={canManage} onPosted={() => register.refresh()} />}
    <ProfessionalHelp moduleCode="FINANCE_INVENTORY" />

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail ? nameOf(detail) : ""} description={detail?.inventoryItemCode || undefined} actions={[]} busy={false} error="" onClose={() => setDetail(null)}>
      {detail ? <>
        <RegisterStanding inRecord amount={financeMoney(detail.value, detail.currencyCode, locale)} />
        {detail.quantityPrecisionMismatch ? <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t("quantityToVerify")}</p> : null}
        <RecordFacts facts={[
          { label: t("warehouseLabel"), value: detail.warehouseName || "—" }, { label: t("quantity"), value: quantity(detail) },
          { label: t("averageUnitCost"), value: financeMoney(detail.weightedAverageUnitCost, detail.currencyCode, locale) }, ...(detail.inventoryItemSku ? [{ label: "SKU", value: detail.inventoryItemSku }] : []),
        ]} />
      </> : null}
    </FinanceRecordDialog>
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} rawLocale={rawLocale} busy={busy} error={error} onClose={() => { if (!busy) setDecision(null); }} />
  </ModuleWorkspace>;
}
