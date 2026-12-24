"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ClipboardCheck, Eye, PackageSearch, Sigma, Truck, XCircle } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import {
  professionalErpDate,
  professionalErpEnumLabel,
  professionalErpT,
  useProfessionalErpLocale,
} from "@/components/enterprise/professional/professional-erp-i18n";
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
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { notifyToast } from "@/lib/client-toast";
import { InventoryQuantityTotalsDialog } from "@/components/enterprise/professional/inventory-quantity-totals-dialog";
import { InventoryStockGovernance } from "@/components/enterprise/professional/inventory-stock-governance";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { FilterChip } from "@/components/workspace/view-switch";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import { ModuleHeader, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";
import type { InventoryQuantityTotal } from "@/lib/enterprise/inventory/availability-analytics";
import type { TransferUnitConversion } from "@/lib/enterprise/inventory/transfer-unit-conversion";
import { inventoryQuantityExportValue, inventoryQuantityStep, isInventoryQuantityInputValid, localizeInventoryQuantity } from "@/lib/enterprise/inventory/quantity-display";

type Member = { id: string; label: string; role: string; positionTitle: string | null };
type Warehouse = { id: string; code: string; name: string; siteId: string };
type Location = { id: string; code: string; name: string; warehouseId: string };
type InventoryChoice = { id: string; code: string; sku: string | null; name: string; minimumQuantity: string | number | null; unitOfMeasure: { symbol: string | null; decimalScale: number } | null };
type Lookups = { members: Member[]; warehouses: Warehouse[]; locations: Location[]; inventoryItems: InventoryChoice[] };
type InventoryItem = {
  id: string;
  quantityOnHand: number;
  quantityOnHandExact?: string;
  quantityReservedExact?: string;
  quantityAvailableExact?: string;
  quantityReserved: number;
  quantityAvailable: number;
  isLowStock: boolean;
  minimumQuantity: string | number | null;
  catalogItem: { id: string; code: string; sku: string | null; name: string; unitOfMeasure: { symbol: string | null; decimalScale: number } | null; category: { name: string } | null };
  balances: Array<{ id: string; quantityOnHand: string | number; quantityReserved: string | number; warehouse: { id: string; code: string; name: string }; storageLocation: { id: string; code: string; name: string } | null; stockLot: { id: string; lotNumber: string; expiryDate: string | null } | null }>;
};
type StockAnalytics = { quantityTotals?: InventoryQuantityTotal[]; generalQuantityTotals?: InventoryQuantityTotal[]; pageQuantityTotals?: InventoryQuantityTotal[] };
type TransferConversionChoice = Pick<TransferUnitConversion, "sourceUnitId" | "sourceCode" | "sourceScale" | "targetCode" | "targetScale" | "factor" | "version"> & { sourceName: string };
type TransferLine = {
  id: string;
  inventoryItemId: string;
  quantity: string | number;
  sourceLocationId: string | null;
  destinationLocationId: string | null;
  unitConversionJson?: TransferUnitConversion | null;
  inventoryItem?: { catalogItem: { code: string; name: string } };
};
type Transfer = {
  id: string;
  reference: string;
  status: string;
  revision: number;
  requestedAt: string;
  approvedByUserId: string | null;
  sourceWarehouse: { id: string; code: string; name: string };
  destinationWarehouse: { id: string; code: string; name: string };
  lines: TransferLine[];
};
type Count = {
  id: string;
  reference: string;
  status: string;
  countType: string;
  revision: number;
  plannedAt: string | null;
  submittedAt: string | null;
  approvedByUserId: string | null;
  warehouseId: string;
  storageLocationId: string | null;
  lines: Array<{ id: string; inventoryItemId: string; expectedQuantity: string | number; countedQuantity: string | number | null; varianceQuantity: string | number | null }>;
};
type Adjustment = {
  lossReason?: string | null;
  id: string;
  reference: string;
  status: string;
  revision: number;
  inventoryItemId: string;
  warehouseId: string;
  storageLocationId: string | null;
  adjustmentType: string;
  quantity: string | number;
  reason: string;
  requestedByUserId: string;
  approvedByUserId: string | null;
  inventoryItem?: { catalogItem?: { code: string; sku: string | null; name: string } };
};
type DecisionTarget = { kind: "TRANSFER" | "COUNT" | "ADJUSTMENT"; entity: Transfer | Count | Adjustment; decision: "APPROVE" | "REJECT" };

const INVENTORY_TABS = ["STOCK", "LOTS", "TRANSFERS", "COUNTS", "ADJUSTMENTS"] as const;
type InventoryTab = (typeof INVENTORY_TABS)[number];
/** The parameter of `enterpriseApprovalTargetDeepLink` that names the operation to open. */
const DETAIL_PARAMETER: Partial<Record<InventoryTab, string>> = { TRANSFERS: "transfer", COUNTS: "count", ADJUSTMENTS: "adjustment" };
const PENDING_STATUS: Partial<Record<InventoryTab, string>> = { TRANSFERS: "PENDING_APPROVAL", COUNTS: "SUBMITTED", ADJUSTMENTS: "PENDING_APPROVAL" };

/** The statuses an operation can really take: a count is submitted, a transfer travels. */
const INVENTORY_STATUSES: Partial<Record<InventoryTab, string[]>> = {
  TRANSFERS: ["PENDING_APPROVAL", "IN_TRANSIT", "COMPLETED", "REJECTED", "CANCELLED"],
  COUNTS: ["SUBMITTED", "COMPLETED", "REJECTED", "CANCELLED"],
  ADJUSTMENTS: ["PENDING_APPROVAL", "COMPLETED", "REJECTED", "CANCELLED"],
};

function statusTone(status: string) {
  if (["APPROVED", "COMPLETED", "CLOSED"].includes(status)) return "success" as const;
  if (["PENDING_APPROVAL", "SUBMITTED", "IN_TRANSIT", "OPEN", "COUNTING"].includes(status)) return "warning" as const;
  if (["REJECTED", "CANCELLED"].includes(status)) return "danger" as const;
  return "neutral" as const;
}

const ACTION_ICONS = { transfer: Truck, count: ClipboardCheck, adjustment: PackageSearch } as const;
function MainActionIcon({ kind }: { kind: keyof typeof ACTION_ICONS }) {
  const Icon = ACTION_ICONS[kind];
  return <Icon aria-hidden="true" />;
}

/** Nothing recorded yet, or nothing left by the filters: two different messages. */
function NoResult({ filtered, title, description }: { filtered: boolean; title: string; description: string }) {
  const locale = useProfessionalErpLocale();
  return <EmptyState compact title={filtered ? professionalErpT(locale, "inventory.noMatch") : title} description={filtered ? professionalErpT(locale, "inventory.noMatchDescription") : description} />;
}

export function EnterpriseInventoryOperationsWorkspace({ organizationId, organizationName }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition }) {
  const locale = useProfessionalErpLocale();
  const t = useCallback((key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => professionalErpT(locale, key, values), [locale]);
  const suffix = (count: number) => (count === 1 ? "" : "s");
  const quantity = (value: string | number, symbol?: string | null, scale?: number) => {
    if (scale === undefined) return `${localizeInventoryQuantity(String(value), locale)} ${symbol || ""}`.trim();
    const raw = String(value);
    const parts = /^(-?)(\d+)(?:\.(\d+))?$/.exec(raw);
    if (!parts) return raw;
    const actual = (parts[3] || "").replace(/0+$/, "").length;
    const precision = Math.max(actual, scale);
    const whole = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { maximumFractionDigits: 0 }).format(BigInt(parts[2]));
    const fraction = (parts[3] || "").slice(0, precision).padEnd(precision, "0");
    const formatted = parts[1] + whole + (precision ? (locale === "en" ? "." : ",") + fraction : "");
    const warning = actual > scale ? (locale === "fr" ? " · Précision à vérifier" : " · Precision needs review") : "";
    return `${formatted} ${symbol || ""}`.trim() + warning;
  };
  const memberLabel = (item: Member) => `${item.label} · ${item.positionTitle || professionalErpEnumLabel(locale, "role", item.role)}`;
  // The address holds the view: approvals, alerts and notifications lead to the right one, and a reload keeps it.
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab") as InventoryTab | null;
  const tab: InventoryTab = searchParams.has("lotId") || searchParams.has("custodyId") ? "LOTS" : requestedTab && INVENTORY_TABS.includes(requestedTab) ? requestedTab : "STOCK";
  const requestedDetailId = searchParams.get(DETAIL_PARAMETER[tab] || "");
  const openedDetailId = useRef<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [stockWarehouseId, setStockWarehouseId] = useState("");
  const [stockLowOnly, setStockLowOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lookups, setLookups] = useState<Lookups>({ members: [], warehouses: [], locations: [], inventoryItems: [] });
  const [mainActionSlot, setMainActionSlot] = useState<HTMLElement | null>(null);
  const [totalsOpen, setTotalsOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [countOpen, setCountOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [detail, setDetail] = useState<InventoryItem | Transfer | Count | Adjustment | null>(null);
  const [decisionTarget, setDecisionTarget] = useState<DecisionTarget | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<Transfer | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sourceWarehouseId, setSourceWarehouseId] = useState("");
  const [transferInventoryId, setTransferInventoryId] = useState("");
  const [transferLotId, setTransferLotId] = useState("");
  const [transferLots, setTransferLots] = useState<Array<{ id: string; lotNumber: string; expiryDate: string | null; quantityAvailable: string }>>([]);
  const [transferConversions, setTransferConversions] = useState<TransferConversionChoice[]>([]);
  const [transferSourceUnitId, setTransferSourceUnitId] = useState("");
  const [destinationWarehouseId, setDestinationWarehouseId] = useState("");
  const [countWarehouseId, setCountWarehouseId] = useState("");
  const [countInventoryId, setCountInventoryId] = useState("");
  const [adjustWarehouseId, setAdjustWarehouseId] = useState("");
  const [adjustInventoryId, setAdjustInventoryId] = useState("");
  const [adjustLossReason,setAdjustLossReason]=useState("");
  const [adjustLots, setAdjustLots] = useState<Array<{ id: string; lotNumber: string; expiryDate: string | null; quantityAvailable: string; status?:string }>>([]);
  useEffect(() => {
    if (!adjustWarehouseId || !adjustInventoryId) { setAdjustLots([]); return; }
    const controller = new AbortController();
    setAdjustLots([]);
    const query = new URLSearchParams({ warehouseId: adjustWarehouseId, inventoryItemId: adjustInventoryId, ...(adjustLossReason ? {purpose:"write-off"} : {}) });
    void fetch(`/api/enterprise/${organizationId}/stock-transfers/lots?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const body = await response.json().catch(() => null) as { items?: typeof adjustLots } | null; if (!response.ok || !body?.items) throw new Error("LOT_LOOKUP_FAILED"); if (!controller.signal.aborted) setAdjustLots(body.items); })
      .catch(() => { if (!controller.signal.aborted) setAdjustLots([]); });
    return () => controller.abort();
  }, [organizationId, adjustWarehouseId, adjustInventoryId,adjustLossReason]);
  useEffect(() => {
    setTransferLotId("");
    setTransferLots([]);
    setTransferConversions([]);
    setTransferSourceUnitId("");
    if (!sourceWarehouseId || !transferInventoryId) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ warehouseId: sourceWarehouseId, inventoryItemId: transferInventoryId, includeUnitConversions: "1" });
    void fetch(`/api/enterprise/${organizationId}/stock-transfers/lots?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as { items?: typeof transferLots; conversions?: typeof transferConversions } | null;
        if (!response.ok || !body?.items) throw new Error("STOCK_TRANSFER_LOT_LOOKUP_FAILED");
        if (!controller.signal.aborted) {
          setTransferLots(body.items);
          if (body.conversions) setTransferConversions(body.conversions);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setTransferLots([]); });
    return () => controller.abort();
  }, [organizationId, sourceWarehouseId, transferInventoryId]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/enterprise/${organizationId}/operational-lookups?module=INVENTORY_LOGISTICS`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as Lookups & { message?: string } | null;
        if (!response.ok || !body) throw new Error(body?.message || t("inventory.selectorsUnavailable"));
        if (active) setLookups({ members: body.members || [], warehouses: body.warehouses || [], locations: body.locations || [], inventoryItems: body.inventoryItems || [] });
      })
      .catch((error) => { if (active) notifyToast({ title: t("inventory.selectorsUnavailable"), description: error instanceof Error ? error.message : t("inventory.selectorsUnavailable"), tone: "error" }); });
    return () => { active = false; };
  }, [organizationId, refreshKey, t]);

  // The search and the filters belong to the open view: the other tabs keep their real totals.
  const paramsFor = (view: InventoryTab) => {
    const active = tab === view;
    const value = new URLSearchParams({ page: String(active ? page : 1), pageSize: "25" });
    if (!active) return value;
    if (search.trim()) value.set("search", search.trim());
    if (view === "STOCK") {
      if (stockWarehouseId) value.set("warehouseId", stockWarehouseId);
      if (stockLowOnly) value.set("lowStock", "true");
      return value;
    }
    if (status) value.set("status", status);
    if (dateFrom) value.set("dateFrom", dateFrom);
    if (dateTo) value.set("dateTo", dateTo);
    return value;
  };
  const stock = useProfessionalCollection<InventoryItem, StockAnalytics>({ endpoint: `/api/enterprise/${organizationId}/inventory`, params: paramsFor("STOCK"), refreshKey });
  const transfers = useProfessionalCollection<Transfer>({ endpoint: `/api/enterprise/${organizationId}/stock-transfers`, params: paramsFor("TRANSFERS"), refreshKey });
  const counts = useProfessionalCollection<Count>({ endpoint: `/api/enterprise/${organizationId}/inventory-counts`, params: paramsFor("COUNTS"), refreshKey });
  const adjustments = useProfessionalCollection<Adjustment>({ endpoint: `/api/enterprise/${organizationId}/stock-adjustments`, params: paramsFor("ADJUSTMENTS"), refreshKey });
  const activeCollection = tab === "TRANSFERS" ? transfers : tab === "COUNTS" ? counts : tab === "ADJUSTMENTS" ? adjustments : stock;
  const operations: Array<Transfer | Count | Adjustment> = tab === "TRANSFERS" ? transfers.items : tab === "COUNTS" ? counts.items : tab === "ADJUSTMENTS" ? adjustments.items : [];
  const requestedDetail = requestedDetailId ? operations.find((item) => item.id === requestedDetailId) : undefined;
  useEffect(() => {
    if (!requestedDetail || openedDetailId.current === requestedDetail.id) return;
    openedDetailId.current = requestedDetail.id;
    setDetail(requestedDetail);
  }, [requestedDetail]);

  function resetFilters() { setStatus(""); setStockWarehouseId(""); setStockLowOnly(false); setDateFrom(""); setDateTo(""); setPage(1); }
  function openTab(next: InventoryTab) {
    if (next === tab) return;
    resetFilters();
    setSearch("");
    // `null`: with the state of the router itself, Next.js would not pass the new address on to `useSearchParams`.
    window.history.replaceState(null, "", next === "STOCK" ? window.location.pathname : `${window.location.pathname}?tab=${next}`);
  }

  const sourceLocations = lookups.locations.filter((item) => item.warehouseId === sourceWarehouseId);
  const destinationLocations = lookups.locations.filter((item) => item.warehouseId === destinationWarehouseId);
  const countLocations = lookups.locations.filter((item) => item.warehouseId === countWarehouseId);
  const adjustLocations = lookups.locations.filter((item) => item.warehouseId === adjustWarehouseId);
  const unitsByItem = useMemo(() => new Map(lookups.inventoryItems.map((item) => [item.id, item.unitOfMeasure])), [lookups.inventoryItems]);
  const selectedTransferConversion = transferConversions.find(row => row.sourceUnitId === transferSourceUnitId);
  const transferStep = inventoryQuantityStep(selectedTransferConversion?.sourceScale ?? unitsByItem.get(transferInventoryId)?.decimalScale);
  const countStep = inventoryQuantityStep(unitsByItem.get(countInventoryId)?.decimalScale);
  const adjustmentStep = inventoryQuantityStep(unitsByItem.get(adjustInventoryId)?.decimalScale);

  function resetTransfer() { setSourceWarehouseId(""); setDestinationWarehouseId(""); setTransferInventoryId(""); setTransferLotId(""); }
  function resetCount() { setCountWarehouseId(""); setCountInventoryId(""); }
  function resetAdjustment() { setAdjustWarehouseId(""); setAdjustInventoryId(""); setAdjustLots([]); setAdjustLossReason(""); }

  function readFormQuantity(form: FormData, field: string, positive = true, conversionScale?: number) {
    const value = String(form.get(field) ?? "").trim();
    const unit = unitsByItem.get(String(form.get("inventoryItemId") ?? ""));
    if (isInventoryQuantityInputValid(value, conversionScale ?? unit?.decimalScale, positive)) return value;
    notifyToast(t("inventory.quantityPrecisionInvalid"), "error");
    return null;
  }

  async function createTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const transferQuantity = readFormQuantity(form, "quantity", true, selectedTransferConversion?.sourceScale);
    if (transferQuantity === null) return;
    setSubmitting(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/stock-transfers`, {
        sourceWarehouseId: String(form.get("sourceWarehouseId") || ""),
        destinationWarehouseId: String(form.get("destinationWarehouseId") || ""),
        approverUserId: String(form.get("approverUserId") || ""),
        notes: String(form.get("notes") || "") || null,
        lines: [{
          inventoryItemId: String(form.get("inventoryItemId") || ""),
          stockLotId: String(form.get("stockLotId") || "") || null,
          sourceLocationId: String(form.get("sourceLocationId") || "") || null,
          destinationLocationId: String(form.get("destinationLocationId") || "") || null,
          quantity: transferQuantity,
          ...(selectedTransferConversion ? { sourceUnitId: selectedTransferConversion.sourceUnitId, expectedConversionVersion: selectedTransferConversion.version } : {}),
        }],
      });
      setTransferOpen(false); resetTransfer(); openTab("TRANSFERS"); setRefreshKey((value) => value + 1); notifyToast(t("inventory.transferSubmitted"), "success");
    } catch (error) { notifyToast({ title: t("inventory.transferCreateFailed"), description: error instanceof Error ? error.message : t("inventory.transferCreateFailed"), tone: "error" }); }
    finally { setSubmitting(false); }
  }

  function transferLineQuantity(line: TransferLine, withUnit = true) {
    const conversion = line.unitConversionJson;
    if (!conversion) return quantity(line.quantity, withUnit ? unitsByItem.get(line.inventoryItemId)?.symbol : undefined);
    return t("inventory.transferConversionDetail", {
      source: quantity(conversion.sourceQuantity, conversion.sourceCode, conversion.sourceScale),
      stock: quantity(line.quantity, conversion.targetCode, conversion.targetScale),
      version: conversion.version,
      factor: localizeInventoryQuantity(conversion.factor, locale),
    });
  }

  async function createCount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const countedQuantity = readFormQuantity(form, "countedQuantity", false);
    if (countedQuantity === null) return;
    setSubmitting(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/inventory-counts`, {
        warehouseId: String(form.get("warehouseId") || ""),
        storageLocationId: String(form.get("storageLocationId") || "") || null,
        countType: String(form.get("countType") || "FULL"),
        approverUserId: String(form.get("approverUserId") || ""),
        notes: String(form.get("notes") || "") || null,
        lines: [{ inventoryItemId: String(form.get("inventoryItemId") || ""), countedQuantity, notes: String(form.get("lineNotes") || "") || null }],
      });
      setCountOpen(false); resetCount(); openTab("COUNTS"); setRefreshKey((value) => value + 1); notifyToast(t("inventory.countCreated"), "success");
    } catch (error) { notifyToast({ title: t("inventory.countCreateFailed"), description: error instanceof Error ? error.message : t("inventory.countCreateFailed"), tone: "error" }); }
    finally { setSubmitting(false); }
  }

  async function createAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const adjustmentQuantity = readFormQuantity(form, "quantity");
    if (adjustmentQuantity === null) return;
    setSubmitting(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/stock-adjustments`, {
        inventoryItemId: String(form.get("inventoryItemId") || ""),
        warehouseId: String(form.get("warehouseId") || ""),
        storageLocationId: String(form.get("storageLocationId") || "") || null,
        stockLotId: String(form.get("stockLotId") || "") || null,
        adjustmentType: adjustLossReason ? "OUT" : String(form.get("adjustmentType") || "IN"),
        ...(adjustLossReason ? {lossReason:adjustLossReason} : {}),
        quantity: adjustmentQuantity,
        reason: String(form.get("reason") || ""),
        approverUserId: String(form.get("approverUserId") || ""),
        idempotencyKey: crypto.randomUUID(),
      });
      setAdjustOpen(false); resetAdjustment(); openTab("ADJUSTMENTS"); setRefreshKey((value) => value + 1); notifyToast(t("inventory.adjustmentPending"), "success");
    } catch (error) { notifyToast({ title: t("inventory.adjustmentCreateFailed"), description: error instanceof Error ? error.message : t("inventory.adjustmentCreateFailed"), tone: "error" }); }
    finally { setSubmitting(false); }
  }

  async function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decisionTarget) return;
    const form = new FormData(event.currentTarget);
    const comment = String(form.get("comment") || "").trim();
    if (decisionTarget.decision === "REJECT" && !comment) {
      notifyToast(t("inventory.rejectionReasonRequired"), "warning");
      return;
    }
    const entity = decisionTarget.entity;
    const endpoint = decisionTarget.kind === "TRANSFER"
      ? `stock-transfers/${entity.id}/decision`
      : decisionTarget.kind === "COUNT"
        ? `inventory-counts/${entity.id}/decision`
        : `stock-adjustments/${entity.id}/decision`;
    setSubmitting(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/${endpoint}`, { decision: decisionTarget.decision, revision: entity.revision, comment: comment || null });
      setDecisionTarget(null); setDetail(null); setRefreshKey((value) => value + 1);
      notifyToast(decisionTarget.decision === "APPROVE" ? t("inventory.operationApproved") : t("inventory.operationRejected"), "success");
    } catch (error) { notifyToast({ title: t("inventory.decisionFailed"), description: error instanceof Error ? error.message : t("inventory.decisionFailed"), tone: "error" }); }
    finally { setSubmitting(false); }
  }

  function review(kind: DecisionTarget["kind"], entity: DecisionTarget["entity"], decision: DecisionTarget["decision"]) {
    setDecisionTarget({ kind, entity, decision });
  }

  async function receiveTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!receiptTarget) return;
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/stock-transfers/${receiptTarget.id}/receive`, {
        revision: receiptTarget.revision,
        comment: String(form.get("comment") || "").trim() || undefined,
      });
      setReceiptTarget(null);
      setDetail(null);
      setRefreshKey((value) => value + 1);
      notifyToast(locale === "fr" ? "Réception confirmée : le stock de destination est actualisé." : "Receipt confirmed: destination stock has been updated.", "success");
    } catch (error) {
      notifyToast({ title: locale === "fr" ? "Réception impossible" : "Receipt failed", description: error instanceof Error ? error.message : locale === "fr" ? "La réception a échoué." : "Receipt failed.", tone: "error" });
    } finally { setSubmitting(false); }
  }

  const transferActions = (item: Transfer): BusinessContextAction[] => [
    { id: "open", label: t("inventory.open"), icon: Eye, onSelect: () => setDetail(item) },
    ...(item.status === "IN_TRANSIT" ? [{ id: "receive", label: locale === "fr" ? "Confirmer la réception" : "Confirm receipt", icon: CheckCircle2, onSelect: () => setReceiptTarget(item) }] : []),
    ...(item.status === "PENDING_APPROVAL" ? [
      { id: "approve", label: t("inventory.approve"), icon: CheckCircle2, onSelect: () => review("TRANSFER", item, "APPROVE") },
      { id: "reject", label: t("inventory.reject"), icon: XCircle, destructive: true, onSelect: () => review("TRANSFER", item, "REJECT") },
    ] : []),
  ];
  const countActions = (item: Count): BusinessContextAction[] => [
    { id: "open", label: t("inventory.open"), icon: Eye, onSelect: () => setDetail(item) },
    ...(item.status === "SUBMITTED" ? [
      { id: "approve", label: t("inventory.approveVariances"), icon: CheckCircle2, onSelect: () => review("COUNT", item, "APPROVE") },
      { id: "reject", label: t("inventory.reject"), icon: XCircle, destructive: true, onSelect: () => review("COUNT", item, "REJECT") },
    ] : []),
  ];
  const adjustmentActions = (item: Adjustment): BusinessContextAction[] => [
    { id: "open", label: t("inventory.open"), icon: Eye, onSelect: () => setDetail(item) },
    ...(item.status === "PENDING_APPROVAL" ? [
      { id: "approve", label: t("inventory.approve"), icon: CheckCircle2, onSelect: () => review("ADJUSTMENT", item, "APPROVE") },
      { id: "reject", label: t("inventory.reject"), icon: XCircle, destructive: true, onSelect: () => review("ADJUSTMENT", item, "REJECT") },
    ] : []),
  ];

  // The person who opens an operation from an approval decides from there, with the actions of its menu.
  const detailActions = (detail && "sourceWarehouse" in detail ? transferActions(detail) : detail && "countType" in detail ? countActions(detail) : detail && "adjustmentType" in detail ? adjustmentActions(detail) : [])
    .filter((action) => action.id !== "open").sort((left, right) => Number(Boolean(right.destructive)) - Number(Boolean(left.destructive)));
  const stockStatusLabel = (low: boolean, available: number) => low ? t("inventory.lowStock") : available > 0 ? t("inventory.available") : locale === "en" ? "No sellable stock" : "Aucun stock vendable";
  const inventoryStatusItems = [{ id: "", label: t("inventory.allStatuses") }, ...(INVENTORY_STATUSES[tab] || []).map((id) => ({ id, label: professionalErpEnumLabel(locale, "inventoryStatus", id) }))];
  const countTypeItems = ["FULL", "CYCLE", "SPOT"].map((id) => ({ id, label: professionalErpEnumLabel(locale, "countType", id) }));
  const adjustmentItems = ["IN", "OUT"].map((id) => ({ id, label: professionalErpEnumLabel(locale, "adjustmentType", id) }));
  const warehouseItems = [{ id: "", label: t("inventory.select") }, ...lookups.warehouses.map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` }))];
  const inventoryItemChoices = [{ id: "", label: t("inventory.select") }, ...lookups.inventoryItems.map((item) => ({ id: item.id, label: `${item.code}${item.sku ? ` / ${item.sku}` : ""} · ${item.name}` }))];
  const approverItems = [{ id: "", label: t("inventory.selectOtherPerson") }, ...lookups.members.map((item) => ({ id: item.id, label: memberLabel(item) }))];

  const sectionTitle = tab === "STOCK" ? t("inventory.stockSection") : tab === "TRANSFERS" ? t("inventory.transferSection") : tab === "COUNTS" ? t("inventory.countSection") : t("inventory.adjustmentSection");
  const warehouseLabel = lookups.warehouses.find((item) => item.id === stockWarehouseId)?.name || t("inventory.selectedWarehouse");
  const statusLabel = inventoryStatusItems.find((item) => item.id === status)?.label || status;
  const quickStatuses = [PENDING_STATUS[tab], ...(tab === "TRANSFERS" ? ["IN_TRANSIT"] : [])].filter((value): value is string => Boolean(value));
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  // A total that has not been read is left out: a zero would be a false figure.
  const known = <V,>(collection: { loading: boolean; error: string; items: unknown[] }, value: V) => collection.error || (collection.loading && !collection.items.length) ? undefined : value;
  const chip = (label: string, count?: number) => count === undefined ? label : `${label} · ${count}`;
  const pending = (view: InventoryTab, count = 0) => tab !== view && count > 0 ? t("inventory.waiting", { count }) : undefined;
  const applied = [
    ...(tab === "STOCK" && stockWarehouseId ? [{ key: "warehouse", label: warehouseLabel, onRemove: () => { setStockWarehouseId(""); setPage(1); } }] : []),
    ...(status && !quickStatuses.includes(status) ? [{ key: "status", label: statusLabel, onRemove: () => { setStatus(""); setPage(1); } }] : []),
    ...(dateFrom || dateTo ? [{ key: "period", label: periodLabel, onRemove: () => { setDateFrom(""); setDateTo(""); setPage(1); } }] : []),
  ];
  const creation = {
    transfer: { label: t("inventory.newTransfer"), open: () => setTransferOpen(true) },
    count: { label: t("inventory.newCount"), open: () => setCountOpen(true) },
    adjustment: { label: t("inventory.adjustment"), open: () => setAdjustOpen(true) },
  };
  // One main action, the one of the open view. "Lots" puts its own in the same place.
  const mainAction = tab === "LOTS" ? null : tab === "COUNTS" ? "count" : tab === "ADJUSTMENTS" ? "adjustment" : "transfer";

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact
      title={t("inventory.title")}
      primaryAction={mainAction ? <Button onClick={creation[mainAction].open} className="min-w-11"><MainActionIcon kind={mainAction} /><span className="max-[374px]:sr-only">{creation[mainAction].label}</span></Button> : <div ref={setMainActionSlot} />}
      secondaryActions={<>{(["adjustment", "count", "transfer"] as const).filter((kind) => kind !== mainAction).map((kind) => <Button key={kind} variant="outline" onClick={creation[kind].open}><MainActionIcon kind={kind} />{creation[kind].label}</Button>)}</>}
    />
    <ProfessionalTabs label={t("inventory.views")} value={tab} onChange={openTab} items={[
      { id: "STOCK", label: t("inventory.tabStock"), count: known(stock, stock.pagination.total) },
      { id: "LOTS", label: t("inventory.tabLots") },
      { id: "TRANSFERS", label: t("inventory.tabTransfers"), count: known(transfers, transfers.pagination.total), attention: pending("TRANSFERS", transfers.metrics.pending) },
      { id: "COUNTS", label: t("inventory.tabCounts"), count: known(counts, counts.pagination.total), attention: pending("COUNTS", counts.metrics.pending) },
      { id: "ADJUSTMENTS", label: t("inventory.tabAdjustments"), count: known(adjustments, adjustments.pagination.total), attention: pending("ADJUSTMENTS", adjustments.metrics.pending) },
    ]} />
    {tab === "LOTS" ? <InventoryStockGovernance key={`${searchParams.get("lotId") || ""}:${searchParams.get("custodyId") || ""}`} organizationId={organizationId} organizationName={organizationName} locale={locale} warehouses={lookups.warehouses} mainActionSlot={mainActionSlot} /> : <>
      <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
        search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={tab === "STOCK" ? t("inventory.search") : tab === "ADJUSTMENTS" ? t("inventory.searchAdjustment") : t("inventory.searchReference")} />}
        controls={<ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={sectionTitle}
          endpoint={`/api/enterprise/${organizationId}/${tab === "STOCK" ? "inventory" : tab === "TRANSFERS" ? "stock-transfers" : tab === "COUNTS" ? "inventory-counts" : "stock-adjustments"}`}
          filters={tab === "STOCK" ? { search, warehouseId: stockWarehouseId, lowStock: stockLowOnly ? "true" : "" } : { search, status, dateFrom, dateTo }}
          reportFilters={[
            ...(search.trim() ? [{ label: t("inventory.reportSearch"), value: search.trim() }] : []),
            ...(tab === "STOCK" ? [{ label: t("inventory.reportWarehouse"), value: stockWarehouseId ? warehouseLabel : t("inventory.allWarehouses") }] : []),
            ...(tab === "STOCK" && stockLowOnly ? [{ label: t("inventory.reportThreshold"), value: t("inventory.lowStockOnly") }] : []),
            ...(status ? [{ label: t("inventory.reportStatus"), value: statusLabel }] : []),
            ...(periodLabel ? [{ label: t("inventory.reportPeriod"), value: periodLabel }] : []),
          ]}
          status={status} statuses={tab !== "STOCK" ? inventoryStatusItems : undefined}
          onStatusChange={tab !== "STOCK" ? (value) => { setStatus(value); setPage(1); } : undefined}
          dateFrom={dateFrom} dateTo={dateTo}
          onDateChange={tab !== "STOCK" ? (from, to) => { setDateFrom(from); setDateTo(to); setPage(1); } : undefined}
          folded={{
            applied, onReset: resetFilters, resultCount: activeCollection.pagination.total,
            quick: tab === "STOCK"
              ? <FilterChip active={stockLowOnly} onSelect={() => { setStockLowOnly((value) => !value); setPage(1); }}>{chip(t("inventory.lowStock"), known(stock, stock.metrics.lowStockCount || 0))}</FilterChip>
              : quickStatuses.map((value) => <FilterChip key={value} active={status === value} onSelect={() => { setStatus(status === value ? "" : value); setPage(1); }}>{value === PENDING_STATUS[tab] ? chip(t("inventory.toValidate"), known(activeCollection, activeCollection.metrics.pending || 0)) : professionalErpEnumLabel(locale, "inventoryStatus", value)}</FilterChip>),
            filters: tab === "STOCK" ? <>
              <Field label={t("inventory.reportWarehouse")}><select data-testid="inventory-register-warehouse" value={stockWarehouseId} onChange={(event) => { setStockWarehouseId(event.target.value); setPage(1); }} className="h-11 w-full min-w-0 max-w-full truncate rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base text-dtsc-ink md:text-sm">
                <option value="">{t("inventory.allWarehouses")}</option>
                {lookups.warehouses.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
              </select></Field>
              <label className="flex min-h-11 min-w-0 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" checked={stockLowOnly} onChange={(event) => { setStockLowOnly(event.target.checked); setPage(1); }} className="size-5 shrink-0" />{t("inventory.lowStockOnly")}</label>
            </> : undefined,
            menu: tab === "STOCK" ? [{ key: "totals", label: t("inventory.totals"), icon: Sigma, onSelect: () => setTotalsOpen(true) }] : [],
          }}
          columns={tab === "STOCK" ? [
            { key: "code", labelFr: "Code", labelEn: "Code", get: (row) => String((row.catalogItem as InventoryItem["catalogItem"] | null)?.code || "") },
            { key: "sku", labelFr: "SKU", labelEn: "SKU", get: (row) => String((row.catalogItem as InventoryItem["catalogItem"] | null)?.sku || "") },
            { key: "item", labelFr: "Article", labelEn: "Item", get: (row) => String((row.catalogItem as InventoryItem["catalogItem"] | null)?.name || "") },
            { key: "unit", labelFr: "Unité", labelEn: "Unit", get: (row) => String((row.catalogItem as InventoryItem["catalogItem"] | null)?.unitOfMeasure?.symbol || "") },
            { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => stockStatusLabel(Boolean(row.isLowStock), Number(row.quantityAvailable || 0)) },
            { key: "onHand", labelFr: "Stock physique", labelEn: "On-hand stock", get: (row) => inventoryQuantityExportValue(String(row.quantityOnHandExact ?? row.quantityOnHand ?? 0)) },
            { key: "reserved", labelFr: "Réservations et retenues", labelEn: "Reservations and holds", get: (row) => inventoryQuantityExportValue(String(row.quantityReservedExact ?? row.quantityReserved ?? 0)) },
            { key: "available", labelFr: "Stock vendable", labelEn: "Sellable stock", get: (row) => inventoryQuantityExportValue(String(row.quantityAvailableExact ?? row.quantityAvailable ?? 0)) },
          ] : tab === "TRANSFERS" ? [
            { key: "reference", labelFr: "Référence", labelEn: "Reference", get: row => String(row.reference || "") },
            { key: "status", labelFr: "Statut", labelEn: "Status", get: row => professionalErpEnumLabel(locale, "inventoryStatus", String(row.status || "")) },
            { key: "source", labelFr: "Entrepôt origine", labelEn: "Source warehouse", get: row => String((row.sourceWarehouse as Transfer["sourceWarehouse"] | null)?.name || "") },
            { key: "destination", labelFr: "Entrepôt destination", labelEn: "Destination warehouse", get: row => String((row.destinationWarehouse as Transfer["destinationWarehouse"] | null)?.name || "") },
            { key: "requested", labelFr: "Date de demande", labelEn: "Requested at", get: row => String(row.requestedAt || "") },
            { key: "quantities", labelFr: "Articles et quantités", labelEn: "Items and quantities", get: row => ((row.lines || []) as TransferLine[]).map(line => {
              const item = line.inventoryItem?.catalogItem;
              return [item?.code, item?.name, transferLineQuantity(line, false)].filter(Boolean).join(" · ");
            }).join(" | ") },
          ] : [
            { key: "reference", labelFr: "Référence / Code", labelEn: "Reference / Code", get: (row) => String(row.reference || (row.catalogItem as { code?: string } | null)?.code || "") },
            { key: "item", labelFr: "Article", labelEn: "Item", get: (row) => String((row.catalogItem as { name?: string } | null)?.name || (row.inventoryItem as { catalogItem?: { name?: string } } | null)?.catalogItem?.name || "") },
            { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => professionalErpEnumLabel(locale, "inventoryStatus", String(row.status || "")) },
            { key: "source", labelFr: "Entrepôt origine", labelEn: "Source warehouse", get: (row) => String((row.sourceWarehouse as { name?: string } | null)?.name || "") },
            { key: "destination", labelFr: "Entrepôt destination", labelEn: "Destination warehouse", get: (row) => String((row.destinationWarehouse as { name?: string } | null)?.name || "") },
            { key: "onHand", labelFr: "Stock physique", labelEn: "On-hand stock", get: (row) => Number(row.quantityOnHand || 0) },
            { key: "reserved", labelFr: "Réservations", labelEn: "Reserved stock", get: (row) => Number(row.quantityReserved || 0) },
            { key: "available", labelFr: "Disponible", labelEn: "Available stock", get: (row) => Number(row.quantityAvailable || 0) },
            { key: "quantity", labelFr: "Quantité ajustée", labelEn: "Adjusted quantity", get: (row) => Number(row.quantity || 0) },
            { key: "requested", labelFr: "Date de demande", labelEn: "Requested at", get: (row) => String(row.requestedAt || row.createdAt || "") },
          ]} />}
      />
      <ErpDesign2RegisterSection id="inventory-operation-register" hideHeading title={sectionTitle}>
        <div id="inventory-items" className="scroll-mt-24">
        {activeCollection.error ? <ProfessionalError message={activeCollection.error} /> : activeCollection.loading ? <ProfessionalLoading /> : tab === "STOCK" ? (
          stock.items.length ? <BusinessList ariaLabel={t("inventory.stockAria")}>{stock.items.map((item) => <BusinessListItem key={item.id} title={item.catalogItem.name}
            status={<span className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 sm:justify-end"><span className="min-w-0 break-words text-body font-semibold tabular-nums text-dtsc-ink">{t("inventory.availableQuantity", { value: quantity(item.quantityAvailableExact ?? item.quantityAvailable, item.catalogItem.unitOfMeasure?.symbol, item.catalogItem.unitOfMeasure?.decimalScale) })}</span>{item.isLowStock || item.quantityAvailable <= 0 ? <StatusBadge tone={item.isLowStock ? "danger" : "warning"}>{stockStatusLabel(item.isLowStock, item.quantityAvailable)}</StatusBadge> : null}</span>}
            meta={`${item.catalogItem.code} · ${t("inventory.reservedQuantity", { value: quantity(item.quantityReservedExact ?? item.quantityReserved, item.catalogItem.unitOfMeasure?.symbol, item.catalogItem.unitOfMeasure?.decimalScale) })}`}
            description={item.balances.map((balance) => `${balance.warehouse.name}${balance.storageLocation ? ` / ${balance.storageLocation.name}` : ""} : ${quantity(balance.quantityOnHand, item.catalogItem.unitOfMeasure?.symbol, item.catalogItem.unitOfMeasure?.decimalScale)}`).join(" · ") || t("inventory.noBalance")} onOpen={() => setDetail(item)} openLabel={t("inventory.openStock", { name: item.catalogItem.name })} />)}</BusinessList> : <NoResult filtered={Boolean(search.trim() || stockWarehouseId || stockLowOnly)} title={t("inventory.noTrackedItem")} description={t("inventory.noTrackedItemDescription")} />
        ) : tab === "TRANSFERS" ? (
          transfers.items.length ? <BusinessList ariaLabel={t("inventory.transfersAria")}>{transfers.items.map((item) => <BusinessListItem key={item.id} title={item.reference} status={<StatusBadge tone={statusTone(item.status)}>{professionalErpEnumLabel(locale, "inventoryStatus", item.status)}</StatusBadge>} meta={`${item.sourceWarehouse.name} → ${item.destinationWarehouse.name}`} description={`${t("inventory.lines", { count: item.lines.length, suffix: suffix(item.lines.length) })} · ${t("inventory.requestedOn", { date: professionalErpDate(item.requestedAt, locale) })}`} onOpen={() => setDetail(item)} openLabel={t("inventory.openOperation", { reference: item.reference })} actions={<ContextActions label={t("inventory.transferActions")} actions={transferActions(item)} />} />)}</BusinessList> : <NoResult filtered={Boolean(search.trim() || applied.length || status)} title={t("inventory.noTransfer")} description={t("inventory.noTransferDescription")} />
        ) : tab === "COUNTS" ? (
          counts.items.length ? <BusinessList ariaLabel={t("inventory.countsAria")}>{counts.items.map((item) => <BusinessListItem key={item.id} title={item.reference} status={<StatusBadge tone={statusTone(item.status)}>{professionalErpEnumLabel(locale, "inventoryStatus", item.status)}</StatusBadge>} meta={`${lookups.warehouses.find((warehouse) => warehouse.id === item.warehouseId)?.name || t("inventory.warehouse")} · ${professionalErpEnumLabel(locale, "countType", item.countType)}`} description={t("inventory.countedItems", { count: item.lines.length, suffix: suffix(item.lines.length) })} onOpen={() => setDetail(item)} openLabel={t("inventory.openOperation", { reference: item.reference })} actions={<ContextActions label={t("inventory.countActions")} actions={countActions(item)} />} />)}</BusinessList> : <NoResult filtered={Boolean(search.trim() || applied.length || status)} title={t("inventory.noCount")} description={t("inventory.noCountDescription")} />
        ) : adjustments.items.length ? <BusinessList ariaLabel={t("inventory.adjustmentsAria")}>{adjustments.items.map((item) => <BusinessListItem key={item.id} title={item.reference} status={<StatusBadge tone={statusTone(item.status)}>{professionalErpEnumLabel(locale, "inventoryStatus", item.status)}</StatusBadge>} meta={`${item.inventoryItem?.catalogItem?.code || "—"} · ${item.inventoryItem?.catalogItem?.name || t("inventory.item")}`} description={`${item.lossReason ? (locale==="fr"?"Perte de stock":"Stock loss") : professionalErpEnumLabel(locale, "adjustmentType", item.adjustmentType)} · ${quantity(item.quantity, unitsByItem.get(item.inventoryItemId)?.symbol)} · ${item.reason}`} onOpen={() => setDetail(item)} openLabel={t("inventory.openOperation", { reference: item.reference })} actions={<ContextActions label={t("inventory.adjustmentActions")} actions={adjustmentActions(item)} />} />)}</BusinessList> : <NoResult filtered={Boolean(search.trim() || applied.length || status)} title={t("inventory.noAdjustment")} description={t("inventory.noAdjustmentDescription")} />}
        </div>
      </ErpDesign2RegisterSection>
      {activeCollection.pagination.pageCount > 1 ? <div className="flex items-center justify-between gap-2 text-sm text-dtsc-muted"><span>{t("common.page", { current: page, total: activeCollection.pagination.pageCount })}</span><div className="flex gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{t("common.previous")}</Button><Button variant="outline" disabled={page >= activeCollection.pagination.pageCount} onClick={() => setPage((value) => value + 1)}>{t("common.next")}</Button></div></div> : null}
    </>}
    <p className="text-meta text-dtsc-muted">{t("inventory.descriptionSuffix")}</p>
    <ProfessionalHelp moduleCode="INVENTORY_LOGISTICS" />

    <InventoryQuantityTotalsDialog open={totalsOpen} onClose={() => setTotalsOpen(false)} locale={locale} totals={stock.extra} warehouseCount={stock.metrics.warehouseCount || 0} format={(row) => quantity(row.value, row.unit, row.decimalScale)} />

    <Dialog presentation="editor" open={transferOpen} onClose={() => { setTransferOpen(false); resetTransfer(); }} title={t("inventory.newTransferTitle")} description={t("inventory.newTransferDescription")} className="max-w-4xl"><form onSubmit={createTransfer} className="grid gap-5"><ProfessionalFormSection title={t("inventory.route")}><Field label={t("inventory.sourceWarehouse")}><NativeSelect name="sourceWarehouseId" required value={sourceWarehouseId} onChange={setSourceWarehouseId} items={warehouseItems} /></Field><Field label={t("inventory.targetWarehouse")}><NativeSelect name="destinationWarehouseId" required value={destinationWarehouseId} onChange={setDestinationWarehouseId} items={warehouseItems.filter((item) => !item.id || item.id !== sourceWarehouseId)} /></Field><Field label={t("inventory.approver")}><NativeSelect name="approverUserId" required items={approverItems} /></Field><Field label={t("inventory.reason")}><Input name="notes" /></Field></ProfessionalFormSection><ProfessionalFormSection title={t("inventory.itemAndQuantity")}><Field label={t("inventory.item")}><NativeSelect name="inventoryItemId" required value={transferInventoryId} onChange={setTransferInventoryId} items={inventoryItemChoices} /></Field>{transferConversions.length ? <Field label={t("inventory.transferInputUnit")} help={selectedTransferConversion ? t("inventory.transferConversionRatio", {
          source: selectedTransferConversion.sourceCode, target: selectedTransferConversion.targetCode,
          factor: localizeInventoryQuantity(selectedTransferConversion.factor, locale), version: selectedTransferConversion.version,
        }) : undefined}>
          <NativeSelect value={transferSourceUnitId} onChange={setTransferSourceUnitId} items={[
            { id: "", label: t("inventory.transferStockUnit") },
            ...transferConversions.map(unit => ({ id: unit.sourceUnitId, label: unit.sourceName + " · " + unit.sourceCode })),
          ]} />
        </Field> : null}
        <Field label={t("inventory.quantity")}><Input key={transferSourceUnitId || "stock"} name="quantity" type="number" min={transferStep} step={transferStep} max="1000000000" inputMode="decimal" disabled={!transferStep} required /></Field><Field label={locale === "fr" ? "Lot de départ" : "Source batch"}><NativeSelect name="stockLotId" value={transferLotId} onChange={setTransferLotId} items={[{ id: "", label: locale === "fr" ? "Sans lot / lot non suivi" : "No batch / not batch-tracked" }, ...transferLots.filter((lot) => Number(lot.quantityAvailable) > 0).map((lot) => ({ id: lot.id, label: `${lot.lotNumber} · ${lot.quantityAvailable}${lot.expiryDate ? ` · ${professionalErpDate(lot.expiryDate, locale)}` : ""}` }))]} disabled={!transferInventoryId || !sourceWarehouseId} /></Field><Field label={t("inventory.sourceLocation")}><NativeSelect name="sourceLocationId" disabled={!sourceWarehouseId} items={[{ id: "", label: t("inventory.notSpecified") }, ...sourceLocations.map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` }))]} /></Field><Field label={t("inventory.targetLocation")}><NativeSelect name="destinationLocationId" disabled={!destinationWarehouseId} items={[{ id: "", label: t("inventory.notSpecified") }, ...destinationLocations.map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` }))]} /></Field></ProfessionalFormSection><div className="sticky bottom-0 flex justify-end gap-2 border-t border-dtsc-border bg-dtsc-surface py-3"><Button type="button" variant="outline" onClick={() => { setTransferOpen(false); resetTransfer(); }}>{t("inventory.cancel")}</Button><Button type="submit" disabled={submitting || !sourceWarehouseId || !destinationWarehouseId || !transferStep}>{submitting ? t("common.submitting") : t("inventory.submitTransfer")}</Button></div></form></Dialog>

    <Dialog presentation="editor" open={countOpen} onClose={() => { setCountOpen(false); resetCount(); }} title={t("inventory.newCountTitle")} className="max-w-4xl"><form onSubmit={createCount} className="grid gap-5"><ProfessionalFormSection title={t("inventory.scopeResponsibility")}><Field label={t("inventory.warehouse")}><NativeSelect name="warehouseId" required value={countWarehouseId} onChange={setCountWarehouseId} items={warehouseItems} /></Field><Field label={t("inventory.sourceLocation")}><NativeSelect name="storageLocationId" disabled={!countWarehouseId} items={[{ id: "", label: t("inventory.notSpecified") }, ...countLocations.map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` }))]} /></Field><Field label={t("inventory.countType")}><NativeSelect name="countType" defaultValue="FULL" items={countTypeItems} /></Field><Field label={t("inventory.approver")}><NativeSelect name="approverUserId" required items={approverItems} /></Field><Field label={t("inventory.notes")}><Input name="notes" /></Field></ProfessionalFormSection><ProfessionalFormSection title={t("inventory.firstCount")}><Field label={t("inventory.item")}><NativeSelect name="inventoryItemId" required value={countInventoryId} onChange={setCountInventoryId} items={inventoryItemChoices} /></Field><Field label={t("inventory.countedQuantity")}><Input name="countedQuantity" type="number" min="0" step={countStep} max="1000000000" inputMode="decimal" disabled={!countStep} required /></Field><Field label={t("inventory.observation")}><Input name="lineNotes" /></Field></ProfessionalFormSection><div className="sticky bottom-0 flex justify-end gap-2 border-t border-dtsc-border bg-dtsc-surface py-3"><Button type="button" variant="outline" onClick={() => { setCountOpen(false); resetCount(); }}>{t("inventory.cancel")}</Button><Button type="submit" disabled={submitting || !countWarehouseId || !countStep}>{submitting ? t("common.submitting") : t("inventory.createCount")}</Button></div></form></Dialog>

    <Dialog presentation="editor" open={adjustOpen} onClose={() => { setAdjustOpen(false); resetAdjustment(); }} title={t("inventory.controlledAdjustment")} description={t("inventory.controlledAdjustmentDescription")} className="max-w-3xl">
      <form onSubmit={createAdjustment} className="grid gap-5">
        <ProfessionalFormSection title={t("inventory.adjustment")}>
          <Field label={t("inventory.item")}><NativeSelect name="inventoryItemId" required value={adjustInventoryId} onChange={setAdjustInventoryId} items={inventoryItemChoices} /></Field>
          <Field label={t("inventory.warehouse")}><NativeSelect name="warehouseId" required value={adjustWarehouseId} onChange={setAdjustWarehouseId} items={warehouseItems} /></Field>
          <Field label={locale === "fr" ? "Nature de l’opération" : "Operation purpose"} help={locale === "fr" ? "Une perte exige un lot identifié et une approbation indépendante. La sortie et sa valorisation ne sont enregistrées qu’après validation." : "Loss requires an identified batch and independent approval. Stock removal and valuation follow approval."}><NativeSelect name="lossReason" value={adjustLossReason} onChange={setAdjustLossReason} items={[{id:"",label:locale==="fr"?"Ajustement ordinaire":"Regular adjustment"},{id:"EXPIRY",label:locale==="fr"?"Péremption":"Expiry"},{id:"DAMAGE",label:locale==="fr"?"Avarie / détérioration":"Damage"},{id:"RECALL",label:locale==="fr"?"Rappel de lot":"Recall"},{id:"DESTRUCTION",label:locale==="fr"?"Destruction contrôlée":"Controlled disposal"}]} /></Field>
          <Field label={locale === "fr" ? "Lot d'entrée ou de sortie" : "Batch received or dispatched"} help={locale === "fr" ? "Sélectionnez le lot avec sa date de péremption. Obligatoire pour un produit suivi par lot ou péremption." : "Choose a batch and its expiry date. Required for batch/expiry-tracked items."}><NativeSelect key={adjustLossReason || "normal"} name="stockLotId" required={Boolean(adjustLossReason)} disabled={!adjustInventoryId || !adjustWarehouseId} items={[{ id: "", label: adjustLossReason ? (locale==="fr"?"Choisir un lot":"Choose batch") : (locale === "fr" ? "Sans lot" : "No batch") }, ...adjustLots.map((lot) => ({ id: lot.id, label: `${lot.lotNumber} · ${lot.quantityAvailable}${lot.expiryDate ? ` · ${professionalErpDate(lot.expiryDate, locale)}` : ""}${lot.status === "QUARANTINED" ? (locale==="fr"?" · Quarantaine":" · Quarantine") : lot.status === "BLOCKED" ? (locale==="fr"?" · Bloqué":" · Blocked") : ""}` }))]} /></Field>
          <Field label={t("inventory.sourceLocation")}><NativeSelect name="storageLocationId" disabled={!adjustWarehouseId} items={[{ id: "", label: t("inventory.notSpecified") }, ...adjustLocations.map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` }))]} /></Field>
          <Field label={t("inventory.direction")}>{adjustLossReason ? <p className="text-sm font-semibold text-dtsc-ink">{locale==="fr"?"Sortie pour perte":"Loss write-off"}</p> : <NativeSelect name="adjustmentType" defaultValue="IN" items={adjustmentItems} />}</Field>
          <Field label={t("inventory.quantity")}><Input name="quantity" type="number" min={adjustmentStep} step={adjustmentStep} max="1000000000" inputMode="decimal" disabled={!adjustmentStep} required /></Field>
          <Field label={t("inventory.reason")}><Input name="reason" minLength={adjustLossReason ? 8 : 3} required /></Field>
          <Field label={t("inventory.approver")}><NativeSelect name="approverUserId" required items={approverItems} /></Field>
        </ProfessionalFormSection>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-dtsc-border bg-dtsc-surface py-3"><Button type="button" variant="outline" onClick={() => { setAdjustOpen(false); resetAdjustment(); }}>{t("inventory.cancel")}</Button><Button type="submit" disabled={submitting || !adjustWarehouseId || !adjustmentStep}>{submitting ? t("common.submitting") : t("inventory.submitAdjustment")}</Button></div>
      </form>
    </Dialog>

    <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} title={detail && "reference" in detail ? detail.reference : detail && "catalogItem" in detail ? detail.catalogItem.name : t("inventory.operationalDetail")} footer={detailActions.length ? detailActions.map((action) => <Button key={action.id} type="button" variant={action.destructive ? "outline" : "default"} className={action.destructive ? "text-dtsc-danger" : undefined} onClick={() => { setDetail(null); action.onSelect(); }}>{action.label}</Button>) : undefined}>{detail && "status" in detail ? <div className="mb-3"><StatusBadge tone={statusTone(detail.status)}>{professionalErpEnumLabel(locale, "inventoryStatus", detail.status)}</StatusBadge></div> : null}{detail && "catalogItem" in detail ? <BusinessList ariaLabel={t("inventory.balancesAria")}>{detail.balances.map((balance) => <BusinessListItem key={balance.id} title={`${balance.warehouse.code} · ${balance.warehouse.name}`} meta={balance.storageLocation ? `${balance.storageLocation.code} · ${balance.storageLocation.name}` : t("inventory.noLocation")} description={balance.stockLot ? `${t("inventory.lot", { number: balance.stockLot.lotNumber })}${balance.stockLot.expiryDate ? ` · ${t("inventory.expiresOn", { date: professionalErpDate(balance.stockLot.expiryDate, locale) })}` : ""}` : t("inventory.noLot")} status={<StatusBadge>{quantity(balance.quantityOnHand, detail.catalogItem.unitOfMeasure?.symbol, detail.catalogItem.unitOfMeasure?.decimalScale)}</StatusBadge>} />)}</BusinessList> : detail && "sourceWarehouse" in detail ? <div className="grid gap-4"><p className="text-sm text-dtsc-muted">{detail.sourceWarehouse.name} → {detail.destinationWarehouse.name}</p><BusinessList ariaLabel={t("inventory.transferLines")}>{detail.lines.map((line) => <BusinessListItem key={line.id} title={lookups.inventoryItems.find((item) => item.id === line.inventoryItemId)?.name || t("inventory.item")} description={transferLineQuantity(line)} />)}</BusinessList></div> : detail && "countType" in detail ? <BusinessList ariaLabel={t("inventory.inventoryVariances")}>{detail.lines.map((line) => <BusinessListItem key={line.id} title={lookups.inventoryItems.find((item) => item.id === line.inventoryItemId)?.name || t("inventory.item")} meta={`${t("inventory.theoretical", { value: quantity(line.expectedQuantity, unitsByItem.get(line.inventoryItemId)?.symbol) })} · ${t("inventory.counted", { value: line.countedQuantity == null ? "—" : quantity(line.countedQuantity, unitsByItem.get(line.inventoryItemId)?.symbol) })}`} status={<StatusBadge tone={Number(line.varianceQuantity || 0) === 0 ? "success" : "warning"}>{t("inventory.variance", { value: line.varianceQuantity == null ? "—" : quantity(line.varianceQuantity, unitsByItem.get(line.inventoryItemId)?.symbol) })}</StatusBadge>} />)}</BusinessList> : detail && "adjustmentType" in detail ? <div className="grid gap-3 text-sm"><p><strong>{t("inventory.item")}:</strong> {detail.inventoryItem?.catalogItem?.name || lookups.inventoryItems.find((item) => item.id === detail.inventoryItemId)?.name || "—"}</p><p><strong>{t("inventory.direction")}:</strong> {professionalErpEnumLabel(locale, "adjustmentType", detail.adjustmentType)}</p><p><strong>{t("inventory.quantity")}:</strong> {quantity(detail.quantity, unitsByItem.get(detail.inventoryItemId)?.symbol)}</p><p><strong>{t("inventory.reason")}:</strong> {detail.reason}</p></div> : null}</Dialog>

    <Dialog open={Boolean(decisionTarget)} onClose={() => !submitting && setDecisionTarget(null)} title={decisionTarget?.decision === "APPROVE" ? t("inventory.reviewApprove") : t("inventory.reviewReject")} description={t("inventory.decisionReviewDescription")} presentation="editor">
      {decisionTarget ? <form onSubmit={decide} className="grid gap-4"><div className="rounded-xl border border-dtsc-border bg-dtsc-page p-4 text-sm"><strong>{"reference" in decisionTarget.entity ? decisionTarget.entity.reference : "—"}</strong><p className="mt-1 text-dtsc-muted">{decisionTarget.kind === "TRANSFER" ? t("inventory.transferKind") : decisionTarget.kind === "COUNT" ? t("inventory.countKind") : t("inventory.adjustmentKind")}</p>
          {"sourceWarehouse" in decisionTarget.entity && decisionTarget.entity.lines.map(line => (
            <p key={line.id} className="mt-2 break-words">{lookups.inventoryItems.find(item => item.id === line.inventoryItemId)?.name || t("inventory.item")} · {transferLineQuantity(line)}</p>
          ))}
        </div><Field label={decisionTarget.decision === "REJECT" ? t("inventory.rejectionReason") : t("inventory.decisionComment")}><textarea name="comment" required={decisionTarget.decision === "REJECT"} className="min-h-28 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base" /></Field><div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={submitting} onClick={() => setDecisionTarget(null)}>{t("inventory.cancel")}</Button><Button type="submit" variant={decisionTarget.decision === "REJECT" ? "destructive" : "default"} disabled={submitting}>{submitting ? t("common.saving") : decisionTarget.decision === "APPROVE" ? t("inventory.approve") : t("inventory.reject")}</Button></div></form> : null}
    </Dialog>
    <Dialog open={Boolean(receiptTarget)} onClose={() => !submitting && setReceiptTarget(null)} title={locale === "fr" ? "Réception physique du transfert" : "Physical transfer receipt"} description={locale === "fr" ? "Confirmez uniquement les marchandises réellement reçues. Cette action ajoutera le stock à la boutique destinataire et sera journalisée." : "Confirm only goods that were physically received. This adds stock to the destination and is recorded in the audit trail."} presentation="editor">
      {receiptTarget ? <form onSubmit={receiveTransfer} className="grid gap-4">
        <div className="rounded-xl border border-dtsc-border bg-dtsc-page p-4 text-sm text-dtsc-ink">
          <p className="font-semibold">{receiptTarget.reference}</p>
          <p className="mt-2 text-dtsc-muted">{receiptTarget.sourceWarehouse.name} → {receiptTarget.destinationWarehouse.name}</p>
          {receiptTarget.lines.map((line) => <p key={line.id} className="mt-2">{lookups.inventoryItems.find((item) => item.id === line.inventoryItemId)?.name || line.inventoryItemId} · {transferLineQuantity(line)}</p>)}
        </div>
        <Field label={locale === "fr" ? "Observation de réception" : "Receipt note"}><textarea name="comment" maxLength={2000} className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink" /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={submitting} onClick={() => setReceiptTarget(null)}>{t("inventory.cancel")}</Button><Button type="submit" disabled={submitting}>{submitting ? t("common.saving") : locale === "fr" ? "Confirmer la réception" : "Confirm receipt"}</Button></div>
      </form> : null}
    </Dialog>
  </ModuleWorkspace>;
}
