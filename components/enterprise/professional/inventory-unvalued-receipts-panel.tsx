"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BadgeDollarSign } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceFormDialog, FinanceRegister, useFinanceRegister, useFinanceSaver } from "@/components/enterprise/professional/finance-register";
import { ProfessionalFormSection } from "@/components/enterprise/professional/professional-erp-ui";
import { useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Input } from "@/components/ui/input";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { inventoryQuantityExportValue } from "@/lib/enterprise/inventory/quantity-display";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Receipt = FinanceRecord & { inventoryItemName: string; inventoryItemCode: string | null; warehouseName: string; quantity: string; occurredAt: string };
type Props = { organizationId: string; organizationName: string; locale: FinanceLocale; canManage: boolean; onPosted: () => Promise<void> | void };
const NO_FILTERS = {};

/** Controlled, human-verified valuation of EXISTING stock movements. This
 * never creates a second stock receipt or assumes a made-up acquisition cost. */
export function InventoryUnvaluedReceiptsPanel({ organizationId, organizationName, locale, canManage, onPosted }: Props) {
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const { context } = useEnterpriseBusinessContext(organizationId);
  const register = useFinanceRegister();
  const { busy, error, setError, save } = useFinanceSaver(locale);
  const [selected, setSelected] = useState<Receipt | null>(null);
  const [costMode, setCostMode] = useState("unit");
  const [cost, setCost] = useState("");
  const [currencyCode, setCurrencyCode] = useState("");
  const [evidenceChecked, setEvidenceChecked] = useState(false);
  const endpoint = `/api/enterprise/${organizationId}/inventory-unvalued-receipts`;
  const collection = useOperationalFinanceCollection<Receipt>({ endpoint, page: register.page, search: register.search, filters: NO_FILTERS, refreshKey: register.refreshKey });
  useEffect(() => { if (context?.functionalCurrencyCode && !currencyCode) setCurrencyCode(context.functionalCurrencyCode); }, [context?.functionalCurrencyCode, currencyCode]);

  const choose = (item: Receipt) => { if (!canManage) return; setSelected(item); setCostMode("unit"); setCost(""); setEvidenceChecked(false); setError(""); };
  const nameOf = (item: Receipt) => item.inventoryItemName;
  const actionsFor = (item: Receipt): BusinessContextAction[] => canManage ? [{ id: "value", label: t("inventoryUnvaluedEnterCost"), icon: BadgeDollarSign, onSelect: () => choose(item) }] : [];
  const currency = currencyCode.trim().toUpperCase();
  const ready = evidenceChecked && Number(cost) > 0 && /^[A-Z]{3}$/.test(currency);

  function valueReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !canManage || !ready) return;
    void save(() => financeMutation(`/api/enterprise/${organizationId}/stock-movements/${encodeURIComponent(selected.id)}/value-receipt`, { ...(costMode === "total" ? { totalCost: cost.trim() } : { unitCost: cost.trim() }), currencyCode: currency }),
      () => { setSelected(null); register.refresh(); void onPosted(); return t("inventoryUnvaluedPostedSuccess"); }, t("inventoryUnvaluedPostFailed"));
  }
  const columns: FinanceExportColumn[] = [
    { key: "code", labelFr: "Code", labelEn: "Code", get: (row) => String(row.inventoryItemCode || "") },
    { key: "name", labelFr: "Article", labelEn: "Item", get: (row) => String(row.inventoryItemName || "") },
    { key: "warehouse", labelFr: "Dépôt", labelEn: "Warehouse", get: (row) => String(row.warehouseName || "") },
    { key: "quantity", labelFr: "Quantité", labelEn: "Quantity", get: (row) => inventoryQuantityExportValue(String(row.quantity ?? "")) },
    { key: "date", labelFr: "Entrée le", labelEn: "Received on", get: (row) => financeDate(row.occurredAt, locale) },
  ];

  return <>
    <FinanceRegister<Receipt> id="finance-unvalued-receipts" locale={locale} organizationName={organizationName} title={t("inventoryUnvaluedTitle")} searchLabel={t("inventoryUnvaluedSearch")}
      endpoint={endpoint} columns={columns} register={register} collection={collection} query={NO_FILTERS} quickViews={[]} statuses={[]} viewName={(value) => value} periodName={null}
      empty={{ title: t("nothingToValue"), help: t("nothingToValueHelp") }} nameOf={nameOf} actionsFor={actionsFor} onOpen={canManage ? choose : undefined}
      row={(item) => ({ title: nameOf(item), meta: [item.inventoryItemCode, item.warehouseName, financeDate(item.occurredAt, locale)].filter(Boolean).join(" · "), description: `${t("quantity")} ${item.quantity}` })} />
    <p className="text-meta text-dtsc-muted">{t("inventoryUnvaluedDescription")}</p>
    <FinanceFormDialog open={Boolean(selected) && canManage} locale={locale} title={selected ? nameOf(selected) : ""} formId="finance-value-receipt" submitLabel={t("inventoryUnvaluedPost")} busy={busy} error={error} disabled={!ready} className="max-w-2xl" onClose={() => setSelected(null)} onSubmit={valueReceipt}>
      <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t("inventoryUnvaluedProofRequired")}</p>
      <ProfessionalFormSection title={t("inventoryUnvaluedEnterCost")}>
        <Field label={t("inventoryUnvaluedCostBasis")}><NativeSelect name="costMode" value={costMode} onChange={(value) => { setCostMode(value || "unit"); setCost(""); }} disabled={busy} required items={[{ id: "unit", label: t("inventoryUnvaluedUnitCost") }, { id: "total", label: t("inventoryUnvaluedTotalCost") }]} /></Field>
        <Field label={t(costMode === "total" ? "inventoryUnvaluedTotalCost" : "inventoryUnvaluedUnitCost")}><Input type="number" inputMode="decimal" min="0.000001" max={costMode === "total" ? "99999999999999.999999" : undefined} step="0.000001" required value={cost} onChange={(event) => setCost(event.target.value)} disabled={busy} /></Field>
        <Field label={t("currency")}><Input maxLength={3} minLength={3} pattern="[A-Za-z]{3}" required value={currencyCode} onChange={(event) => setCurrencyCode(event.target.value.toUpperCase())} disabled={busy} /></Field>
      </ProfessionalFormSection>
      {selected && costMode === "unit" && Number(cost) > 0 ? <p className="text-body font-semibold tabular-nums text-dtsc-ink">{t("inventoryUnvaluedEstimatedTotal")} : {(Number(cost) * Number(selected.quantity)).toLocaleString(locale === "fr" ? "fr-FR" : "en-US", { maximumFractionDigits: 6 })} {currency}</p> : null}
      <label className="flex min-h-11 min-w-0 items-start gap-3 text-body text-dtsc-ink"><input type="checkbox" checked={evidenceChecked} onChange={(event) => setEvidenceChecked(event.target.checked)} required disabled={busy} className="mt-0.5 h-5 w-5 shrink-0" /><span>{t("inventoryUnvaluedAttestation")}</span></label>
    </FinanceFormDialog>
  </>;
}
