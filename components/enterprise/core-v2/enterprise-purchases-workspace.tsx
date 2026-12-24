"use client";

import { CheckCircle2, Coins, Eye, FilePlus2, PackageCheck, Pencil, Plus, Send, ShoppingCart, XCircle, ShieldCheck, ShieldX, Printer } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { ProfessionalError, ProfessionalLoading, ProfessionalSearch } from "@/components/enterprise/professional/professional-erp-ui";
import { professionalErpDate, professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { knownTotal, RecordFacts, RecordFooter, RegisterPager, RegisterStanding, replaceAddress } from "@/components/enterprise/professional/register-parts";
import { SalesAmountsDialog } from "@/components/enterprise/professional/sales-amounts-dialog";
import { ModuleHeader, ModuleSection, ModuleToolbar } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import {
  Field,
  NativeSelect,
  currencyChoices,
  formatEnterpriseAmount,
  priorityChoices,
  statusLabel,
  statusTone,
  type EnterpriseChoice,
} from "@/components/enterprise/core-v2/erp-v2-ui";
import { enterpriseV2Mutation, readEveryPage, useEnterpriseV2Collection } from "@/components/enterprise/core-v2/use-enterprise-v2-collection";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import { PurchaseReceiptTrace } from "@/components/enterprise/core-v2/purchase-receipt-trace";
import type { ProcurementUiCapabilities } from "@/components/enterprise/professional/enterprise-procurement-operations-workspace";
import { estimateQuote } from "@/lib/enterprise/crm-sales/quote-estimate";
import { enterpriseCoreIntlLocale, enterpriseCoreT, type EnterpriseCoreKey } from "@/lib/enterprise-core-i18n";
import { inventoryQuantityMicrounits, inventoryQuantityStep, isInventoryQuantityInputValid, localizeInventoryQuantity, projectInventoryQuantityInput } from "@/lib/enterprise/inventory/quantity-display";
import { EDITABLE_PURCHASE_STATUSES } from "@/lib/enterprise/procurement/constants";
import { purchaseDeliveryIsLate } from "@/lib/enterprise/procurement/deadlines";
import { purchaseFormGuidance, type PurchaseFormGuidanceKey } from "@/lib/enterprise/purchase-form-i18n";

type PurchaseListItem = { pendingAssignedApproval?: { id: string; revision: number } | null; id: string; reference: string; title: string; description: string | null; status: string; priority: string; supplierId: string | null; requestedByUserId: string; buyerUserId: string | null; createdByUserId: string; departmentId: string | null; requestId: string | null; budgetLineId: string | null; currency: string; subtotalAmount?: string | number; taxAmount?: string | number; totalAmount: string | number; expectedAt: string | null; revision: number; createdAt: string; supplier: { id: string; legalName: string; displayName: string | null; status: string } | null; budgetLine: { id: string; name: string; budget: { id: string; reference: string; title: string; currency: string; status: string } } | null; _count: { items: number; receipts: number } };
type PurchaseDetail = PurchaseListItem & { items: Array<{ id: string; description: string; quantity: string | number; unit: string; unitPrice: string | number; taxRate: string | number; lineTotal: string | number }>; receipts: Array<{ id: string; reference: string; receivedAt: string; items: Array<{ purchaseItemId: string; quantityReceived: string | number }> }>; supplier: PurchaseListItem["supplier"] };
type PurchaseOperationalLink = { id: string; siteId: string | null; destinationWarehouseId: string | null; expectedReceiptType: string } | null;
type PurchaseUnitOption = { sourceUnitId: string; sourceCode: string; sourceName?: string; sourceScale: number; targetCode: string; targetScale: number; factor: string; version: number };
type PurchaseItemCatalogLink = { purchaseItemId: string; catalogItemId: string | null; unitOfMeasureId: string | null; expectedItemType: string; unitConversionJson?: PurchaseUnitOption | null };
type ReceiptQuantity = { purchaseItemId: string; remaining: string; decimalScale: number | null; stockScale?: number; factor?: string; stockUnit?: string };
type DetailPayload = { purchase: PurchaseDetail; currentUserId?: string; request?: { id: string; title: string; status: string } | null; approvals: Array<{ id: string; status: string; revision: number; approverUserId: string; decisionComment: string | null; requestedAt?: string; decidedAt?: string | null }>; events: Array<{ id: string; eventType?: string; summary: string; createdAt: string }>; comments: Array<{ id: string; content: string; createdAt: string }>; operationalLink: PurchaseOperationalLink; itemCatalogLinks: PurchaseItemCatalogLink[]; inventoryRules?: Array<{ catalogItemId: string; lotTracking: boolean; expiryTracking: boolean }>; receiptQuantities: ReceiptQuantity[] };
type SupplierRecord = { id: string; legalName: string; displayName: string | null; status: string };
type LegacyRecord = { id: string; title: string; description: string | null; status: string; updatedAt: string };
type CatalogChoice = { id: string; code: string; sku: string | null; name: string; itemType: string; currency: string | null; indicativeCost: string | number | null; unitOfMeasure: { id: string; code: string; symbol: string; name: string; decimalScale: number } };
type SiteChoice = { id: string; code: string; name: string };
type WarehouseChoice = { id: string; siteId: string; code: string; name: string };
type LocationChoice = { id: string; warehouseId: string; code: string; name: string };
type ReceiptBatchDraft = { lotNumber: string; productionDate: string; expiryDate: string; quantity: string };
const emptyReceiptBatch = (): ReceiptBatchDraft => ({ lotNumber: "", productionDate: "", expiryDate: "", quantity: "" });
function receiptRule(payload: DetailPayload | null, purchaseItemId: string) {
  const catalogId = payload?.itemCatalogLinks.find((entry) => entry.purchaseItemId === purchaseItemId)?.catalogItemId;
  return catalogId ? payload?.inventoryRules?.find((rule) => rule.catalogItemId === catalogId) : undefined;
}
type DraftItem = { catalogItemId: string; description: string; quantity: string; unit: string; unitPrice: string; taxRate: string; purchaseUnit?: PurchaseUnitOption };
type PendingPurchaseAction = { item: PurchaseListItem; action: "ORDER" | "CLOSE" | "CANCEL"; label: string };

const purchaseStatuses = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CLOSED", "REJECTED", "CANCELLED"];
/** Not statuses: what waits for this person, what should already be here, what is still to come. */
const purchaseScopes = ["TO_DECIDE", "LATE", "TO_RECEIVE"];
const viewLabels: Record<string, EnterpriseCoreKey> = { TO_DECIDE: "purchases.view.toDecide", LATE: "purchases.view.late", TO_RECEIVE: "purchases.view.toReceive", DRAFT: "purchases.view.drafts" };
/** The next step of a purchase: the only main action of its record. */
const nextStep: Record<string, string> = { DRAFT: "submit", PENDING_APPROVAL: "review", APPROVED: "order", ORDERED: "receive", PARTIALLY_RECEIVED: "receive", RECEIVED: "close", REJECTED: "edit" };
/** The history names each step; a reason typed by a person is the only free text it repeats. */
const eventLabels: Record<string, EnterpriseCoreKey> = {
  ENTERPRISE_PURCHASE_CREATED: "purchases.event.created", ENTERPRISE_PURCHASE_UPDATED: "purchases.event.updated", ENTERPRISE_PURCHASE_CORRECTED: "purchases.event.corrected", ENTERPRISE_PURCHASE_SUBMITTED: "purchases.event.submitted",
  ENTERPRISE_PURCHASE_APPROVED: "purchases.event.approved", ENTERPRISE_PURCHASE_REJECTED: "purchases.event.rejected", ENTERPRISE_PURCHASE_APPROVAL_CANCELLED: "purchases.event.approvalCancelled",
  ENTERPRISE_PURCHASE_ORDERED: "purchases.event.ordered", ENTERPRISE_PURCHASE_PARTIALLY_RECEIVED: "purchases.event.partiallyReceived", ENTERPRISE_PURCHASE_RECEIVED: "purchases.event.received",
  ENTERPRISE_PURCHASE_CLOSED: "purchases.event.closed", ENTERPRISE_PURCHASE_CANCELLED: "purchases.event.cancelled", ENTERPRISE_PURCHASE_ARCHIVED: "purchases.event.archived",
};
const emptyDraftItem = (): DraftItem => ({ catalogItemId: "", description: "", quantity: "1", unit: "", unitPrice: "0", taxRate: "0" });
/** The choice already saved stays in its list even when this person cannot read it: without it, saving the form would erase it. */
const keepChoice = (choices: EnterpriseChoice[], id: string | null | undefined, label: string): EnterpriseChoice[] => !id || choices.some((choice) => choice.id === id) ? choices : [{ id, label }, ...choices];
/** The last refusal, as long as the purchase is back with its author or waits for a new decision. */
const refusalOf = (payload: DetailPayload | null) => payload && ["REJECTED", "DRAFT", "PENDING_APPROVAL"].includes(payload.purchase.status) ? payload.approvals.find((approval) => approval.status === "REJECTED" && approval.decisionComment) : undefined;
/** The record as the list gives it, so that both offer the same actions. */
const asListItem = (payload: DetailPayload): PurchaseListItem => {
  const approval = payload.approvals.find((entry) => entry.status === "PENDING" && entry.approverUserId === payload.currentUserId);
  return { ...payload.purchase, pendingAssignedApproval: approval ? { id: approval.id, revision: approval.revision } : null, _count: { items: payload.purchase.items.length, receipts: payload.purchase.receipts.length } };
};

export function EnterprisePurchasesWorkspace({ organizationId, organizationName = "Entreprise", members, departments, capabilities, locale, tabs, legacyRecords = [] }: { organizationId: string; organizationName?: string; /** The views of the module, under its title. */ tabs?: ReactNode; members: EnterpriseChoice[]; departments: EnterpriseChoice[]; capabilities: ProcurementUiCapabilities; locale?: string | null; legacyRecords?: LegacyRecord[] }) {
  const t = (key: EnterpriseCoreKey, vars?: Record<string, string | number>) => enterpriseCoreT(locale, key, vars);
  const guide = (key: PurchaseFormGuidanceKey) => purchaseFormGuidance(locale, key);
  const displayLocale: "fr" | "en" = locale === "en" ? locale : "fr";
  const sourceParams = useSearchParams();
  const linkedRecordId = sourceParams.get("recordId");
  const linkedPurchaseId = sourceParams.get("purchase") || (sourceParams.get("entityType") === "EnterprisePurchase" ? linkedRecordId : null);
  const linkedReceiptId = sourceParams.get("entityType") === "EnterprisePurchaseReceipt" ? linkedRecordId : null;
  const linkedMovementId = sourceParams.get("returnMovement");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  /** One status, or one of the views the server counts. */
  const [view, setView] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [reviewTarget, setReviewTarget] = useState<{ purchase: PurchaseListItem; detail: DetailPayload; approval: { id: string; revision: number } } | null>(null);
  const [reviewChecked, setReviewChecked] = useState(false);
  const [reviewReason, setReviewReason] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<DetailPayload | null>(null);
  const [approvalTarget, setApprovalTarget] = useState<PurchaseListItem | null>(null);
  const [detail, setDetail] = useState<DetailPayload | null>(null);
  const [receiveTarget, setReceiveTarget] = useState<DetailPayload | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingPurchaseAction | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [actionSubmitting, setActionSubmitting] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [receiveSubmitting, setReceiveSubmitting] = useState(false);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [choicesIncomplete, setChoicesIncomplete] = useState(false);
  /** The items and their units are needed to check a quantity: before they are read, nothing can be saved. */
  const [choicesRead, setChoicesRead] = useState(false);
  const [amountsOpen, setAmountsOpen] = useState(false);
  const [purchaseCurrency, setPurchaseCurrency] = useState("");
  const [requests, setRequests] = useState<EnterpriseChoice[]>([]);
  const [budgetLines, setBudgetLines] = useState<EnterpriseChoice[]>([]);
  const [catalogItems, setCatalogItems] = useState<CatalogChoice[]>([]);
  const [purchaseUnitOptions, setPurchaseUnitOptions] = useState<Record<string, PurchaseUnitOption[] | "error">>({});
  const [sites, setSites] = useState<SiteChoice[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseChoice[]>([]);
  const [locations, setLocations] = useState<LocationChoice[]>([]);
  const [purchaseSiteId, setPurchaseSiteId] = useState("");
  const [purchaseWarehouseId, setPurchaseWarehouseId] = useState("");
  const [receiveWarehouseId, setReceiveWarehouseId] = useState("");
  const [receiveLocationId, setReceiveLocationId] = useState("");
  const [receiptBatches, setReceiptBatches] = useState<Record<string, ReceiptBatchDraft[]>>({});
  const [draftItems, setDraftItems] = useState<DraftItem[]>([emptyDraftItem()]);
  const [success, setSuccess] = useState("");
  const [message, setMessage] = useState("");
  useToastMessage(success, "success");
  useToastMessage(message, "error");
  /** A technical code never reaches the person. */
  const readable = (error: unknown) => error instanceof Error && error.message && !/^[A-Z][A-Z_]+$/.test(error.message) ? error.message : t("purchases.failed");
  const catalogById = useMemo(() => new Map(catalogItems.map((item) => [item.id, item])), [catalogItems]);
  const draftCatalogKey = createOpen || editTarget
    ? JSON.stringify([...new Set(draftItems.map(item => item.catalogItemId).filter(Boolean))].sort()) : "";
  const receiptLines = (receiveTarget?.receiptQuantities ?? []).filter((line) => line.remaining !== "0" && !line.remaining.startsWith("-"));

  useEffect(() => {
    setPurchaseUnitOptions({});
    if (!draftCatalogKey) return;
    const controller = new AbortController();
    const ids = JSON.parse(draftCatalogKey) as string[];
    async function loadOption(id: string) {
      const params = new URLSearchParams({ module: "SUPPLIERS_PURCHASES", unitConversionFor: id });
      try {
        const response = await fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/operational-lookups?${params}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("PURCHASE_UNIT_LOOKUP_FAILED");
        const body = await response.json() as { options: PurchaseUnitOption[] };
        if (!controller.signal.aborted) setPurchaseUnitOptions(previous => ({ ...previous, [id]: body.options }));
      } catch {
        if (!controller.signal.aborted) setPurchaseUnitOptions(previous => ({ ...previous, [id]: "error" }));
      }
    }
    async function loadAllOptions() {
      for (let offset = 0; offset < ids.length && !controller.signal.aborted; offset += 6) {
        await Promise.all(ids.slice(offset, offset + 6).map(loadOption));
      }
    }
    void loadAllOptions();
    return () => controller.abort();
  }, [draftCatalogKey, organizationId]);

  useEffect(() => {
    if (!linkedPurchaseId && !linkedReceiptId) return;
    let active = true;
    const failed = professionalErpT(displayLocale, "common.recordUnavailable");
    void (async () => {
      let id = linkedPurchaseId;
      if (!id && linkedReceiptId) {
        const found = await fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/purchases?${new URLSearchParams({ receipt: linkedReceiptId, page: "1", pageSize: "5" })}`, { cache: "no-store" });
        id = found.ok ? ((await found.json()) as { items?: Array<{ id: string }> }).items?.[0]?.id ?? null : null;
      }
      if (!id) throw new Error(failed);
      const response = await fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/purchases/${encodeURIComponent(id)}`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as DetailPayload | null;
      if (!response.ok || !body?.purchase) throw new Error(failed);
      if (active) setDetail(body);
    })().catch(() => { if (active) setMessage(failed); });
    return () => { active = false; };
  }, [organizationId, linkedPurchaseId, linkedReceiptId, displayLocale]);

  /** Closing a record named by the address clears it, so that a refresh does not open it again. */
  function closeDetail() {
    setDetail(null);
    if (linkedPurchaseId || linkedReceiptId) replaceAddress((params) => { ["purchase", "returnMovement", "recordId", "entityType"].forEach((name) => params.delete(name)); });
  }

  useEffect(() => {
    let active = true;
    const api = `/api/enterprise/${encodeURIComponent(organizationId)}`;
    async function readChoices() {
      // Every page: beyond the first one, a supplier could not be chosen. A list this person may not read is left empty, a failure is said.
      const [supplierList, requestList, budgetList, lookupList] = await Promise.allSettled([
        readEveryPage<SupplierRecord>(`${api}/suppliers`),
        readEveryPage<{ id: string; title: string; status: string }>(`${api}/requests`, { type: "PURCHASE_REQUEST", status: "APPROVED" }),
        readEveryPage<{ id: string; name: string; budget: { reference: string; currency: string } }>(`${api}/budget-lines`, { status: "ACTIVE" }),
        fetch(`${api}/operational-lookups?module=SUPPLIERS_PURCHASES`, { cache: "no-store" }).then(async (response) => {
          if (!response.ok) throw new Error("LOOKUPS_FAILED");
          return await response.json() as { catalogItems?: CatalogChoice[]; sites?: SiteChoice[]; warehouses?: WarehouseChoice[]; locations?: LocationChoice[] };
        }),
      ]);
      if (!active) return;
      setChoicesRead(true);
      const value = <T,>(result: PromiseSettledResult<T>, empty: T) => result.status === "fulfilled" ? result.value : empty;
      setSuppliers(value(supplierList, []));
      setRequests(value(requestList, []).map((item) => ({ id: item.id, label: `${item.title} · ${statusLabel(locale, item.status)}` })));
      setBudgetLines(value(budgetList, []).map((item) => ({ id: item.id, label: `${item.budget.reference} · ${item.name} · ${item.budget.currency}` })));
      const lookups = value(lookupList, {});
      setCatalogItems(lookups.catalogItems || []);
      setSites(lookups.sites || []);
      setWarehouses(lookups.warehouses || []);
      setLocations(lookups.locations || []);
      setChoicesIncomplete([supplierList, requestList, budgetList, lookupList].some((result) => result.status === "rejected"));
    }
    void readChoices();
    return () => { active = false; };
  }, [organizationId, refreshKey, locale]);

  const status = purchaseScopes.includes(view) ? "" : view;
  const scope = purchaseScopes.includes(view) ? view : "";
  const params = useMemo(() => { const value = new URLSearchParams({ page: String(page), pageSize: "20" }); if (search.trim()) value.set("search", search.trim()); if (status) value.set("status", status); if (scope) value.set("scope", scope); if (supplierFilter) value.set("supplier", supplierFilter); if (dateFrom) value.set("from", dateFrom); if (dateTo) value.set("to", dateTo); return value; }, [page, search, status, scope, supplierFilter, dateFrom, dateTo]);
  const collection = useEnterpriseV2Collection<PurchaseListItem>({ endpoint: `/api/enterprise/${organizationId}/purchases`, params, refreshKey });
  const supplierName = (supplier: { legalName: string; displayName: string | null } | null) => supplier?.displayName || supplier?.legalName || t("purchases.supplierPending");
  const activeSuppliers = useMemo(() => suppliers.filter((item) => item.status === "ACTIVE").map((item) => ({ id: item.id, label: item.displayName || item.legalName })), [suppliers]);
  const catalogChoices = useMemo(() => catalogItems.map((item) => ({ id: item.id, label: `${item.code}${item.sku ? ` / ${item.sku}` : ""} · ${item.name}` })), [catalogItems]);
  const siteChoices = useMemo(() => sites.map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` })), [sites]);
  const purchaseWarehouseChoices = useMemo(() => warehouses.filter((item) => !purchaseSiteId || item.siteId === purchaseSiteId).map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` })), [purchaseSiteId, warehouses]);
  const receiveWarehouseChoices = useMemo(() => warehouses.filter((item) => !receiveTarget?.operationalLink?.siteId || item.siteId === receiveTarget.operationalLink.siteId).map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` })), [receiveTarget, warehouses]);
  const receiveLocationChoices = useMemo(() => locations.filter((item) => item.warehouseId === receiveWarehouseId).map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` })), [locations, receiveWarehouseId]);

  function resetPurchaseForm() {
    setDraftItems([emptyDraftItem()]);
    setPurchaseSiteId("");
    setPurchaseWarehouseId("");
    setPurchaseCurrency("");
  }

  function startCreate() {
    setMessage("");
    setEditTarget(null);
    resetPurchaseForm();
    setCreateOpen(true);
  }

  function closePurchaseForm() {
    if (formSubmitting) return;
    setCreateOpen(false);
    setEditTarget(null);
    resetPurchaseForm();
  }

  async function loadDetail(item: PurchaseListItem) {
    const response = await fetch(`/api/enterprise/${organizationId}/purchases/${item.id}`, { cache: "no-store" });
    const body = await response.json() as DetailPayload & { message?: string };
    if (!response.ok) throw new Error(body.message || "LOAD_FAILED");
    return body;
  }

  async function openDetail(item: PurchaseListItem) {
    setMessage("");
    try { setDetail(await loadDetail(item)); }
    catch (error) { setMessage(readable(error)); }
  }

  async function openEdit(item: PurchaseListItem) {
    setMessage("");
    try {
      const body = await loadDetail(item);
      const linkByItem = new Map(body.itemCatalogLinks.map((link) => [link.purchaseItemId, link]));
      setDraftItems(body.purchase.items.map((purchaseItem) => {
        const link = linkByItem.get(purchaseItem.id);
        return { catalogItemId: link?.catalogItemId || "", description: purchaseItem.description, quantity: String(purchaseItem.quantity),
          unit: purchaseItem.unit, unitPrice: String(purchaseItem.unitPrice), taxRate: String(purchaseItem.taxRate),
          purchaseUnit: link?.unitConversionJson ?? undefined,
        };
      }));
      setPurchaseSiteId(body.operationalLink?.siteId || "");
      setPurchaseWarehouseId(body.operationalLink?.destinationWarehouseId || "");
      setPurchaseCurrency(body.purchase.currency);
      setEditTarget(body);
      setCreateOpen(false);
    } catch (error) { setMessage(readable(error)); }
  }

  async function submitPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (formSubmitting) return;
    if (draftItems.some(item => item.purchaseUnit
      ? !projectInventoryQuantityInput(item.quantity, item.purchaseUnit.sourceScale, item.purchaseUnit.factor, item.purchaseUnit.targetScale)
      : !isInventoryQuantityInputValid(item.quantity, catalogById.get(item.catalogItemId)?.unitOfMeasure.decimalScale))) {
      setMessage(guide("quantityPrecisionInvalid"));
      return;
    }
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    const items = draftItems.map(({ purchaseUnit, ...item }) => ({
      ...item, unitPrice: Number(item.unitPrice), taxRate: Number(item.taxRate),
      ...(purchaseUnit ? { commercialUnit: { sourceUnitId: purchaseUnit.sourceUnitId, expectedVersion: purchaseUnit.version } } : {}),
    }));
    setFormSubmitting(true); setMessage("");
    try {
      if (editTarget) await enterpriseV2Mutation(`/api/enterprise/${organizationId}/purchases/${editTarget.purchase.id}`, "PATCH", { ...form, revision: editTarget.purchase.revision, siteId: purchaseSiteId, destinationWarehouseId: purchaseWarehouseId, items });
      else await enterpriseV2Mutation(`/api/enterprise/${organizationId}/purchases`, "POST", { ...form, siteId: purchaseSiteId, destinationWarehouseId: purchaseWarehouseId, items });
      setCreateOpen(false); setEditTarget(null); resetPurchaseForm(); setRefreshKey((value) => value + 1);
      const corrected = editTarget?.purchase.status === "REJECTED";
      setSuccess(corrected ? t("purchases.corrected") : editTarget ? t("purchases.updated") : t("purchases.draftCreated"));
      // A corrected purchase still has to be submitted: its record shows that next step.
      if (corrected) await openDetail(editTarget.purchase);
    } catch (error) { setMessage(readable(error)); }
    finally { setFormSubmitting(false); }
  }

  async function runAction(item: PurchaseListItem, action: string, approverUserId?: string, comment?: string) {
    await enterpriseV2Mutation(`/api/enterprise/${organizationId}/purchases/${item.id}/actions`, "POST", { action, revision: item.revision, approverUserId: approverUserId || "", comment: comment || "" });
    setApprovalTarget(null); closeDetail(); setRefreshKey((value) => value + 1); setSuccess(t("purchases.updated"));
  }

  async function confirmPendingAction() {
    if (!pendingAction || actionSubmitting) return;
    const requiresReason = pendingAction.action === "CANCEL";
    if (requiresReason && actionReason.trim().length < 3) { setMessage(guide("actionReasonHelp")); return; }
    setActionSubmitting(true); setMessage("");
    try {
      await runAction(pendingAction.item, pendingAction.action, undefined, actionReason.trim());
      setPendingAction(null); setActionReason("");
    } catch (error) { setMessage(readable(error)); }
    finally { setActionSubmitting(false); }
  }

  async function startReview(item: PurchaseListItem) {
    if (!item.pendingAssignedApproval || item.status !== "PENDING_APPROVAL") return;
    setMessage("");
    try {
      const detail = await loadDetail(item);
      const found = detail.approvals.find((approval) => approval.id === item.pendingAssignedApproval?.id && approval.approverUserId === detail.currentUserId && approval.status === "PENDING");
      if (!found) throw new Error(t("purchases.review.notAssigned"));
      setReviewTarget({ purchase: item, detail, approval: { id: found.id, revision: found.revision } });
      setReviewChecked(false); setReviewReason("");
    } catch (error) { setMessage(readable(error)); }
  }

  async function decidePurchase(action: "APPROVE" | "REJECT") {
    if (!reviewTarget || reviewBusy || !reviewChecked || (action === "REJECT" && reviewReason.trim().length < 4)) return;
    setReviewBusy(true); setMessage("");
    try {
      const url = `/api/enterprise/${organizationId}/approvals/${encodeURIComponent(reviewTarget.approval.id)}/actions`;
      const prepared = await enterpriseV2Mutation(url, "POST", { action: "PREPARE_REVIEW", revision: reviewTarget.approval.revision });
      const version = prepared?.submissionVersion as { id?: string } | undefined;
      if (!version?.id) throw new Error(t("purchases.review.versionUnavailable"));
      await enterpriseV2Mutation(url, "POST", { action, revision: reviewTarget.approval.revision, reviewedVersionId: version.id, decisionComment: reviewReason.trim() });
      setReviewTarget(null); setReviewChecked(false); setReviewReason(""); setRefreshKey((value) => value + 1);
      setSuccess(action === "APPROVE" ? t("purchases.review.approved") : t("purchases.review.rejected"));
    } catch (error) { setMessage(readable(error)); }
    finally { setReviewBusy(false); }
  }

  async function startReceive(item: PurchaseListItem) {
    setMessage("");
    try {
      const body = await loadDetail(item);
      setReceiptBatches(Object.fromEntries(body.purchase.items.filter((line) => receiptRule(body, line.id)?.lotTracking).map((line) => [line.id, [emptyReceiptBatch()]])));
      setReceiveTarget(body);
      setReceiveWarehouseId(body.operationalLink?.destinationWarehouseId || "");
      setReceiveLocationId("");
    } catch (error) { setMessage(readable(error)); }
  }

  async function receive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!receiveTarget || receiveSubmitting) return;
    const form = new FormData(event.currentTarget);
    const items: Array<{ purchaseItemId: string; quantityReceived: string }> = [];
    const lotAllocations: Array<{ purchaseItemId: string; batches: Array<{ lotNumber: string; productionDate: string | null; expiryDate: string | null; quantity: string }> }> = [];
    for (const { purchaseItemId, decimalScale, remaining, stockScale, factor } of receiptLines) {
      const quantityReceived = String(form.get(`quantity_${purchaseItemId}`) ?? "").trim();
      if (!quantityReceived || /^0+(?:\.0+)?$/.test(quantityReceived)) continue;
      const scale = decimalScale ?? undefined;
      if (scale === undefined || !isInventoryQuantityInputValid(quantityReceived, scale)) {
        setMessage(guide("quantityPrecisionInvalid"));
        return;
      }
      const requested = inventoryQuantityMicrounits(quantityReceived);
      if (requested > inventoryQuantityMicrounits(remaining)) {
        setMessage(guide("receiptQuantity"));
        return;
      }
      const projected = factor ? projectInventoryQuantityInput(quantityReceived, scale, factor, stockScale ?? scale) : quantityReceived;
      if (!projected) { setMessage(guide("quantityPrecisionInvalid")); return; }
      items.push({ purchaseItemId, quantityReceived });
      const rule = receiptRule(receiveTarget, purchaseItemId);
      if (!rule?.lotTracking) continue;
      const batches = (receiptBatches[purchaseItemId] || [])
        .filter((batch) => batch.lotNumber.trim() || batch.quantity || batch.productionDate || batch.expiryDate)
        .map((batch) => ({ lotNumber: batch.lotNumber.trim(), productionDate: batch.productionDate || null, expiryDate: batch.expiryDate || null, quantity: batch.quantity.trim() }));
      if (!batches.length || batches.some((batch) => !batch.lotNumber || !isInventoryQuantityInputValid(batch.quantity, stockScale ?? scale) || (rule.expiryTracking && !batch.expiryDate))
        || new Set(batches.map((batch) => batch.lotNumber)).size !== batches.length
        || batches.reduce((sum, batch) => sum + inventoryQuantityMicrounits(batch.quantity), BigInt(0)) !== inventoryQuantityMicrounits(projected)) {
        setMessage(guide("receiptBatchInvalid"));
        return;
      }
      lotAllocations.push({ purchaseItemId, batches });
    }
    if (!items.length) { setMessage(guide("receiptQuantity")); return; }
    setReceiveSubmitting(true); setMessage("");
    try {
      await enterpriseV2Mutation(`/api/enterprise/${organizationId}/purchases/${receiveTarget.purchase.id}/receive`, "POST", { revision: receiveTarget.purchase.revision, receivedAt: new Date().toISOString(), warehouseId: receiveWarehouseId, storageLocationId: receiveLocationId, notes: String(form.get("notes") || ""), items, lotAllocations });
      setReceiveTarget(null); setReceiveWarehouseId(""); setReceiveLocationId(""); setReceiptBatches({}); setRefreshKey((value) => value + 1); setSuccess(t("purchases.receiptSaved"));
    } catch (error) { setMessage(readable(error)); }
    finally { setReceiveSubmitting(false); }
  }

  const openPrintablePurchase = (id: string) => {
    const language = locale === "en" ? locale : "fr";
    window.open(`/api/enterprise/${organizationId}/purchases/${encodeURIComponent(id)}/print?lang=${language}`, "_blank", "noopener,noreferrer");
  };

  const actionsFor = (item: PurchaseListItem): BusinessContextAction[] => {
    const currentUserId = collection.meta.currentUserId || detail?.currentUserId;
    const related = Boolean(currentUserId && [item.requestedByUserId, item.buyerUserId, item.createdByUserId].includes(currentUserId));
    const buyer = Boolean(currentUserId && item.buyerUserId === currentUserId);
    const requesterOrCreator = Boolean(currentUserId && (item.requestedByUserId === currentUserId || item.createdByUserId === currentUserId));
    const canAct = capabilities.canWrite && (capabilities.canManage || related);
    const canBuyerAct = capabilities.canWrite && (capabilities.canManage || buyer);
    const canCancel = capabilities.canWrite && (capabilities.canManage || requesterOrCreator);
    return [
      { id: "open", label: t("purchases.action.open"), icon: Eye, onSelect: () => void openDetail(item) },
      { id: "print", label: t("purchases.action.print"), icon: Printer, onSelect: () => openPrintablePurchase(item.id) },
      ...(EDITABLE_PURCHASE_STATUSES.includes(item.status) && canAct ? [{ id: "edit", label: t(item.status === "REJECTED" ? "purchases.action.correct" : "common.edit"), icon: Pencil, onSelect: () => void openEdit(item) }] : []),
      ...(item.status === "DRAFT" && canAct ? [{ id: "submit", label: t("purchases.action.submit"), icon: Send, onSelect: () => setApprovalTarget(item) }] : []),
      ...(item.status === "PENDING_APPROVAL" && item.pendingAssignedApproval && capabilities.canApprove ? [{ id: "review", label: t("purchases.review.open"), icon: ShieldCheck, onSelect: () => void startReview(item) }] : []),
      ...(item.status === "APPROVED" && canBuyerAct ? [{ id: "order", label: t("purchases.action.order"), icon: ShoppingCart, onSelect: () => setPendingAction({ item, action: "ORDER", label: t("purchases.action.order") }) }] : []),
      ...(["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CLOSED"].includes(item.status) && collection.meta.canCreateInvoice ? [{ id: "payable", label: t("purchases.action.invoice"), icon: FilePlus2, onSelect: () => { window.location.href = `/enterprise-modules/FINANCE_PAYABLES?purchaseId=${encodeURIComponent(item.id)}` + (item.supplierId ? `&supplierId=${encodeURIComponent(item.supplierId)}` : ""); } }] : []),
      ...(["ORDERED", "PARTIALLY_RECEIVED"].includes(item.status) && canBuyerAct ? [{ id: "receive", label: t("purchases.action.receive"), icon: PackageCheck, onSelect: () => void startReceive(item) }] : []),
      ...(item.status === "RECEIVED" && canBuyerAct ? [{ id: "close", label: t("purchases.action.close"), icon: CheckCircle2, onSelect: () => setPendingAction({ item, action: "CLOSE", label: t("purchases.action.close") }) }] : []),
      ...(["DRAFT", "APPROVED"].includes(item.status) && canCancel ? [{ id: "cancel", label: t("purchases.action.cancel"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: () => setPendingAction({ item, action: "CANCEL", label: t("purchases.action.cancel") }) }] : []),
    ];
  };

  const formTarget = editTarget?.purchase || null;
  const receiveRequiresWarehouse = Boolean(receiveTarget?.itemCatalogLinks.some((link) => link.expectedItemType === "GOODS"));
  const actionRequiresReason = pendingAction?.action === "CANCEL";
  const supplierItems = formTarget?.supplier ? keepChoice(activeSuppliers, formTarget.supplierId, `${supplierName(formTarget.supplier)} · ${statusLabel(locale, formTarget.supplier.status)}`) : activeSuppliers;
  const budgetItems = formTarget?.budgetLine ? keepChoice(budgetLines, formTarget.budgetLineId, `${formTarget.budgetLine.budget.reference} · ${formTarget.budgetLine.name} · ${formTarget.budgetLine.budget.currency}`) : budgetLines;
  const requestItems = keepChoice(requests, formTarget?.requestId, editTarget?.request?.title || t("purchases.form.keptChoice"));
  const buyerItems = keepChoice(members, formTarget?.buyerUserId, t("purchases.form.keptChoice"));
  const departmentItems = keepChoice(departments, formTarget?.departmentId, t("purchases.form.keptChoice"));
  const estimate = createOpen || editTarget ? estimateQuote(draftItems.map((item) => ({ ...item, discountRate: "0" }))) : null;

  const selectView = (next: string) => { setView(next); setPage(1); };
  const viewName = (value: string) => viewLabels[value] && value !== "DRAFT" ? t(viewLabels[value]) : statusLabel(locale, value);
  // Only what this person can act on, or what is going wrong, stands in one tap.
  const quickViews = [...(capabilities.canApprove ? ["TO_DECIDE"] : []), "LATE", "TO_RECEIVE", "DRAFT"];
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, displayLocale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const filterSupplier = suppliers.find((item) => item.id === supplierFilter);
  const applied = [
    ...(view && !quickViews.includes(view) ? [{ key: "status", label: viewName(view), onRemove: () => selectView("") }] : []),
    ...(supplierFilter ? [{ key: "supplier", label: filterSupplier ? supplierName(filterSupplier) : t("purchases.form.supplier"), onRemove: () => { setSupplierFilter(""); setPage(1); } }] : []),
    ...(periodLabel ? [{ key: "period", label: periodLabel, onRemove: () => { setDateFrom(""); setDateTo(""); setPage(1); } }] : []),
  ];
  const filtered = Boolean(search.trim() || view || supplierFilter || dateFrom || dateTo);
  const registerTitle = t("purchases.section.title");
  const exportColumns: FinanceExportColumn[] = [
    { key: "reference", labelFr: enterpriseCoreT("fr", "purchases.export.reference"), labelEn: enterpriseCoreT("en", "purchases.export.reference"), get: (row) => String(row.reference || "") },
    { key: "title", labelFr: enterpriseCoreT("fr", "purchases.export.order"), labelEn: enterpriseCoreT("en", "purchases.export.order"), get: (row) => String(row.title || "") },
    { key: "status", labelFr: enterpriseCoreT("fr", "purchases.export.status"), labelEn: enterpriseCoreT("en", "purchases.export.status"), get: (row) => statusLabel(locale, String(row.status || "")) },
    { key: "currency", labelFr: enterpriseCoreT("fr", "purchases.export.currency"), labelEn: enterpriseCoreT("en", "purchases.export.currency"), get: (row) => String(row.currency || "") },
    { key: "totalAmount", labelFr: enterpriseCoreT("fr", "purchases.export.amount"), labelEn: enterpriseCoreT("en", "purchases.export.amount"), get: (row) => String(row.totalAmount || "0") },
    { key: "createdAt", labelFr: enterpriseCoreT("fr", "purchases.export.created"), labelEn: enterpriseCoreT("en", "purchases.export.created"), get: (row) => String(row.createdAt || "") },
  ];
  const lineCount = (count: number) => t((displayLocale === "en" ? count === 1 : count < 2) ? "purchases.itemsCountOne" : "purchases.itemsCount", { count });
  const expected = (value: string | null) => value ? t("purchases.expected", { date: professionalErpDate(value, displayLocale) }) : "";
  const quantityWithUnit = (value: string | number, unit: string) => `${localizeInventoryQuantity(String(value), enterpriseCoreIntlLocale(locale))} ${unit}`;
  /** How much, where it stands, and what waits for this person. */
  const standing = (item: PurchaseListItem, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={formatEnterpriseAmount(item.totalAmount, item.currency, locale)}>
    {item.status === "PENDING_APPROVAL" && item.pendingAssignedApproval && capabilities.canApprove ? <StatusBadge tone="warning">{t("purchases.decisionRequired")}</StatusBadge> : <StatusBadge tone={statusTone(item.status)}>{statusLabel(locale, item.status)}</StatusBadge>}
    {purchaseDeliveryIsLate(item) ? <StatusBadge tone="danger">{t("purchases.late")}</StatusBadge> : null}
  </RegisterStanding>;
  const amounts = (document: { subtotal?: string | number; tax?: string | number; total: string | number; currency: string }) => <dl className="grid min-w-0 gap-1.5 text-meta text-dtsc-muted">
    {([["purchases.subtotal", document.subtotal], ["purchases.tax", document.tax]] as const).map(([label, value]) => value === undefined ? null : <div key={label} className="flex min-w-0 flex-wrap justify-between gap-x-4"><dt>{t(label)}</dt><dd className="tabular-nums [overflow-wrap:anywhere]">{formatEnterpriseAmount(value, document.currency, locale)}</dd></div>)}
    <div className="flex min-w-0 flex-wrap justify-between gap-x-4 text-body font-semibold text-dtsc-ink"><dt>{t("purchases.total")}</dt><dd className="tabular-nums [overflow-wrap:anywhere]">{formatEnterpriseAmount(document.total, document.currency, locale)}</dd></div>
  </dl>;
  const detailItem = detail ? asListItem(detail) : null;
  const decidedApproval = refusalOf(detail);
  /** Why it was refused: at the top of the record, above the form that corrects it, and before a new decision. */
  const refusalNote = (payload: DetailPayload | null) => {
    const refusal = refusalOf(payload);
    if (!payload || !refusal) return null;
    return <div data-purchase-refusal className={`rounded-control px-3 py-2 text-body ${payload.purchase.status === "REJECTED" ? "bg-dtsc-danger-soft text-dtsc-danger" : "bg-dtsc-warning-soft text-dtsc-warning"}`}><p className="font-semibold">{t(payload.purchase.status === "REJECTED" ? "purchases.detail.refusedBecause" : "purchases.detail.refusedBefore")}</p><p className="mt-0.5 whitespace-pre-wrap break-words">{refusal.decisionComment}</p></div>;
  };
  const eventReason = (event: { eventType?: string; summary: string }) => ["ENTERPRISE_PURCHASE_CANCELLED", "ENTERPRISE_PURCHASE_REJECTED"].includes(event.eventType || "") && !/^(Action [A-Z]+ |Achat rejeté\.)/.test(event.summary) ? event.summary : "";
  const memberName = (id: string) => members.find((member) => member.id === id)?.label;
  const feedbackInDialog = createOpen || editTarget || approvalTarget || receiveTarget || pendingAction || reviewTarget || detail;
  const dialogError = message ? <ProfessionalError message={message} notify={false} /> : null;

  return <>
    <ModuleHeader compact title={t("purchases.moduleTitle")} primaryAction={capabilities.canWrite ? <Button className="min-w-11" onClick={startCreate}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{t("purchases.new")}</span></Button> : undefined} />
    {tabs}
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} label={t("purchases.filter.search")} placeholder={t("purchases.search")} />}
      controls={<ErpDesign2RegisterTools locale={displayLocale} organizationName={organizationName} title={t("purchases.export.title")}
        subtitleFr="DTSC Platform · Comptabilité & conformité" subtitleEn="DTSC Platform · Accounting & compliance"
        endpoint={`/api/enterprise/${organizationId}/purchases`} filters={{ search, status, ...(scope ? { scope } : {}), supplier: supplierFilter, from: dateFrom, to: dateTo }} columns={exportColumns}
        reportFilters={[
          ...(search.trim() ? [{ label: professionalErpT(displayLocale, "common.reportSearch"), value: search.trim() }] : []),
          ...(view ? [{ label: t("purchases.export.status"), value: viewName(view) }] : []),
          ...(filterSupplier ? [{ label: t("purchases.form.supplier"), value: supplierName(filterSupplier) }] : []),
          ...(periodLabel ? [{ label: professionalErpT(displayLocale, "common.reportPeriod"), value: periodLabel }] : []),
        ]}
        status={view} onStatusChange={selectView}
        statuses={[{ id: "", label: professionalErpT(displayLocale, "common.allStatuses") }, ...purchaseStatuses.map((id) => ({ id, label: statusLabel(locale, id) }))]}
        dateFrom={dateFrom} dateTo={dateTo} onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
        folded={{
          applied, resultCount: collection.pagination.total,
          onReset: () => { setView(""); setSupplierFilter(""); setDateFrom(""); setDateTo(""); setPage(1); },
          quick: quickViews.map((entry) => { const count = knownTotal(collection, collection.meta.statusTotals?.[entry] ?? 0); return <FilterChip key={entry} active={view === entry} onSelect={() => selectView(view === entry ? "" : entry)}>{t(viewLabels[entry])}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
          filters: <Field label={t("purchases.form.supplier")}><NativeSelect value={supplierFilter} onChange={(value) => { setSupplierFilter(value); setPage(1); }} items={[{ id: "", label: t("purchases.filter.allSuppliers") }, ...suppliers.map((item) => ({ id: item.id, label: supplierName(item) }))]} /></Field>,
          menu: [{ key: "amounts", label: professionalErpT(displayLocale, "sales.amounts"), icon: Coins, onSelect: () => setAmountsOpen(true) }],
        }} />}
    />
    {message && !feedbackInDialog ? <ProfessionalError message={message} notify={false} /> : null}
    <ErpDesign2RegisterSection id="purchases-register" hideHeading title={registerTitle}>
      {collection.error ? <ProfessionalError message={readable(new Error(collection.error))} /> : collection.loading ? <ProfessionalLoading /> : !collection.items.length ? <EmptyState compact title={t(filtered ? "purchases.noMatch" : "purchases.noPurchases")} description={filtered ? professionalErpT(displayLocale, "common.noMatchHelp") : t("purchases.noPurchasesHelp")} />
        : <BusinessList ariaLabel={t("purchases.aria")}>{collection.items.map((item) => <BusinessListItem key={item.id} title={item.title} status={standing(item)}
          meta={[supplierName(item.supplier), expected(item.expectedAt)].filter(Boolean).join(" · ")}
          description={`${item.reference} · ${lineCount(item._count.items)}`}
          onOpen={() => void openDetail(item)} openLabel={t("purchases.openNamed", { reference: item.reference })} actions={<ContextActions label={t("purchases.actions")} actions={actionsFor(item)} />} />)}</BusinessList>}
    </ErpDesign2RegisterSection>
    <RegisterPager page={collection.pagination.page} pageCount={collection.pagination.pageCount} onPage={setPage} />
    <SalesAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={displayLocale} totals={collection.meta} statuses={purchaseStatuses} statusLabel={(value) => statusLabel(locale, value)} />
    {legacyRecords.length ? <ModuleSection title={t("purchases.historical.title")} description={t("purchases.historical.description")}><BusinessList ariaLabel={t("purchases.historical.aria")}>{legacyRecords.map((item) => <BusinessListItem key={item.id} title={item.title} status={<StatusBadge>{t("purchases.historyBadge")}</StatusBadge>} description={item.description || statusLabel(locale, item.status)} />)}</BusinessList></ModuleSection> : null}

    <Dialog open={Boolean(reviewTarget)} onClose={() => { if (!reviewBusy) setReviewTarget(null); }} title={t("purchases.review.title")} description={reviewTarget ? `${supplierName(reviewTarget.purchase.supplier)} · ${reviewTarget.purchase.reference}` : undefined} className="max-w-3xl"
      footer={reviewTarget ? <><Button type="button" variant="outline" disabled={!reviewChecked || reviewBusy || reviewReason.trim().length < 4} onClick={() => void decidePurchase("REJECT")}><ShieldX aria-hidden="true" />{t("purchases.review.reject")}</Button><Button type="button" disabled={!reviewChecked || reviewBusy} onClick={() => void decidePurchase("APPROVE")}><ShieldCheck aria-hidden="true" />{t("purchases.review.approve")}</Button></> : undefined}>{reviewTarget ? <div data-purchase-review className="grid min-w-0 gap-4">
      {dialogError}
      {refusalNote(reviewTarget.detail)}
      <div className="min-w-0"><h3 className="text-heading text-dtsc-ink">{reviewTarget.purchase.title}</h3><p className="mt-1 text-body font-semibold tabular-nums text-dtsc-ink">{formatEnterpriseAmount(reviewTarget.purchase.totalAmount, reviewTarget.purchase.currency, locale)}</p><p className="mt-1 text-meta text-dtsc-muted">{t("purchases.review.explain")}</p></div>
      <BusinessList ariaLabel={t("purchases.detail.items")}>{reviewTarget.detail.purchase.items.map((item) => <BusinessListItem key={item.id} title={item.description} meta={`${quantityWithUnit(item.quantity, item.unit)} × ${formatEnterpriseAmount(item.unitPrice, reviewTarget.purchase.currency, locale)}`} status={<span className="text-body font-semibold tabular-nums text-dtsc-ink">{formatEnterpriseAmount(item.lineTotal, reviewTarget.purchase.currency, locale)}</span>} />)}</BusinessList>
      <label className="flex min-h-11 items-start gap-3 rounded-control bg-dtsc-soft p-3 text-body text-dtsc-ink"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-dtsc-accent" checked={reviewChecked} onChange={(event) => setReviewChecked(event.target.checked)} />{t("purchases.review.confirmation")}</label>
      <Field label={t("purchases.review.reason")} help={t("purchases.review.reasonHelp")}><textarea maxLength={3000} className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink md:text-sm" value={reviewReason} onChange={(event) => setReviewReason(event.target.value)} disabled={reviewBusy} /></Field>
      </div> : null}</Dialog>
    <Dialog open={createOpen || Boolean(editTarget)} onClose={closePurchaseForm} title={formTarget ? `${t(formTarget.status === "REJECTED" ? "purchases.action.correct" : "common.edit")} · ${formTarget.reference}` : t("purchases.form.title")} presentation="editor" className="h-[96dvh] max-w-5xl"
      footer={<><Button type="button" variant="outline" disabled={formSubmitting} onClick={closePurchaseForm}>{professionalErpT(displayLocale, "common.cancel")}</Button><Button type="submit" form="purchase-form" disabled={formSubmitting || !choicesRead}>{formSubmitting ? professionalErpT(displayLocale, "common.saving") : formTarget ? t("common.save") : t("purchases.form.createDraft")}</Button></>}>
      <form id="purchase-form" key={formTarget?.id || "new"} onSubmit={submitPurchase} className="grid p-4 sm:p-5 min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-5" data-dtsc-guided-form="purchase">
        {dialogError}
        {refusalNote(editTarget)}
        {choicesIncomplete ? <p role="status" className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-meta text-dtsc-warning">{t("purchases.form.choicesIncomplete")}</p> : null}
        <Field label={t("purchases.form.subject")} help={guide("subject")} required><Input name="title" defaultValue={formTarget?.title || ""} required /></Field>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
          <Field label={t("purchases.form.sourceRequest")} help={guide("sourceRequest")}><NativeSelect name={formTarget ? undefined : "requestId"} disabled={Boolean(formTarget)} defaultValue={formTarget?.requestId || ""} items={requestItems} /></Field>
          <Field label={t("purchases.form.supplier")} help={guide("supplier")} required><NativeSelect name="supplierId" defaultValue={formTarget?.supplierId || ""} items={supplierItems} required /></Field>
          <Field label={t("purchases.form.budgetLine")} help={guide("budgetLine")}><NativeSelect name="budgetLineId" defaultValue={formTarget?.budgetLineId || ""} items={budgetItems} /></Field>
          <Field label={t("purchases.form.buyer")} help={guide("buyer")}><NativeSelect name="buyerUserId" defaultValue={formTarget?.buyerUserId || ""} items={buyerItems} /></Field>
          <Field label={t("purchases.form.department")} help={guide("department")}><NativeSelect name="departmentId" defaultValue={formTarget?.departmentId || ""} items={departmentItems} /></Field>
          <Field label={t("purchases.form.priority")} help={guide("priority")}><NativeSelect name="priority" defaultValue={formTarget?.priority || "NORMAL"} items={priorityChoices(locale)} /></Field>
          <Field label={t("purchases.form.currency")} help={guide("currency")} required><NativeSelect name="currency" value={purchaseCurrency} onChange={setPurchaseCurrency} items={currencyChoices(locale)} required /></Field>
          <Field label={t("purchases.form.expectedDelivery")} help={guide("expectedDelivery")}><Input name="expectedAt" type="date" defaultValue={formTarget?.expectedAt ? new Date(formTarget.expectedAt).toISOString().slice(0, 10) : ""} /></Field>
          <Field label={guide("site")} help={guide("siteHelp")}><NativeSelect name="siteId" value={purchaseSiteId} onChange={(value) => { setPurchaseSiteId(value); const current = warehouses.find((warehouse) => warehouse.id === purchaseWarehouseId); if (current && value && current.siteId !== value) setPurchaseWarehouseId(""); }} items={siteChoices} /></Field>
          <Field label={guide("warehouse")} help={guide("warehouseHelp")}><NativeSelect name="destinationWarehouseId" value={purchaseWarehouseId} onChange={setPurchaseWarehouseId} items={purchaseWarehouseChoices} /></Field>
        </div>
        <Field label={t("purchases.form.description")} help={guide("description")}><textarea name="description" defaultValue={formTarget?.description || ""} className="min-h-24 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink md:text-sm" /></Field>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 border-y border-dtsc-border py-4">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3"><div className="min-w-0"><strong className="block break-words text-dtsc-ink">{t("purchases.form.items")}</strong><p className="mt-1 max-w-3xl break-words text-sm leading-6 text-dtsc-muted">{guide("items")}</p></div><Button type="button" variant="outline" onClick={() => setDraftItems((items) => [...items, emptyDraftItem()])}><Plus className="h-4 w-4" />{t("purchases.form.line")}</Button></div>
          {draftItems.map((item, index) => {
            const catalog = catalogById.get(item.catalogItemId);
            const step = inventoryQuantityStep(item.purchaseUnit?.sourceScale ?? catalog?.unitOfMeasure.decimalScale);
            const fetched = purchaseUnitOptions[item.catalogItemId];
            const conversions = Array.isArray(fetched) ? fetched : [];
            const choiceId = (unit: PurchaseUnitOption) => `${unit.sourceUnitId}:${unit.version}`;
            const saved = item.purchaseUnit;
            const choices = saved && !conversions.some(unit => choiceId(unit) === choiceId(saved)) ? [saved, ...conversions] : conversions;
            return <div key={index} className="grid min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,.7fr)_minmax(0,.8fr)_minmax(0,1fr)_minmax(0,.8fr)]">
            <Field label={guide("catalogItem")} help={guide("catalogItemHelp")} required><NativeSelect value={item.catalogItemId} onChange={(value) => { const catalog = catalogById.get(value); setDraftItems((items) => items.map((entry, itemIndex) => itemIndex === index ? { ...entry, catalogItemId: value, description: catalog?.name || entry.description, unit: catalog ? (catalog.unitOfMeasure.symbol || catalog.unitOfMeasure.code) : "", purchaseUnit: undefined, unitPrice: catalog?.indicativeCost != null ? String(catalog.indicativeCost) : entry.purchaseUnit ? "" : entry.unitPrice } : entry)); }} items={catalogChoices} required /></Field>
            <Field label={guide("lineDescription")} help={guide("lineDescriptionHelp")} required><Input value={item.description} onChange={(event) => setDraftItems((items) => items.map((entry, itemIndex) => itemIndex === index ? { ...entry, description: event.target.value } : entry))} required /></Field>
            <Field label={guide("quantity")} help={item.purchaseUnit ? guide("purchaseQuantityUnitHelp") : guide("quantityHelp")} required><Input value={item.quantity} onChange={(event) => setDraftItems((items) => items.map((entry, itemIndex) => itemIndex === index ? { ...entry, quantity: event.target.value } : entry))} type="number" min={step} step={step} max="1000000" inputMode="decimal" disabled={!step} required /></Field>
            <Field label={guide("unit")} help={guide(fetched === "error" ? "purchaseUnitLookupError" : choices.length ? "purchaseUnitConfigured" : "unitHelp")} required>
              {choices.length && catalog ? <NativeSelect value={saved ? choiceId(saved) : "stock"} onChange={(value) => {
                const purchaseUnit = choices.find(unit => choiceId(unit) === value);
                setDraftItems(items => items.map((entry, itemIndex) => itemIndex === index ? {
                  ...entry, unit: purchaseUnit?.sourceCode || catalog.unitOfMeasure.symbol || catalog.unitOfMeasure.code, purchaseUnit, unitPrice: "",
                } : entry));
              }} items={[
                { id: "stock", label: `${guide("purchaseUnitStock")} · ${catalog.unitOfMeasure.symbol || catalog.unitOfMeasure.code}` },
                ...choices.map(unit => ({ id: choiceId(unit), label: `${unit.sourceName || unit.sourceCode} · ${unit.factor} ${unit.targetCode}` })),
              ]} required /> :
                <div data-dtsc-canonical-unit aria-live="polite" className="flex h-11 min-w-0 items-center rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-semibold text-dtsc-ink md:text-sm">{item.unit || t("common.notSpecified")}</div>}
            </Field>
            <Field label={guide("unitPrice")} help={item.purchaseUnit ? guide("purchaseUnitPriceHelp") : guide("unitPriceHelp")} required><Input value={item.unitPrice} onChange={(event) => setDraftItems((items) => items.map((entry, itemIndex) => itemIndex === index ? { ...entry, unitPrice: event.target.value } : entry))} type="number" min="0" step="0.01" required /></Field>
            <Field label={guide("taxRate")} help={guide("taxRateHelp")}><Input value={item.taxRate} onChange={(event) => setDraftItems((items) => items.map((entry, itemIndex) => itemIndex === index ? { ...entry, taxRate: event.target.value } : entry))} type="number" min="0" max="100" step="0.01" /></Field>
            </div>;
          })}
        </div>
        <section aria-label={professionalErpT(displayLocale, "sales.estimate")} aria-live="polite" aria-atomic="true" data-purchase-estimate className="min-w-0">
          <h3 className="mb-2 text-heading text-dtsc-ink">{professionalErpT(displayLocale, "sales.estimate")}</h3>
          {estimate && purchaseCurrency ? amounts({ subtotal: estimate.subtotal, tax: estimate.tax, total: estimate.total, currency: purchaseCurrency }) : <p className="text-meta text-dtsc-muted">{t("purchases.form.estimateIncomplete")}</p>}
          <p className="mt-2 text-meta text-dtsc-muted">{t("purchases.form.estimateHelp")}</p>
        </section>
      </form>
    </Dialog>

    <Dialog open={Boolean(approvalTarget)} onClose={() => setApprovalTarget(null)} title={t("purchases.approval.title")} description={approvalTarget?.title} footer={<><Button type="button" variant="outline" onClick={() => setApprovalTarget(null)}>{professionalErpT(displayLocale, "common.cancel")}</Button><Button type="submit" form="purchase-approval-form" disabled={actionSubmitting}>{t("purchases.approval.submit")}</Button></>}><form id="purchase-approval-form" onSubmit={(event) => { event.preventDefault(); if (!approvalTarget || actionSubmitting) return; setActionSubmitting(true); setMessage(""); const approver = String(new FormData(event.currentTarget).get("approverUserId") || ""); void runAction(approvalTarget, "SUBMIT", approver).catch((error) => setMessage(readable(error))).finally(() => setActionSubmitting(false)); }} className="grid gap-4">{dialogError}<Field label={t("purchases.approval.designated")} help={guide("approver")} required><EnterpriseApproverSelect organizationId={organizationId} moduleCode="SUPPLIERS_PURCHASES" locale={locale} /></Field></form></Dialog>

    <Dialog open={Boolean(receiveTarget)} onClose={() => { if (!receiveSubmitting) { setReceiveTarget(null); setReceiveWarehouseId(""); setReceiveLocationId(""); } }} title={t("purchases.receive.title")} description={receiveTarget?.purchase.reference} presentation="editor" className="max-w-4xl"
      footer={<><Button type="button" variant="outline" disabled={receiveSubmitting} onClick={() => { setReceiveTarget(null); setReceiveWarehouseId(""); setReceiveLocationId(""); }}>{professionalErpT(displayLocale, "common.cancel")}</Button><Button type="submit" form="purchase-receipt-form" disabled={receiveSubmitting || !receiptLines.some((line) => line.decimalScale !== null)}>{receiveSubmitting ? professionalErpT(displayLocale, "common.saving") : t("purchases.receive.save")}</Button></>}>
      <form id="purchase-receipt-form" onSubmit={receive} className="grid min-w-0 gap-4 p-4 sm:p-5">
        {dialogError}
        {receiveRequiresWarehouse ? <div className="grid min-w-0 gap-3 md:grid-cols-2">
          <Field label={guide("receiptWarehouse")} help={guide("receiptWarehouseHelp")} required><NativeSelect name="warehouseId" value={receiveWarehouseId} onChange={(value) => { setReceiveWarehouseId(value); setReceiveLocationId(""); }} items={receiveWarehouseChoices} required /></Field>
          <Field label={guide("receiptLocation")} help={guide("receiptLocationHelp")}><NativeSelect name="storageLocationId" value={receiveLocationId} onChange={setReceiveLocationId} items={receiveLocationChoices} /></Field>
        </div> : null}
        {receiptLines.map(({ purchaseItemId, decimalScale, remaining, stockScale, stockUnit, factor }) => {
          const item = receiveTarget?.purchase.items.find((line) => line.id === purchaseItemId);
          if (!item) return null;
          const step = inventoryQuantityStep(decimalScale ?? undefined);
          const batchStep = inventoryQuantityStep(stockScale ?? decimalScale ?? undefined);
          const batchLimit = factor && decimalScale !== null && stockScale !== undefined
            ? projectInventoryQuantityInput(remaining, decimalScale, factor, stockScale) : remaining;
          const rule = receiptRule(receiveTarget, item.id);
          const displayRemaining = localizeInventoryQuantity(remaining, enterpriseCoreIntlLocale(locale));
          return <div key={item.id} className="grid min-w-0 gap-2 border-b border-dtsc-border pb-3">
            <Field label={t("purchases.receive.ordered", { description: item.description, quantity: displayRemaining, unit: item.unit })} help={step ? guide("receiptQuantity") : guide("receiptUnitUnverified")}>
              <Input name={`quantity_${item.id}`} type="number" min="0" max={remaining} step={step} disabled={!step} defaultValue="0" inputMode="decimal" />
            </Field>
            {step && rule?.lotTracking ? <div className="grid min-w-0 gap-2">
              <p className="text-xs font-semibold text-dtsc-muted">{guide(factor ? "receiptBatchStockUnits" : "receiptBatchHelp")}</p>
              {(receiptBatches[item.id] || []).map((batch, index) => <div key={index} className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-2 sm:grid-cols-2">
                {([
                  ["lotNumber", guide("receiptBatchNumber"), "text"],
                  ["quantity", stockUnit ? `${guide("receiptBatchQuantity")} · ${stockUnit}` : guide("receiptBatchQuantity"), "number"],
                  ["productionDate", guide("receiptBatchProduction"), "date"],
                  ["expiryDate", guide(rule.expiryTracking ? "receiptBatchExpiryRequired" : "receiptBatchExpiry"), "date"],
                ] as const).map(([field, label, type]) => <Field key={field} label={label}>
                  <Input type={type} min={type === "number" ? batchStep : undefined} step={type === "number" ? batchStep : undefined} max={type === "number" ? batchLimit ?? undefined : undefined} inputMode={type === "number" ? "decimal" : undefined} maxLength={field === "lotNumber" ? 120 : undefined} value={batch[field]} onChange={(event) => {
                    const value = event.target.value;
                    setReceiptBatches((previous) => ({ ...previous, [item.id]: (previous[item.id] || []).map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row) }));
                  }} />
                </Field>)}
                <Button type="button" variant="outline" className="sm:col-span-2" onClick={() => setReceiptBatches((previous) => ({ ...previous, [item.id]: (previous[item.id] || []).filter((_, rowIndex) => rowIndex !== index) }))}>{guide("receiptBatchRemove")}</Button>
              </div>)}
              <Button type="button" variant="outline" disabled={(receiptBatches[item.id] || []).length >= 100} onClick={() => setReceiptBatches((previous) => ({ ...previous, [item.id]: [...(previous[item.id] || []), emptyReceiptBatch()] }))}><Plus className="h-4 w-4" />{guide("receiptBatchAdd")}</Button>
            </div> : null}
          </div>;
        })}
        <Field label={t("purchases.receive.notes")} help={guide("receiptNotes")}><textarea name="notes" className="min-h-24 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink md:text-sm" /></Field>
      </form>
    </Dialog>

    <Dialog open={Boolean(pendingAction)} onClose={() => { if (!actionSubmitting) { setPendingAction(null); setActionReason(""); } }} title={pendingAction?.label || ""} description={guide("actionReview")}
      footer={<><Button type="button" variant="outline" disabled={actionSubmitting} onClick={() => { setPendingAction(null); setActionReason(""); }}>{t("purchases.review.back")}</Button><Button type="button" variant={actionRequiresReason ? "destructive" : "default"} disabled={actionSubmitting} onClick={() => void confirmPendingAction()}>{actionSubmitting ? professionalErpT(displayLocale, "common.saving") : t("common.confirm")}</Button></>}>{pendingAction ? <div className="grid gap-4">
      {dialogError}
      <div className="min-w-0"><h3 className="text-heading text-dtsc-ink">{pendingAction.item.title}</h3><p className="mt-1 text-meta text-dtsc-muted">{`${supplierName(pendingAction.item.supplier)} · ${pendingAction.item.reference}`}</p><p className="mt-1 text-body font-semibold tabular-nums text-dtsc-ink">{formatEnterpriseAmount(pendingAction.item.totalAmount, pendingAction.item.currency, locale)}</p></div>
      {actionRequiresReason ? <Field label={guide("actionReason")} help={guide("actionReasonHelp")} required><textarea value={actionReason} onChange={(event) => setActionReason(event.target.value)} minLength={3} required className="min-h-28 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink md:text-sm" /></Field> : null}</div> : null}</Dialog>

    <Dialog open={Boolean(detail)} onClose={closeDetail} title={detail?.purchase.title || ""} description={detail ? `${supplierName(detail.purchase.supplier)} · ${detail.purchase.reference}` : undefined} className="max-w-3xl"
      footer={detailItem ? <RecordFooter label={t("purchases.actions")} actions={actionsFor(detailItem).filter((action) => action.id !== "open")} next={nextStep[detailItem.status]} onClose={closeDetail} /> : undefined}>{detail && detailItem ? <div role="group" aria-label={t("purchases.detail.title")} tabIndex={0} className="grid min-w-0 gap-5 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
      {dialogError}
      {standing(detailItem, true)}
      {refusalNote(detail)}
      {detail.purchase.description ? <p className="whitespace-pre-wrap break-words text-body text-dtsc-ink">{detail.purchase.description}</p> : null}
      <RecordFacts facts={[
        { label: t("purchases.form.expectedDelivery"), value: detail.purchase.expectedAt ? professionalErpDate(detail.purchase.expectedAt, displayLocale) : t("common.notSpecified") },
        { label: t("purchases.form.budgetLine"), value: detail.purchase.budgetLine ? `${detail.purchase.budgetLine.budget.reference} · ${detail.purchase.budgetLine.name}` : t("purchases.unbudgeted") },
        ...(detail.operationalLink ? [
          { label: guide("site"), value: sites.find((site) => site.id === detail.operationalLink?.siteId)?.name || t("common.notSpecified") },
          { label: guide("warehouse"), value: warehouses.find((warehouse) => warehouse.id === detail.operationalLink?.destinationWarehouseId)?.name || t("common.notSpecified") },
        ] : []),
      ]} />
      <section className="grid min-w-0 gap-3"><h3 className="text-heading text-dtsc-ink">{t("purchases.detail.items")}</h3>
        <BusinessList ariaLabel={t("purchases.detail.items")}>{detail.purchase.items.map((item) => { const link = detail.itemCatalogLinks.find((entry) => entry.purchaseItemId === item.id); const catalog = catalogItems.find((entry) => entry.id === link?.catalogItemId); return <BusinessListItem key={item.id} title={item.description}
          meta={`${quantityWithUnit(item.quantity, item.unit)} × ${formatEnterpriseAmount(item.unitPrice, detail.purchase.currency, locale)}`}
          description={catalog ? [catalog.code, catalog.name === item.description ? "" : catalog.name].filter(Boolean).join(" · ") : undefined}
          status={<span className="text-body font-semibold tabular-nums text-dtsc-ink [overflow-wrap:anywhere]">{formatEnterpriseAmount(item.lineTotal, detail.purchase.currency, locale)}</span>} />; })}</BusinessList>
        {amounts({ subtotal: detail.purchase.subtotalAmount, tax: detail.purchase.taxAmount, total: detail.purchase.totalAmount, currency: detail.purchase.currency })}
      </section>
      {detail.purchase.receipts.length ? <section className="grid min-w-0 gap-3"><h3 className="text-heading text-dtsc-ink">{`${t("purchases.detail.receipts")} · ${detail.purchase.receipts.length}`}</h3><PurchaseReceiptTrace key={detail.purchase.id} organizationId={organizationId} purchaseId={detail.purchase.id} locale={locale || "fr"} focusMovementId={detail.purchase.id === linkedPurchaseId ? linkedMovementId : null} /></section> : null}
      {detail.approvals.length ? <section className="grid min-w-0 gap-3"><h3 className="text-heading text-dtsc-ink">{t("purchases.detail.approvals")}</h3><BusinessList ariaLabel={t("purchases.detail.approvals")}>{detail.approvals.map((approval) => <BusinessListItem key={approval.id} title={memberName(approval.approverUserId) || t("purchases.detail.approver")}
        meta={approval.decidedAt || approval.requestedAt ? professionalErpDate(approval.decidedAt || approval.requestedAt, displayLocale) : undefined} description={approval.decisionComment && approval !== decidedApproval && approval.decisionComment !== "SELF_APPROVAL_OVERRIDE" ? approval.decisionComment : undefined}
        status={<StatusBadge tone={statusTone(approval.status)}>{statusLabel(locale, approval.status)}</StatusBadge>} />)}</BusinessList></section> : null}
      {detail.events.length ? <section className="grid min-w-0 gap-2"><h3 className="text-heading text-dtsc-ink">{t("purchases.detail.timeline")}</h3><ol className="grid min-w-0 gap-2">{detail.events.slice(0, 8).map((event) => <li key={event.id} className="min-w-0 text-meta text-dtsc-muted"><span className="text-dtsc-ink">{t(eventLabels[event.eventType || ""] || "purchases.event.updated")}</span>{` · ${professionalErpDate(event.createdAt, displayLocale)}`}{eventReason(event) ? <span className="block whitespace-pre-wrap break-words">{eventReason(event)}</span> : null}</li>)}</ol></section> : null}
    </div> : null}</Dialog>
  </>;
}
