"use client";

import { inventoryQuantityStep, isInventoryQuantityInputValid, localizeInventoryQuantity, projectInventoryQuantityInput } from "@/lib/enterprise/inventory/quantity-display";
import type { MonetaryScopes } from "@/lib/enterprise/common/analytics";

import { useEffect, useState, type FormEvent } from "react";
import { Boxes, CalendarX, CheckCircle2, Coins, Eye, PackageCheck, Plus, Printer, Send, ShoppingCart, XCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { currencyChoices, Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { OrderBatchReservationsDialog, orderBatchCopy } from "@/components/enterprise/professional/order-batch-reservations-dialog";
import { commercialHotfixCopy } from "@/components/enterprise/professional/commercial-hotfix-copy";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { SalesAmountsDialog } from "@/components/enterprise/professional/sales-amounts-dialog";
import {
  ProfessionalError,
  ProfessionalFormSection,
  ProfessionalHelp,
  ProfessionalLoading,
  ProfessionalSearch,
  ProfessionalTabs,
  professionalMutation,
  useProfessionalCollection,
} from "@/components/enterprise/professional/professional-erp-ui";
import { useAddressedRecord } from "@/components/enterprise/professional/register-parts";
import {
  professionalErpDate,
  professionalErpEnumLabel,
  professionalErpMoney,
  professionalErpT,
  useProfessionalErpLocale,
} from "@/components/enterprise/professional/professional-erp-i18n";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleHeader, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";
import { orderDeliveryIsLate, quoteValidityIsOver } from "@/lib/enterprise/crm-sales/deadlines";
import { estimateQuote } from "@/lib/enterprise/crm-sales/quote-estimate";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

type SalesUnitOption = {
  sourceUnitId: string;
  sourceCode: string;
  sourceName?: string;
  sourceScale: number;
  targetCode: string;
  targetScale: number;
  factor: string;
  version: number;
};
type QuoteLine = {
  id: string;
  catalogItemId: string;
  description: string;
  quantity: string;
  salesUnit?: SalesUnitOption;
  unitPrice: string;
  discountRate: string;
  taxRate: string;
};

type BusinessPartySummary = { id: string; code?: string; legalName: string; displayName: string | null };

type Quote = {
  id: string;
  reference: string;
  title: string;
  description: string | null;
  businessPartyId: string;
  businessParty: BusinessPartySummary | null;
  status: string;
  currency: string;
  subtotalAmount: string | number;
  discountAmount: string | number;
  taxAmount: string | number;
  createdAt: string;
  terms: string | null;
  totalAmount: string | number;
  validUntil: string | null;
  revision: number;
  items: Array<{ id: string; description: string; quantity: string | number; unitConversionJson?: SalesUnitOption | null; unitPrice: string | number; discountAmount: string | number; taxAmount: string | number; lineTotal: string | number }>;
};

type SalesOrder = {
  id: string;
  reference: string;
  title: string;
  status: string;
  businessPartyId: string;
  businessParty: BusinessPartySummary | null;
  currency: string;
  totalAmount: string | number;
  expectedFulfillmentAt: string | null;
  quoteId: string | null;
  createdAt: string;
  subtotalAmount: string | number;
  discountAmount: string | number;
  taxAmount: string | number;
  revision: number;
  items: Array<{ id: string; description: string; quantityOrdered: string | number; quantityFulfilled: string | number; quantityRemaining: string | number; catalogUnit?: { code: string; decimalScale: number }; unitConversionJson?: SalesUnitOption | null; unitPrice: string | number; discountAmount: string | number; taxAmount: string | number; lineTotal: string | number }>;
  fulfillments: Array<{ id: string; reference: string; status: string; createdAt: string }>;
};

type Party = { id: string; legalName: string; displayName: string | null; roles?: Array<{ roleCode: string }> };
type CatalogItem = {
  id: string;
  code: string;
  name: string;
  itemType: string;
  unitOfMeasure: { id: string; name: string; symbol: string | null; decimalScale: number };
  indicativeSalePrice: string | number | null;
  currency: string | null;
};
type Warehouse = { id: string; code: string; name: string };
type Lookups = { parties: Party[]; warehouses: Warehouse[]; currencies: string[] };

type SalesAnalytics = MonetaryScopes & { generalMetrics?: Record<string, number> };
type QuoteActionTarget = { quote: Quote; targetStatus: "REJECTED" | "EXPIRED" | "CANCELLED" };

const QUOTE_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CONVERTED", "CANCELLED"] as const;
const ORDER_STATUSES = ["DRAFT", "PENDING_APPROVAL", "CONFIRMED", "IN_FULFILLMENT", "PARTIALLY_FULFILLED", "FULFILLED", "CLOSED", "CANCELLED"] as const;

const SALES_TABS = ["QUOTES", "ORDERS"] as const;
type SalesTab = (typeof SALES_TABS)[number];
/** The statuses that wait for someone here, the closest to a sale first, with the count of the whole register. */
const QUICK_STATUSES: Record<SalesTab, Array<{ status: string; metric: string }>> = {
  QUOTES: [{ status: "ACCEPTED", metric: "accepted" }, { status: "SENT", metric: "sent" }, { status: "DRAFT", metric: "draft" }],
  ORDERS: [{ status: "CONFIRMED", metric: "confirmed" }, { status: "PARTIALLY_FULFILLED", metric: "partial" }],
};
const DELIVERABLE_STATUSES = ["CONFIRMED", "IN_FULFILLMENT", "PARTIALLY_FULFILLED"];
/** The next step of a document: the only main action of its detail. */
const NEXT_STEPS = ["send", "accept", "convert", "fulfill"];

function statusTone(status: string) {
  if (["ACCEPTED", "CONVERTED", "FULFILLED", "CLOSED"].includes(status)) return "success" as const;
  if (["PENDING_APPROVAL", "CONFIRMED", "PARTIALLY_FULFILLED"].includes(status)) return "warning" as const;
  if (["SENT", "IN_FULFILLMENT"].includes(status)) return "info" as const;
  if (["REJECTED", "EXPIRED", "CANCELLED"].includes(status)) return "danger" as const;
  return "neutral" as const;
}

function newLine(index: number): QuoteLine {
  return { id: `line-${Date.now()}-${index}`, catalogItemId: "", description: "", quantity: "1", unitPrice: "0", discountRate: "0", taxRate: "0" };
}

export function EnterpriseSalesOperationsWorkspace({
  organizationId,
  organizationName,
  definition,
}: {
  organizationId: string;
  organizationName: string;
  definition: EnterpriseModuleDefinition;
}) {
  const locale = useProfessionalErpLocale();
  const hotfix = commercialHotfixCopy(locale);
  const t = (key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => professionalErpT(locale, key, values);
  const statusLabel = (value: string) => professionalErpEnumLabel(locale, "status", value);
  // The address holds the view: a link leads to the orders, and a reload keeps them.
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab") as SalesTab | null;
  const tab: SalesTab = requestedTab && SALES_TABS.includes(requestedTab) ? requestedTab : "QUOTES";
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [amountsOpen, setAmountsOpen] = useState(false);
  const [quoteDetail, setQuoteDetail] = useState<Quote | null>(null);
  const [orderDetail, setOrderDetail] = useState<SalesOrder | null>(null);
  const [batchOrder, setBatchOrder] = useState<SalesOrder | null>(null);
  const [fulfillTarget, setFulfillTarget] = useState<SalesOrder | null>(null);
  const [fulfillmentKey, setFulfillmentKey] = useState("");
  const [quoteActionTarget, setQuoteActionTarget] = useState<QuoteActionTarget | null>(null);
  const [lines, setLines] = useState<QuoteLine[]>([newLine(0)]);
  const [lookups, setLookups] = useState<Lookups>({ parties: [], warehouses: [], currencies: [] });
  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [salesUnitsByItem, setSalesUnitsByItem] = useState<Record<string, SalesUnitOption[] | "error">>({});
  const [catalogSearch, setCatalogSearch] = useState("");
  const [quoteCurrency, setQuoteCurrency] = useState("");
  const [message, setMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const catalogKey = createOpen ? JSON.stringify([...new Set(lines.map(line => line.catalogItemId).filter(Boolean))].sort()) : "";

  useEffect(() => {
    setSalesUnitsByItem({});
    if (!catalogKey) return;
    const controller = new AbortController();
    const ids = JSON.parse(catalogKey) as string[];
    async function loadUnits(id: string) {
      const params = new URLSearchParams({ module: "SALES_QUOTES_ORDERS", unitConversionFor: id });
      try {
        const response = await fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/operational-lookups?${params}`, {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error("COMMERCIAL_UNIT_LOOKUP_FAILED");
        const body = await response.json() as { options: SalesUnitOption[] };
        if (!controller.signal.aborted) setSalesUnitsByItem(previous => ({ ...previous, [id]: body.options }));
      } catch {
        if (!controller.signal.aborted) setSalesUnitsByItem(previous => ({ ...previous, [id]: "error" }));
      }
    }
    async function loadAllUnits() {
      for (let offset = 0; offset < ids.length && !controller.signal.aborted; offset += 6) {
        await Promise.all(ids.slice(offset, offset + 6).map(loadUnits));
      }
    }
    void loadAllUnits();
    return () => controller.abort();
  }, [catalogKey, organizationId]);

  useToastMessage(successMessage, "success");
  useToastMessage(message, "error");

  useEffect(() => {
    let active = true;
    void fetch(`/api/enterprise/${organizationId}/professional-lookups?module=SALES_QUOTES_ORDERS`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as (Lookups & { message?: string; error?: string }) | null;
        if (!response.ok || !body) throw new Error(body?.message || body?.error || hotfix.salesSelectorsUnavailable);
        if (!active) return;
        const currencies = Array.isArray(body.currencies) ? body.currencies : [];
        setLookups({ parties: body.parties || [], warehouses: body.warehouses || [], currencies });
        setQuoteCurrency((current) => current || currencies[0] || currencyChoices(locale)[0]?.id || "USD");
      })
      .catch((error) => {
        if (active) setMessage(error instanceof Error ? error.message : hotfix.salesSelectorsUnavailable);
      });
    return () => { active = false; };
  }, [hotfix.salesSelectorsUnavailable, locale, organizationId, refreshKey]);

  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(() => {
      const params = new URLSearchParams({ page: "1", pageSize: "50", status: "ACTIVE" });
      if (catalogSearch.trim()) params.set("search", catalogSearch.trim());
      void fetch(`/api/enterprise/${organizationId}/catalog?${params.toString()}`, { cache: "no-store" })
        .then(async (response) => {
          const body = await response.json().catch(() => null) as { items?: CatalogItem[]; message?: string; error?: string } | null;
          if (!response.ok || !body?.items) throw new Error(body?.message || body?.error || hotfix.catalogUnavailable);
          if (active) setCatalogItems(body.items);
        })
        .catch((error) => {
          if (active) setMessage(error instanceof Error ? error.message : hotfix.catalogUnavailable);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [catalogSearch, hotfix.catalogUnavailable, organizationId, refreshKey]);

  // The search and the filters belong to the open view: the other one keeps its real total, and never receives a status it does not know.
  const paramsFor = (view: SalesTab) => {
    const value = new URLSearchParams({ page: String(tab === view ? page : 1), pageSize: "25" });
    if (tab !== view) return value;
    if (search.trim()) value.set("search", search.trim());
    if (status) value.set("status", status);
    if (dateFrom) value.set("dateFrom", dateFrom);
    if (dateTo) value.set("dateTo", dateTo);
    return value;
  };
  // A reminder names one quote: it opens over the list.
  const forgetQuote = useAddressedRecord<Quote>({ param: "quote", entityType: "EnterpriseQuote", endpoint: `/api/enterprise/${organizationId}/quotes`, onFound: setQuoteDetail, onMissing: () => { setMessage(""); setMessage(t("common.recordUnavailable")); } });
  const quotes = useProfessionalCollection<Quote, SalesAnalytics>({ endpoint: `/api/enterprise/${organizationId}/quotes`, params: paramsFor("QUOTES"), refreshKey });
  const orders = useProfessionalCollection<SalesOrder, SalesAnalytics>({ endpoint: `/api/enterprise/${organizationId}/sales-orders`, params: paramsFor("ORDERS"), refreshKey });
  const activeCollection = tab === "QUOTES" ? quotes : orders;

  function resetFilters() { setStatus(""); setDateFrom(""); setDateTo(""); setPage(1); }
  function openTab(next: SalesTab) {
    if (next === tab) return;
    resetFilters();
    setSearch("");
    // `null`: with the state of the router itself, Next.js would not pass the new address on to `useSearchParams`.
    window.history.replaceState(null, "", next === "QUOTES" ? window.location.pathname : `${window.location.pathname}?tab=${next}`);
  }

  const exportColumns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.reference || "") },
    { key: "customer", labelFr: "Client", labelEn: "Customer", get: (row) => {
      const customer = row.businessParty as { displayName?: string | null; legalName?: string } | null;
      return customer?.displayName || customer?.legalName || "";
    } },
    { key: "title", labelFr: "Objet", labelEn: "Subject", get: (row) => String(row.title || "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => statusLabel(String(row.status || "")) },
    { key: "date", labelFr: "Création", labelEn: "Created", get: (row) => row.createdAt ? professionalErpDate(String(row.createdAt), locale) : "" },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currency || "") },
    { key: "subtotal", labelFr: "Sous-total HT", labelEn: "Subtotal", get: (row) => Number(row.subtotalAmount || 0) },
    { key: "discount", labelFr: "Remises", labelEn: "Discounts", get: (row) => Number(row.discountAmount || 0) },
    { key: "tax", labelFr: "Taxes", labelEn: "Taxes", get: (row) => Number(row.taxAmount || 0) },
    { key: "amount", labelFr: "Total", labelEn: "Total", get: (row) => Number(row.totalAmount || 0) },
  ];
  const commercialPrintUrl = (kind: "quote" | "order", id: string) =>
    `/api/enterprise/${encodeURIComponent(organizationId)}/${kind === "quote" ? "quotes" : "sales-orders"}/${encodeURIComponent(id)}/print?lang=${locale}`;
  function printCommercial(kind: "quote" | "order", id: string) {
    window.open(commercialPrintUrl(kind, id), "_blank", "noopener,noreferrer");
  }
  const currencyItems = lookups.currencies.length
    ? lookups.currencies.map((code) => ({ id: code, label: code }))
    : currencyChoices(locale);

  function clearFeedback() {
    setMessage("");
    setSuccessMessage("");
  }

  function openCreate() {
    clearFeedback();
    setLines([newLine(0)]);
    setCatalogSearch("");
    setQuoteCurrency(lookups.currencies[0] || currencyChoices(locale)[0]?.id || "USD");
    setCreateOpen(true);
  }

  function lineQuantityScale(line: QuoteLine) {
    return line.salesUnit?.sourceScale ?? (line.catalogItemId ? catalogItems.find(item => item.id === line.catalogItemId)?.unitOfMeasure?.decimalScale : 6);
  }

  function updateLine(lineId: string, key: Exclude<keyof QuoteLine, "salesUnit">, value: string) {
    setMessage("");
    setLines((current) => current.map((line) => {
      if (line.id !== lineId) return line;
      const next = { ...line, [key]: value };
      if (key === "catalogItemId") {
        const item = catalogItems.find((candidate) => candidate.id === value);
        next.salesUnit = undefined;
        if (item) {
          next.description = item.name;
          next.unitPrice = String(item.indicativeSalePrice || 0);
        }
      }
      return next;
    }));
  }

  function validateQuote(form: FormData) {
    if (!String(form.get("businessPartyId") || "")) return hotfix.selectParty;
    if (!String(form.get("title") || "").trim()) return hotfix.quoteTitleRequired;
    if (!quoteCurrency) return hotfix.selectCurrency;
    for (const line of lines) {
      if (!line.description.trim() || !(Number(line.quantity) > 0) || Number(line.unitPrice) < 0 || !Number.isFinite(Number(line.unitPrice))) {
        return hotfix.quoteLineRequired;
      }
      const item = line.catalogItemId ? catalogItems.find((candidate) => candidate.id === line.catalogItemId) : null;
      if (!isInventoryQuantityInputValid(line.quantity, lineQuantityScale(line))) return hotfix.quoteQuantityUnit;
      if (line.salesUnit && !projectInventoryQuantityInput(line.quantity, line.salesUnit.sourceScale, line.salesUnit.factor, line.salesUnit.targetScale)) return hotfix.quoteQuantityUnit;
      if (item?.currency && item.currency !== quoteCurrency) return hotfix.quoteCurrencyMismatch;
    }
    return "";
  }

  async function createQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    const form = new FormData(event.currentTarget);
    const validation = validateQuote(form);
    if (validation) {
      setMessage(validation);
      return;
    }
    setBusy(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/quotes`, {
        businessPartyId: String(form.get("businessPartyId") || ""),
        title: String(form.get("title") || ""),
        description: String(form.get("description") || "") || null,
        currency: quoteCurrency,
        validUntil: String(form.get("validUntil") || "") || null,
        ownerUserId: String(form.get("ownerUserId") || "") || null,
        terms: String(form.get("terms") || "") || null,
        items: lines.map((line) => ({
          catalogItemId: line.catalogItemId || null,
          unitOfMeasureId: line.salesUnit?.sourceUnitId ?? (line.catalogItemId ? catalogItems.find(item => item.id === line.catalogItemId)?.unitOfMeasure?.id : null),
          ...(line.salesUnit ? { commercialUnit: { sourceUnitId: line.salesUnit.sourceUnitId, expectedVersion: line.salesUnit.version } } : {}),
          description: line.description,
          quantity: Number(line.quantity),
          unitPrice: Number(line.unitPrice),
          discountRate: Number(line.discountRate),
          taxRate: Number(line.taxRate),
        })),
      });
      setCreateOpen(false);
      setLines([newLine(0)]);
      setRefreshKey((value) => value + 1);
      setSuccessMessage(hotfix.savedQuote);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("sales.quoteCreateFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function transitionQuote(quote: Quote, targetStatus: string) {
    clearFeedback();
    setBusy(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/quotes/${quote.id}/transition`, { targetStatus, revision: quote.revision });
      setQuoteActionTarget(null);
      setQuoteDetail(null);
      setRefreshKey((value) => value + 1);
      setSuccessMessage(hotfix.quoteUpdated);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("sales.quoteTransitionFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function convertQuote(quote: Quote) {
    clearFeedback();
    setBusy(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/quotes/${quote.id}/convert`, { revision: quote.revision });
      setQuoteDetail(null);
      openTab("ORDERS");
      setRefreshKey((value) => value + 1);
      setSuccessMessage(hotfix.quoteConverted);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("sales.quoteConversionFailed"));
    } finally {
      setBusy(false);
    }
  }

  function openFulfillment(order: SalesOrder) {
    clearFeedback();
    setOrderDetail(null);
    setFulfillTarget(order);
    setFulfillmentKey(crypto.randomUUID());
  }

  function displayQuantity(value: string | number, unit?: string) {
    const quantity = localizeInventoryQuantity(String(value), locale);
    return unit ? `${quantity} ${unit}` : quantity;
  }

  async function fulfillOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!fulfillTarget || !fulfillmentKey) return;
    clearFeedback();
    const form = new FormData(event.currentTarget);
    const allItems = fulfillTarget.items.map((item) => ({
      salesOrderItemId: item.id,
      quantityFulfilled: Number(form.get(`quantity_${item.id}`) || 0),
      notes: String(form.get(`notes_${item.id}`) || "") || null,
      remaining: Number(item.quantityRemaining),
    }));
    if (allItems.some((item) => item.quantityFulfilled > item.remaining)) {
      setMessage(hotfix.deliveryQuantityTooHigh);
      return;
    }
    const items = allItems
      .filter((item) => item.quantityFulfilled > 0)
      .map((item) => ({
        salesOrderItemId: item.salesOrderItemId,
        quantityFulfilled: item.quantityFulfilled,
        notes: item.notes,
      }));
    if (!items.length) {
      setMessage(hotfix.deliveryQuantityRequired);
      return;
    }
    setBusy(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/sales-orders/${fulfillTarget.id}/fulfill`, {
        fulfillmentType: String(form.get("fulfillmentType") || "PRODUCT_DELIVERY"),
        warehouseId: form.get("fulfillmentType") === "SERVICE_DELIVERY" ? null : String(form.get("warehouseId") || "") || null,
        acceptedByCustomer: form.get("acceptedByCustomer") === "on",
        acceptanceNotes: String(form.get("acceptanceNotes") || "") || null,
        idempotencyKey: fulfillmentKey,
        notes: String(form.get("notes") || "") || null,
        revision: fulfillTarget.revision,
        items,
      });
      setFulfillTarget(null);
      setFulfillmentKey("");
      setRefreshKey((value) => value + 1);
      setSuccessMessage(hotfix.fulfillmentSaved);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("sales.fulfillmentFailed"));
    } finally {
      setBusy(false);
    }
  }

  function quoteActions(quote: Quote): BusinessContextAction[] {
    return [
      { id: "open", label: t("sales.open"), icon: Eye, onSelect: () => setQuoteDetail(quote) },
      { id: "print", label: t("sales.printPreview"), icon: Printer, onSelect: () => printCommercial("quote", quote.id) },
      ...(!quotes.canWrite ? [] : [
      ...(quote.status === "DRAFT" ? [{ id: "send", label: t("sales.send"), icon: Send, onSelect: () => void transitionQuote(quote, "SENT") }] : []),
      ...(quote.status === "SENT" ? [
        { id: "accept", label: t("sales.markAccepted"), icon: CheckCircle2, onSelect: () => void transitionQuote(quote, "ACCEPTED") },
        { id: "reject", label: t("sales.markRejected"), icon: XCircle, destructive: true, onSelect: () => setQuoteActionTarget({ quote, targetStatus: "REJECTED" }) },
        // Nothing expires by itself: the person closes the quote once its last day is over.
        ...(quoteValidityIsOver(quote) ? [{ id: "expire", label: t("sales.markExpired"), icon: CalendarX, onSelect: () => setQuoteActionTarget({ quote, targetStatus: "EXPIRED" }) }] : []),
      ] : []),
      ...(quote.status === "ACCEPTED" ? [{ id: "convert", label: t("sales.convertOrder"), icon: ShoppingCart, onSelect: () => void convertQuote(quote) }] : []),
      ...(["DRAFT", "SENT", "ACCEPTED"].includes(quote.status) ? [{ id: "cancel", label: t("sales.cancel"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: () => setQuoteActionTarget({ quote, targetStatus: "CANCELLED" }) }] : []),
      ]),
    ];
  }

  function orderActions(order: SalesOrder): BusinessContextAction[] {
    return [
      { id: "open", label: t("sales.open"), icon: Eye, onSelect: () => setOrderDetail(order) },
      { id: "print", label: t("sales.printPreview"), icon: Printer, onSelect: () => printCommercial("order", order.id) },
      ...(DELIVERABLE_STATUSES.includes(order.status) ? [{ id: "batch-reservations", label: orderBatchCopy(locale).linked, icon: Boxes, onSelect: () => setBatchOrder(order) }] : []),
      ...(orders.canWrite && DELIVERABLE_STATUSES.includes(order.status) ? [{ id: "fulfill", label: t("sales.recordDelivery"), icon: PackageCheck, onSelect: () => openFulfillment(order) }] : []),
    ];
  }

  /** What the person does next, the printed copy beside it, and the rest behind "…". */
  function detailFooter(label: string, actions: BusinessContextAction[], close: () => void) {
    const next = actions.find((action) => NEXT_STEPS.includes(action.id));
    const print = actions.find((action) => action.id === "print");
    // A dialog opens in the place of this one, never above it.
    const others = actions.filter((action) => action !== next && action !== print && action.id !== "open")
      .map((action) => ({ ...action, disabled: busy, onSelect: () => { close(); action.onSelect(); } }));
    return <>
      {others.length ? <ContextActions label={label} orientation="horizontal" actions={others} /> : null}
      {print ? <Button type="button" variant="outline" onClick={print.onSelect}><Printer aria-hidden="true" />{print.label}</Button> : null}
      {next ? <Button type="button" disabled={busy} onClick={next.onSelect}>{busy ? hotfix.busy : next.label}</Button> : null}
    </>;
  }

  const statusItems = [{ id: "", label: t("sales.allStatuses") }, ...(tab === "QUOTES" ? QUOTE_STATUSES : ORDER_STATUSES).map((id) => ({ id: id as string, label: statusLabel(id) }))];
  const sectionTitle = tab === "QUOTES" ? t("sales.quotesTitle") : t("sales.ordersTitle");
  const quickStatuses = QUICK_STATUSES[tab];
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  // A total that has not been read is left out: a zero would be a false figure.
  const known = <V,>(collection: { loading: boolean; error: string; items: unknown[] }, value: V) => collection.error || (collection.loading && !collection.items.length) ? undefined : value;
  const applied = [
    ...(status && !quickStatuses.some((entry) => entry.status === status) ? [{ key: "status", label: statusLabel(status), onRemove: () => { setStatus(""); setPage(1); } }] : []),
    ...(dateFrom || dateTo ? [{ key: "period", label: periodLabel, onRemove: () => { setDateFrom(""); setDateTo(""); setPage(1); } }] : []),
  ];
  const filtered = Boolean(search.trim() || status || dateFrom || dateTo);
  const toConvert = quotes.extra.generalMetrics?.accepted ?? 0;
  const toDeliver = (orders.extra.generalMetrics?.confirmed ?? 0) + (orders.extra.generalMetrics?.partial ?? 0);
  const customer = (document: { businessParty: BusinessPartySummary | null }) => document.businessParty?.displayName || document.businessParty?.legalName || t("common.thirdPartyToReview");
  const plural = (count: number) => (locale === "en" ? count === 1 : count < 2) ? "" : "s";
  const feedbackInDialog = createOpen || fulfillTarget || quoteActionTarget || quoteDetail || orderDetail;
  /** The two figures looked for first, at the same place on every line: how much, and where it stands. */
  const standing = (document: { status: string; totalAmount: string | number; currency: string }, alert?: string, inRecord = false) => <span className={`flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1${inRecord ? "" : " sm:justify-end"}`}>
    <span className="min-w-0 text-body font-semibold tabular-nums text-dtsc-ink [overflow-wrap:anywhere]">{professionalErpMoney(document.totalAmount, document.currency, locale)}</span>
    <StatusBadge tone={statusTone(document.status)}>{statusLabel(document.status)}</StatusBadge>
    {alert ? <StatusBadge tone="danger">{alert}</StatusBadge> : null}
  </span>;
  const amounts = (document: { subtotalAmount: string | number; discountAmount: string | number; taxAmount: string | number; totalAmount: string | number; currency: string }) => <dl className="grid min-w-0 gap-1.5 text-meta text-dtsc-muted">
    {([["sales.subtotal", document.subtotalAmount], ["sales.discountTotal", document.discountAmount], ["sales.taxTotal", document.taxAmount]] as const).map(([label, value]) => <div key={label} className="flex min-w-0 flex-wrap justify-between gap-x-4"><dt>{t(label)}</dt><dd className="tabular-nums [overflow-wrap:anywhere]">{professionalErpMoney(value, document.currency, locale)}</dd></div>)}
    <div className="flex min-w-0 flex-wrap justify-between gap-x-4 text-body font-semibold text-dtsc-ink"><dt>{t("sales.documentTotal")}</dt><dd className="tabular-nums [overflow-wrap:anywhere]">{professionalErpMoney(document.totalAmount, document.currency, locale)}</dd></div>
  </dl>;

  const estimate = createOpen ? estimateQuote(lines) : null;

  return (
    <ModuleWorkspace density="compact">
      <ModuleHeader compact
        title={t("sales.title")}
        primaryAction={quotes.canWrite ? <Button onClick={openCreate} className="min-w-11"><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{t("sales.newQuote")}</span></Button> : undefined}
      />
      <ProfessionalTabs label={t("sales.views")} value={tab} onChange={openTab} items={[
        { id: "QUOTES", label: t("sales.quotes"), count: known(quotes, quotes.pagination.total), attention: tab !== "QUOTES" && toConvert > 0 ? t("sales.toConvert", { count: toConvert }) : undefined },
        { id: "ORDERS", label: t("sales.orders"), count: known(orders, orders.pagination.total), attention: tab !== "ORDERS" && toDeliver > 0 ? t("sales.toDeliver", { count: toDeliver }) : undefined },
      ]} />
      <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
        search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={t("sales.search")} />}
        controls={<ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={sectionTitle}
          subtitleFr="DTSC Platform · Chaîne commerciale, devis et livraisons" subtitleEn="DTSC Platform · Commercial quotes and fulfillment"
          endpoint={`/api/enterprise/${organizationId}/${tab === "QUOTES" ? "quotes" : "sales-orders"}`}
          filters={{ search, status, dateFrom, dateTo }}
          reportFilters={[
            ...(search.trim() ? [{ label: t("sales.reportSearch"), value: search.trim() }] : []),
            ...(status ? [{ label: t("sales.reportStatus"), value: statusLabel(status) }] : []),
            ...(periodLabel ? [{ label: t("sales.reportPeriod"), value: periodLabel }] : []),
          ]}
          status={status} statuses={statusItems} onStatusChange={(value) => { setStatus(value); setPage(1); }}
          dateFrom={dateFrom} dateTo={dateTo} onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
          columns={exportColumns}
          folded={{
            applied, onReset: resetFilters, resultCount: activeCollection.pagination.total,
            quick: quickStatuses.map((entry) => {
              const count = known(activeCollection, activeCollection.extra.generalMetrics?.[entry.metric]);
              return <FilterChip key={entry.status} active={status === entry.status} onSelect={() => { setStatus(status === entry.status ? "" : entry.status); setPage(1); }}>{statusLabel(entry.status)}{count === undefined ? "" : ` · ${count}`}</FilterChip>;
            }),
            menu: [{ key: "amounts", label: t("sales.amounts"), icon: Coins, onSelect: () => setAmountsOpen(true) }],
          }} />}
      />
      {message && !feedbackInDialog ? <ProfessionalError message={message} /> : null}
      <ErpDesign2RegisterSection id="sales-register" hideHeading title={sectionTitle}>
        {activeCollection.error ? <ProfessionalError message={activeCollection.error} /> : activeCollection.loading ? <ProfessionalLoading /> : !activeCollection.items.length ? (
          <EmptyState compact title={filtered ? t("sales.noMatch") : tab === "QUOTES" ? t("sales.noQuote") : t("sales.noOrder")} description={filtered ? t("sales.noMatchHelp") : tab === "QUOTES" ? t("sales.noQuoteHelp") : t("sales.noOrderHelp")} />
        ) : tab === "QUOTES" ? <BusinessList ariaLabel={t("sales.quotesAria")}>{quotes.items.map((quote) => <BusinessListItem key={quote.id}
          title={quote.title}
          status={standing(quote, quoteValidityIsOver(quote) ? t("sales.validityOver") : undefined)}
          meta={`${customer(quote)} · ${quote.reference}`}
          description={[t("sales.lines", { count: quote.items.length, suffix: plural(quote.items.length) }), quote.validUntil ? t("sales.validUntil", { date: professionalErpDate(quote.validUntil, locale) }) : ""].filter(Boolean).join(" · ")}
          onOpen={() => setQuoteDetail(quote)} openLabel={t("sales.openQuote", { reference: quote.reference })}
          actions={<ContextActions label={t("sales.quoteActions")} actions={quoteActions(quote)} />} />)}</BusinessList>
        : <BusinessList ariaLabel={t("sales.ordersAria")}>{orders.items.map((order) => <BusinessListItem key={order.id}
          title={order.title}
          status={standing(order, orderDeliveryIsLate(order) ? t("sales.late") : undefined)}
          meta={`${customer(order)} · ${order.reference}`}
          description={[order.expectedFulfillmentAt ? t("sales.expectedOn", { date: professionalErpDate(order.expectedFulfillmentAt, locale) }) : "", !order.fulfillments.length ? "" : t("sales.deliveries", { count: order.fulfillments.length, suffix: locale === "en" ? (order.fulfillments.length === 1 ? "y" : "ies") : plural(order.fulfillments.length) })].filter(Boolean).join(" · ")}
          onOpen={() => setOrderDetail(order)} openLabel={t("sales.openOrder", { reference: order.reference })}
          actions={<ContextActions label={t("sales.orderActions")} actions={orderActions(order)} />} />)}</BusinessList>}
      </ErpDesign2RegisterSection>
      {activeCollection.pagination.pageCount > 1 ? <div className="flex items-center justify-between gap-2 text-meta text-dtsc-muted"><span>{t("sales.page", { page: activeCollection.pagination.page, pageCount: activeCollection.pagination.pageCount })}</span><div className="flex gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{t("common.previous")}</Button><Button variant="outline" disabled={page >= activeCollection.pagination.pageCount} onClick={() => setPage((value) => value + 1)}>{t("common.next")}</Button></div></div> : null}
      <p className="text-meta text-dtsc-muted">{`${locale === "en" ? definition.descriptionEn : definition.descriptionFr} ${t("sales.descriptionSuffix")}`}</p>
      <nav aria-label={t("sales.connectedModules")} className="flex min-w-0 max-w-full flex-wrap items-center gap-x-1">
        {([["CRM_CUSTOMERS", "sales.linkCustomers"], ["CATALOG", "sales.linkCatalog"], ["INVENTORY_LOGISTICS", "sales.linkInventory"], ["FINANCE_RECEIVABLES", "sales.linkFinance"]] as const).map(([code, label]) => <Link key={code} href={`/enterprise-modules/${code}`} className="inline-flex min-h-11 items-center rounded-control px-2 text-sm font-semibold text-dtsc-blue hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{t(label)}</Link>)}
      </nav>
      <ProfessionalHelp moduleCode="SALES_QUOTES_ORDERS" />

      <SalesAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={locale} totals={activeCollection.extra} statuses={tab === "QUOTES" ? QUOTE_STATUSES : ORDER_STATUSES} statusLabel={statusLabel} />

      <Dialog
        open={createOpen}
        onClose={() => { if (!busy) setCreateOpen(false); }}
        title={t("sales.newQuote")}
        description={t("sales.newQuoteDescription")}
        className="h-[96dvh] max-w-5xl"
        presentation="editor"
        footer={<><Button type="button" variant="outline" disabled={busy} onClick={() => setCreateOpen(false)}>{t("common.cancel")}</Button><Button type="submit" form="quote-create-form" disabled={busy}>{busy ? t("common.saving") : t("sales.saveDraft")}</Button></>}
      >
        <form id="quote-create-form" onSubmit={createQuote} className="grid gap-6 p-4 sm:p-5">
          {message ? <ProfessionalError message={message} /> : null}
          <ProfessionalFormSection title={t("sales.customerTerms")}>
            <Field label={t("sales.customerOrProspect")} required><NativeSelect name="businessPartyId" required items={lookups.parties.map((party) => ({ id: party.id, label: party.displayName || party.legalName }))} /></Field>
            <Field label={t("sales.quoteTitle")} required><Input name="title" required /></Field>
            <Field label={t("sales.currency")} help={hotfix.currencyConfigurationHelp} required><NativeSelect name="currency" value={quoteCurrency} onChange={setQuoteCurrency} required items={currencyItems} /></Field>
            <Field label={t("sales.validity")}><Input name="validUntil" type="date" /></Field>
            <Field label={t("sales.description")}><textarea name="description" rows={3} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-base" /></Field>
            <Field label={t("sales.terms")}><textarea name="terms" rows={3} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-base" /></Field>
          </ProfessionalFormSection>
          <ProfessionalFormSection title={t("sales.productsServices")} description={t("sales.productsServicesHelp")}>
            <div className="md:col-span-2 grid gap-3">
              <Field label={t("sales.productsServices")} help={hotfix.catalogSearchHelp}><ProfessionalSearch value={catalogSearch} onChange={setCatalogSearch} placeholder={hotfix.catalogSearch} /></Field>
              {lines.map((line, index) => {
                const available = salesUnitsByItem[line.catalogItemId];
                const options = Array.isArray(available) ? available : [];
                return <div key={line.id} className="grid gap-3 rounded-2xl border border-dtsc-border p-3 md:grid-cols-6"><div className="md:col-span-2"><Field label={t("sales.item", { index: index + 1 })}><NativeSelect value={line.catalogItemId} onChange={(value) => updateLine(line.id, "catalogItemId", value)} items={[{ id: "", label: t("sales.freeDescription") }, ...catalogItems.map((item) => ({ id: item.id, label: `${item.code} · ${item.name}${item.currency ? ` · ${item.currency}` : ""}` }))]} /></Field></div><div className="md:col-span-2"><Field label={t("sales.description")} required><Input value={line.description} onChange={(event) => updateLine(line.id, "description", event.target.value)} required /></Field></div>{options.length ? <Field label={locale === "fr" ? "Unité de vente" : "Sales unit"}>
                  <NativeSelect value={line.salesUnit?.sourceUnitId ?? "stock"} items={[
                    { id: "stock", label: locale === "fr" ? "Unité de stock" : "Stock unit" },
                    ...options.map(option => ({ id: option.sourceUnitId, label: (option.sourceName || option.sourceCode) + " · " + option.factor + " " + option.targetCode })),
                  ]} onChange={value => {
                    const salesUnit = options.find(option => option.sourceUnitId === value);
                    setLines(previous => previous.map(item => item.id === line.id ? { ...item, salesUnit, unitPrice: "" } : item));
                  }} />
                </Field> : available === "error" ? <p role="status" className="text-xs text-dtsc-muted">{locale === "fr" ? "Conversions indisponibles. Rouvrez le devis pour réessayer." : "Conversions are unavailable. Reopen the quote to retry."}</p> : null}<Field label={t("sales.quantity")} required><Input type="number" min={inventoryQuantityStep(lineQuantityScale(line))} step={inventoryQuantityStep(lineQuantityScale(line))} disabled={!inventoryQuantityStep(lineQuantityScale(line))} value={line.quantity} onChange={(event) => updateLine(line.id, "quantity", event.target.value)} required /></Field><Field label={t("sales.unitPrice")} required><Input type="number" min="0" step="0.01" value={line.unitPrice} onChange={(event) => updateLine(line.id, "unitPrice", event.target.value)} required /></Field><Field label={t("sales.discount")}><Input type="number" min="0" max="100" step="0.01" value={line.discountRate} onChange={(event) => updateLine(line.id, "discountRate", event.target.value)} /></Field><Field label={t("sales.tax")}><Input type="number" min="0" max="100" step="0.01" value={line.taxRate} onChange={(event) => updateLine(line.id, "taxRate", event.target.value)} /></Field>{lines.length > 1 ? <div className="md:col-span-2 flex items-end"><Button type="button" variant="outline" onClick={() => setLines((current) => current.filter((candidate) => candidate.id !== line.id))}>{t("sales.removeLine")}</Button></div> : null}</div>;
              })}
              <Button type="button" variant="outline" onClick={() => setLines((current) => [...current, newLine(current.length)])}><Plus className="h-4 w-4" />{t("sales.addLine")}</Button>
            </div>
          </ProfessionalFormSection>
          <section aria-label={t("sales.estimate")} aria-live="polite" aria-atomic="true" data-quote-estimate className="min-w-0 border-t border-dtsc-border pt-4">
            <h3 className="mb-2 text-heading text-dtsc-ink">{t("sales.estimate")}</h3>
            {estimate ? amounts({ subtotalAmount: estimate.subtotal, discountAmount: estimate.discount, taxAmount: estimate.tax, totalAmount: estimate.total, currency: quoteCurrency }) : <p className="text-meta text-dtsc-muted">{t("sales.estimateIncomplete")}</p>}
            <p className="mt-2 text-meta text-dtsc-muted">{t("sales.estimateHelp")}</p>
          </section>
        </form>
      </Dialog>

      <Dialog open={Boolean(quoteDetail)} onClose={() => { if (!busy) { setQuoteDetail(null); forgetQuote(); } }} title={quoteDetail?.title || t("sales.quoteDetail")} description={quoteDetail ? `${customer(quoteDetail)} · ${quoteDetail.reference}` : undefined} className="max-w-3xl"
        footer={quoteDetail ? detailFooter(t("sales.quoteActions"), quoteActions(quoteDetail), () => { setQuoteDetail(null); forgetQuote(); }) : undefined}>
        {quoteDetail ? <div role="group" aria-label={t("sales.quoteDetail")} tabIndex={0} className="grid min-w-0 gap-4 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
          {message ? <ProfessionalError message={message} /> : null}
          <div className="grid min-w-0 gap-1">{standing(quoteDetail, quoteValidityIsOver(quoteDetail) ? t("sales.validityOver") : undefined, true)}{quoteDetail.validUntil ? <p className="text-meta text-dtsc-muted">{t("sales.validUntil", { date: professionalErpDate(quoteDetail.validUntil, locale) })}</p> : null}</div>
          <BusinessList ariaLabel={t("sales.quoteLines")}>{quoteDetail.items.map((item) => <BusinessListItem key={item.id} title={item.description} meta={`${displayQuantity(item.quantity, item.unitConversionJson?.sourceCode)} × ${professionalErpMoney(item.unitPrice, quoteDetail.currency, locale)}`} status={<span className="text-body font-semibold tabular-nums text-dtsc-ink [overflow-wrap:anywhere]">{professionalErpMoney(item.lineTotal, quoteDetail.currency, locale)}</span>} />)}</BusinessList>
          {amounts(quoteDetail)}
          <p className="text-meta text-dtsc-muted">{t("sales.printHelp")}</p>
        </div> : null}
      </Dialog>

      <Dialog open={Boolean(orderDetail)} onClose={() => { if (!busy) setOrderDetail(null); }} title={orderDetail?.title || t("sales.orderDetail")} description={orderDetail ? `${customer(orderDetail)} · ${orderDetail.reference}` : undefined} className="max-w-3xl"
        footer={orderDetail ? detailFooter(t("sales.orderActions"), orderActions(orderDetail), () => setOrderDetail(null)) : undefined}>
        {orderDetail ? <div className="grid min-w-0 gap-4">
          <div className="grid min-w-0 gap-1">{standing(orderDetail, orderDeliveryIsLate(orderDetail) ? t("sales.late") : undefined, true)}{orderDetail.expectedFulfillmentAt ? <p className="text-meta text-dtsc-muted">{t("sales.expectedOn", { date: professionalErpDate(orderDetail.expectedFulfillmentAt, locale) })}</p> : null}</div>
          <BusinessList ariaLabel={t("sales.orderQuantities")}>{orderDetail.items.map((item) => <BusinessListItem key={item.id} title={item.description} meta={t("sales.orderedDelivered", { ordered: displayQuantity(item.quantityOrdered, item.unitConversionJson?.sourceCode ?? item.catalogUnit?.code), fulfilled: displayQuantity(item.quantityFulfilled, item.unitConversionJson?.sourceCode ?? item.catalogUnit?.code) })} status={<StatusBadge tone={Number(item.quantityRemaining) > 0 ? "warning" : "success"}>{Number(item.quantityRemaining) > 0 ? t("sales.remaining", { remaining: displayQuantity(item.quantityRemaining, item.unitConversionJson?.sourceCode ?? item.catalogUnit?.code) }) : statusLabel("FULFILLED")}</StatusBadge>} />)}</BusinessList>
          {orderDetail.fulfillments.length ? <section className="min-w-0"><h3 className="mb-2 text-heading text-dtsc-ink">{t("sales.recordedDeliveries")}</h3><BusinessList ariaLabel={t("sales.recordedDeliveries")}>{orderDetail.fulfillments.map((delivery) => <BusinessListItem key={delivery.id} title={delivery.reference} meta={professionalErpDate(delivery.createdAt, locale)} />)}</BusinessList></section> : null}
          {amounts(orderDetail)}
          <p className="text-meta text-dtsc-muted">{t("sales.financeHandoffHelp")} <Link href="/enterprise-modules/FINANCE_RECEIVABLES" className="inline-flex min-h-11 items-center font-semibold text-dtsc-blue underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{t("sales.openCustomerInvoices")}</Link></p>
        </div> : null}
      </Dialog>

      {batchOrder ? <OrderBatchReservationsDialog key={batchOrder.id} organizationId={organizationId} orderId={batchOrder.id} reference={batchOrder.reference} locale={locale} onClose={() => setBatchOrder(null)} /> : null}
      <Dialog
        open={Boolean(fulfillTarget)}
        onClose={() => { if (!busy) { setFulfillTarget(null); setFulfillmentKey(""); } }}
        title={fulfillTarget ? t("sales.deliver", { reference: fulfillTarget.reference }) : t("sales.newDelivery")}
        description={t("sales.deliveryDescription")}
        className="h-[94dvh] max-w-4xl"
        presentation="editor"
        footer={<><Button type="button" variant="outline" disabled={busy} onClick={() => { setFulfillTarget(null); setFulfillmentKey(""); }}>{t("common.cancel")}</Button><Button type="submit" form="order-fulfillment-form" disabled={busy}>{busy ? t("common.saving") : t("sales.saveDelivery")}</Button></>}
      >
        {fulfillTarget ? <form id="order-fulfillment-form" onSubmit={fulfillOrder} className="grid gap-5 p-4 sm:p-5">{message ? <ProfessionalError message={message} /> : null}<p className="rounded-xl border border-dtsc-border bg-dtsc-soft px-4 py-3 text-sm text-dtsc-muted">{hotfix.deliveryRetrySafe}</p><Button type="button" variant="outline" disabled={busy} onClick={() => { setBatchOrder(fulfillTarget); setFulfillTarget(null); }}><Boxes className="h-4 w-4" />{orderBatchCopy(locale).linked}</Button><ProfessionalFormSection title={t("sales.originReceipt")}><Field label={t("sales.fulfillmentType")} help={t("sales.fulfillmentTypeHelp")}><NativeSelect name="fulfillmentType" defaultValue="PRODUCT_DELIVERY" required items={[{ id: "PRODUCT_DELIVERY", label: t("sales.productDelivery") }, { id: "SERVICE_DELIVERY", label: t("sales.serviceDelivery") }]} /></Field><Field label={t("sales.warehouse")}><NativeSelect name="warehouseId" items={[{ id: "", label: t("sales.noWarehouseService") }, ...lookups.warehouses.map((warehouse) => ({ id: warehouse.id, label: `${warehouse.code} · ${warehouse.name}` }))]} /></Field></ProfessionalFormSection><ProfessionalFormSection title={t("sales.deliveredQuantities")}><div className="md:col-span-2 grid gap-3">{fulfillTarget.items.map((item) => <div key={item.id} className="grid gap-3 rounded-xl border border-dtsc-border p-3 md:grid-cols-3"><div className="md:col-span-2"><p className="font-semibold text-dtsc-ink">{item.description}</p><p className="text-sm text-dtsc-muted">{t("sales.remainder", { remaining: displayQuantity(item.quantityRemaining, item.unitConversionJson?.sourceCode ?? item.catalogUnit?.code) })}</p></div><Field label={t("sales.deliveredQuantity")}><Input name={`quantity_${item.id}`} type="number" min="0" max={item.quantityRemaining} step={inventoryQuantityStep(item.unitConversionJson?.sourceScale ?? item.catalogUnit?.decimalScale ?? 6)} defaultValue="0" /></Field></div>)}</div></ProfessionalFormSection><ProfessionalFormSection title={t("sales.proofConfirmation")}><Field label={t("sales.notes")}><textarea name="notes" rows={3} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-base" /></Field><Field label={t("sales.customerConfirmation")}><label className="mt-3 flex min-h-11 items-center gap-2"><input name="acceptedByCustomer" type="checkbox" />{t("sales.recipientConfirms")}</label></Field><Field label={t("sales.recipientNotes")}><Input name="acceptanceNotes" /></Field></ProfessionalFormSection></form> : null}
      </Dialog>

      <Dialog open={Boolean(quoteActionTarget)} onClose={() => { if (!busy) setQuoteActionTarget(null); }} title={hotfix.confirmQuoteAction} description={hotfix.confirmQuoteActionHelp} className="max-w-xl">
        {quoteActionTarget ? <div className="grid gap-4">{message ? <ProfessionalError message={message} /> : null}<p className="text-sm text-dtsc-muted">{quoteActionTarget.quote.reference} · {quoteActionTarget.quote.title} · {statusLabel(quoteActionTarget.targetStatus)}</p><div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setQuoteActionTarget(null)}>{t("common.cancel")}</Button><Button variant="destructive" disabled={busy} onClick={() => void transitionQuote(quoteActionTarget.quote, quoteActionTarget.targetStatus)}>{busy ? hotfix.busy : t("common.confirm")}</Button></div></div> : null}
      </Dialog>
    </ModuleWorkspace>
  );
}
