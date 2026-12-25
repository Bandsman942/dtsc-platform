"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Ban, CheckCircle2, ChevronDown, Coins, Eye, FileMinus2, FileText, Pencil, Plus, Printer, Send, ShieldCheck, ShoppingCart, Trash2, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { knownTotal, RecordFacts, RecordFooter, RegisterPager, RegisterStanding, replaceAddress } from "@/components/enterprise/professional/register-parts";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import { FinanceAmountsDialog } from "@/components/enterprise/professional/finance-amounts-dialog";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { FinanceReferenceSelect, type FinanceReferenceOption } from "@/components/enterprise/core-v2/finance-reference-select";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import {
  FinanceCollaboration,
  FinanceDetailGrid,
  FinanceDetailValue,
  financeMutation,
  financeRecordTitle,
  type FinanceRecord,
} from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { useOperationalFinanceCollection, fetchOperationalFinanceRecord } from "@/components/enterprise/professional/use-operational-finance-collection";
import { formatAnalyticsAmount, type FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import {
  ProfessionalError,
  ProfessionalFormSection,
  ProfessionalHelp,
  ProfessionalLoading,
  ProfessionalSearch,
  ProfessionalTabs,
} from "@/components/enterprise/professional/professional-erp-ui";
import { financeDate, financeMoney, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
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
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";
import { estimateQuote } from "@/lib/enterprise/crm-sales/quote-estimate";
import { purchaseFormGuidance } from "@/lib/enterprise/purchase-form-i18n";
import { SupplierClaimCompensationPanel } from "@/components/enterprise/professional/supplier-claim-compensation-panel";

type Props = {
  organizationId: string;
  organizationName: string;
  definition: EnterpriseModuleDefinition;
  locale?: string | null;
  canCreate: boolean;
  canSubmit: boolean;
  canWrite: boolean;
  canApprove: boolean;
  canManage: boolean;
};

type RecordCapabilities = {
  canEdit?: boolean;
  canSubmit?: boolean;
  canReview?: boolean;
  canApprove?: boolean;
  canReject?: boolean;
  canPost?: boolean;
  canCancel?: boolean;
  canCreateCredit?: boolean;
};
import type { PurchaseReceiptMatchDetails } from "@/lib/enterprise/accounting/purchase-receipt-match";
import { localizeInventoryQuantity } from "@/lib/enterprise/inventory/quantity-display";

type InvoiceRecord = FinanceRecord & {
  createdByUserId?: string;
  invoiceDate?: string;
  creditDate?: string;
  dueDate?: string | null;
  grandTotal?: string | number;
  outstandingAmount?: string | number;
  supplierReturnReservedAmount?: string;
  compensationReservedAmount?: string;
  payableAllocatableAmount?: string;
  supplierReturnAllocatableAmount?: string;
  supplierReturn?: { id:string; reference:string; status:string; purchaseId:string; sourceMovementId:string; currencyCode:string; totalCost:string; recoverableTaxAmount?:string; supplierCreditNoteId:string|null; settlementPayableAmount?:string|null; settlementClaimAmount?:string|null } | null;
  salesInvoiceId?: string;
  retailOrigin?: { invoiceId: string; invoiceNumber: string; siteId: string; returnRequestId: string | null; returnNumber: string | null; returnStatus: string } | null;
  supplierInvoiceId?: string;
  replacementCreditNoteId?: string|null;
  items?: Array<{ id: string; description: string; quantity: string | number; unitPrice: string | number; discountAmount?: string | number; netAmount?: string | number }>;
  /** The customer or the supplier, by name. */
  partyName?: string | null;
  /** Why the record came back to its author, as long as it was not submitted again. */
  refusal?: { reason: string; decidedAt?: string | null } | null;
  purchaseId?: string | null;
  reason?: string;
  salesInvoice?: { id: string; number: string } | null;
  supplierInvoice?: { id: string; number: string } | null;
  subtotal?: string | number;
  discountTotal?: string | number;
  taxTotal?: string | number;
  amountPaid?: string | number;
  amountCredited?: string | number;
  pendingApproverName?: string | null;
  /** Something left to settle after the last day, as the server counts it. */
  isLate?: boolean;
  capabilities?: RecordCapabilities;
  threeWayMatch?: { status?: string; quantityVariance?: string | number; priceVariance?: string | number; taxVariance?: string | number; lineMatchJson?: PurchaseReceiptMatchDetails | null; overrideReason?: string | null } | null;
};
type RefundClaim = {id:string;reference:string;invoiceReference:string;businessPartyId:string;currencyCode:string;creditDate:string;original:string;refunded:string;compensated:string;compensationReserved:string;reserved:string;remaining:string;available:string;canCreate:boolean};
type InvoiceLine = {
  key: string;
  catalogItemId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  discountAmount: string;
  expenseAccountId: string;
  taxCodeId: string;
  additionalTaxCodeIds: string[];
  taxCalculationMode: "NET" | "SEQUENTIAL";
  taxEvidenceReference: string;
  taxRecoveryRequested: boolean;
  /** The line of an invoice being modified: its choices by name, and what the form does not show but must not lose. */
  saved?: { catalogItem: FinanceReferenceOption | null; expenseAccount: FinanceReferenceOption | null; kept: Record<string, string> };
};
type ReferenceName = "customer" | "supplier" | "salesOrder" | "fulfillment" | "contract" | "purchase" | "purchaseReceipt" | "expense" | "asset" | "project";
/** An invoice as it was saved, for its author to correct. Given by the server only when it can be. */
type InvoiceEdit = {
  id: string; revision: number; invoiceDate: string; dueDate: string | null; currencyCode: string; paymentTerms: string; notes: string;
  references: Record<ReferenceName, FinanceReferenceOption | null>;
  items: Array<Omit<InvoiceLine, "key" | "catalogItemId" | "expenseAccountId" | "saved"> & { id: string; catalogItem: FinanceReferenceOption | null; expenseAccount: FinanceReferenceOption | null; kept: Record<string, string> }>;
};
type AvailableTax = { id: string; code: string; nameFr: string; nameEn: string; taxTreatment: string; category: string };
type RecordKind = "invoice" | "credit" | "balance";
type OpenRecord = { record: InvoiceRecord; kind: RecordKind };
type ActionTarget = { record: InvoiceRecord; action: string; kind: "invoice" | "credit" };

type InvoiceTab = "invoices" | "balances" | "credits";
/** The views of the first version stay valid in the address: other screens and saved links lead to them. */
const tabOfAddress = (value: string | null): InvoiceTab => value === "credits" ? "credits" : ["balances", "ageing", "overdue", "to-pay"].includes(value || "") ? "balances" : "invoices";
/** Balances open on what is left to settle; a settled one is a filter away. */
const defaultView: Record<InvoiceTab, string> = { invoices: "", balances: "OPEN", credits: "" };
const viewOfAddress = (value: string | null) => value === "overdue" ? "LATE" : value === "to-approve" ? "WORKFLOW" : value === "to-post" ? "APPROVED" : defaultView[tabOfAddress(value)];
/** Not statuses: what waits for this person, and what should already be settled. The server counts them. */
const SERVER_VIEWS = ["TO_DECIDE", "LATE"];
const AGE_VIEWS = ["TO_DUE", "D1_30", "D31_60", "D61_90", "D90_PLUS"];
const viewLabels: Record<string, EnterpriseFinanceKey> = {
  TO_DECIDE: "toApprove", LATE: "overdue", WORKFLOW: "pendingApproval", DRAFT: "drafts", OPEN: "openBalances", CLOSED: "settledBalances",
  TO_DUE: "notDue", D1_30: "ageing1To30", D31_60: "ageing31To60", D61_90: "ageing61To90", D90_PLUS: "ageingOver90",
};
/** The links of Validations, of notifications and of the other modules: which record they name, and its kind. */
const LINKED_ENTITIES: Record<string, RecordKind> = {
  EnterpriseSalesInvoice: "invoice", EnterpriseSupplierInvoice: "invoice", EnterpriseSalesCreditNote: "credit", EnterpriseSupplierCreditNote: "credit",
  EnterpriseReceivable: "balance", EnterprisePayable: "balance",
};
const LINK_PARAMS = ["invoiceId", "supplierInvoiceId", "invoice", "creditNoteId", "supplierCreditNoteId", "creditNote", "recordId", "entityType"];

const invoiceT = (locale: FinanceLocale, key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
const copy = invoiceT;
const newLine = (index: number): InvoiceLine => ({ key: `invoice-${Date.now()}-${index}`, catalogItemId: "", description: "", quantity: "1", unitPrice: "0", discountAmount: "0", expenseAccountId: "", taxCodeId: "", additionalTaxCodeIds: [], taxCalculationMode: "NET", taxEvidenceReference: "", taxRecoveryRequested: false });

function actionLabel(action: string, locale: FinanceLocale) {
  if (action === "SUBMIT") return invoiceT(locale, "actionSubmit");
  if (action === "APPROVE") return invoiceT(locale, "actionApprove");
  if (action === "REJECT") return invoiceT(locale, "actionReject");
  if (action === "REQUEST_CORRECTION") return invoiceT(locale, "actionRequestCorrection");
  if (action === "ISSUE") return invoiceT(locale, "actionIssueAndPost");
  if (action === "POST") return invoiceT(locale, "post");
  if (action === "CANCEL") return invoiceT(locale, "cancelInvoice");
  if (action === "REVIEW") return locale === "en" ? "Review" : "Revoir";
  return action;
}

function invoiceTransitionActions(status: string | undefined, locale: FinanceLocale, isReceivables: boolean) {
  if (status === "DRAFT" || status === "REJECTED") return [
    { action: "SUBMIT", label: actionLabel("SUBMIT", locale), icon: Send },
    { action: "CANCEL", label: actionLabel("CANCEL", locale), icon: Ban, destructive: true },
  ];
  if (isReceivables && status === "PENDING_APPROVAL") return [
    { action: "APPROVE", label: actionLabel("APPROVE", locale), icon: CheckCircle2 },
    { action: "REQUEST_CORRECTION", label: actionLabel("REQUEST_CORRECTION", locale), icon: Send },
    { action: "REJECT", label: actionLabel("REJECT", locale), icon: XCircle, destructive: true },
  ];
  if (!isReceivables && status === "PENDING_REVIEW") return [
    { action: "REVIEW", label: actionLabel("REVIEW", locale), icon: CheckCircle2 },
    { action: "REJECT", label: actionLabel("REJECT", locale), icon: XCircle, destructive: true },
  ];
  if (!isReceivables && status === "PENDING_APPROVAL") return [
    { action: "APPROVE", label: actionLabel("APPROVE", locale), icon: CheckCircle2 },
    { action: "REJECT", label: actionLabel("REJECT", locale), icon: XCircle, destructive: true },
  ];
  if (status === "APPROVED") return [{ action: isReceivables ? "ISSUE" : "POST", label: actionLabel(isReceivables ? "ISSUE" : "POST", locale), icon: ShieldCheck }];
  return [];
}

function creditTransitionActions(status: string | undefined, locale: FinanceLocale) {
  if (status === "DRAFT" || status === "REJECTED") return [{ action: "SUBMIT", label: actionLabel("SUBMIT", locale), icon: Send }];
  if (status === "PENDING_APPROVAL") return [
    { action: "APPROVE", label: actionLabel("APPROVE", locale), icon: CheckCircle2 },
    { action: "REJECT", label: actionLabel("REJECT", locale), icon: XCircle, destructive: true },
  ];
  if (status === "APPROVED") return [{ action: "POST", label: actionLabel("POST", locale), icon: ShieldCheck }];
  return [];
}

/** The next step of a record, for the person who can take it: the only main action. */
const nextSteps = ["SUBMIT", "REVIEW", "APPROVE", "ISSUE", "POST"];
function retailReturnStatusKey(status: string): EnterpriseFinanceKey {
  if (status === "SUBMITTED") return "retailReturnSubmitted";
  if (status === "INSPECTED") return "retailReturnInspected";
  if (status === "APPROVED") return "retailReturnApproved";
  if (status === "FINANCE_PENDING") return "retailReturnFinancePending";
  if (status === "REFUND_PENDING") return "retailReturnRefundPending";
  if (status === "COMPLETED") return "retailReturnCompleted";
  if (status === "REJECTED") return "retailReturnRejected";
  return "retailCreditUnlinked";
}

function capabilityAllowsAction(record: InvoiceRecord, action: string) {
  const caps = record.capabilities || {};
  if (action === "SUBMIT") return Boolean(caps.canSubmit);
  if (action === "REVIEW") return Boolean(caps.canReview);
  if (action === "APPROVE") return Boolean(caps.canApprove);
  if (action === "REJECT") return Boolean(caps.canReject);
  if (action === "REQUEST_CORRECTION") return Boolean(caps.canReject);
  if (action === "CANCEL") return Boolean(caps.canCancel);
  if (action === "POST" || action === "ISSUE") return Boolean(caps.canPost);
  return false;
}

export function EnterpriseFinanceInvoicesWorkspace(props: Props) {
  const { organizationId, organizationName, definition, locale: rawLocale, canCreate, canSubmit, canWrite, canApprove, canManage } = props;
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const t = (key: EnterpriseFinanceKey) => copy(locale, key);
  const { context: businessContext } = useEnterpriseBusinessContext(organizationId);
  const moduleCode = definition.code as "FINANCE_RECEIVABLES" | "FINANCE_PAYABLES";
  const isReceivables = moduleCode === "FINANCE_RECEIVABLES";
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<InvoiceTab>(() => tabOfAddress(searchParams.get("tab")));
  /** One status, or one of the views the server counts. */
  const [view, setView] = useState(() => viewOfAddress(searchParams.get("tab")));
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [open, setOpen] = useState<OpenRecord | null>(null);
  const [amountsOpen, setAmountsOpen] = useState(false);
  const [refundClaim,setRefundClaim]=useState<RefundClaim|null>(null);
  const activeOrganizationIdRef=useRef(organizationId);
  const [refundPaymentId,setRefundPaymentId]=useState<string|null>(null);
  const [refundBankValid,setRefundBankValid]=useState(false);
  const [refundKey,setRefundKey]=useState("");
  const [createOpen, setCreateOpen] = useState(false);
  /** The invoice being modified. Without it, the form creates one. */
  const [editing, setEditing] = useState<InvoiceEdit | null>(null);
  const [actionTarget, setActionTarget] = useState<ActionTarget | null>(null);
  const [creditTarget, setCreditTarget] = useState<InvoiceRecord | null>(null);
  const [lines, setLines] = useState<InvoiceLine[]>([newLine(0)]);
  const [availableTaxes, setAvailableTaxes] = useState<AvailableTax[]>([]);
  const [taxSelectorMessage, setTaxSelectorMessage] = useState("");
  const [selectedPartyId, setSelectedPartyId] = useState("");
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [selectedSupplierPartyId, setSelectedSupplierPartyId] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [selectedPurchaseId, setSelectedPurchaseId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  useToastMessage(message, "success");
  useToastMessage(errorMessage, "error");

  // This workspace can survive a change of enterprise. Close any old tenant's
  // financial editors before displaying another company's data.
  useEffect(() => {
    activeOrganizationIdRef.current = organizationId;
    setRefundClaim(null);
    setRefundPaymentId(null);
    setRefundKey("");
    setRefundBankValid(false);
    setOpen(null);
    setActionTarget(null);
    setCreditTarget(null);
    setCreateOpen(false);
    setEditing(null);
    setBusy(false);
  }, [organizationId]);

  useEffect(() => {
    if (!createOpen) return;
    const controller = new AbortController();
    void fetch(`/api/enterprise/${organizationId}/taxes?pageSize=100`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("FINANCE_TAX_VIEW_REQUIRED");
        return response.json() as Promise<{ items?: AvailableTax[] }>;
      })
      .then((data) => { if (!controller.signal.aborted) { setAvailableTaxes(data.items || []); setTaxSelectorMessage(""); } })
      .catch((error: unknown) => { if (!(error instanceof Error && error.name === "AbortError")) setTaxSelectorMessage(locale === "en" ? "Tax catalog access requires Finance Tax permission." : "Accès au référentiel fiscal soumis à la permission Finance Taxes."); });
    return () => controller.abort();
  }, [createOpen, organizationId, locale]);

  const endpointName = useMemo(() => {
    if (tab === "credits") return isReceivables ? "sales-credit-notes" : "supplier-credit-notes";
    if (tab === "invoices") return isReceivables ? "sales-invoices" : "supplier-invoices";
    return isReceivables ? "receivables" : "payables";
  }, [isReceivables, tab]);
  const endpoint = `/api/enterprise/${organizationId}/${endpointName}`;
  const filters = useMemo<Record<string, string | boolean | undefined>>(() => ({
    overdue: tab === "balances" && view === "LATE" ? true : undefined,
    ageBucket: tab === "balances" && AGE_VIEWS.includes(view) ? view : undefined,
    scope: tab !== "balances" && SERVER_VIEWS.includes(view) ? view : undefined,
    workflowPending: tab === "invoices" && view === "WORKFLOW" ? true : undefined,
    dateFrom, dateTo,
  }), [dateFrom, dateTo, tab, view]);
  const status = [...SERVER_VIEWS, ...AGE_VIEWS, "WORKFLOW"].includes(view) ? "" : view;
  const collection = useOperationalFinanceCollection<InvoiceRecord>({ endpoint, page, search, status, filters, refreshKey });
  const exportColumns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => financeRecordTitle(row as FinanceRecord, locale) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(String(row.status || ""), locale) },
    { key: "date", labelFr: "Date de la pièce / échéance", labelEn: "Document date / due date", get: (row) => financeDate(row.invoiceDate || row.creditDate || row.dueDate, locale) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode || row.currency || "") },
    { key: "total", labelFr: "Total", labelEn: "Total", get: (row) => String(row.grandTotal ?? row.originalAmount ?? row.totalAmount ?? row.amount ?? row.balanceDue ?? "") },
    ...(!isReceivables && endpointName !== "supplier-credit-notes" ? [
      { key: "returnReserved", labelFr: purchaseFormGuidance("fr","returnFinanceExportReserved"),labelEn:purchaseFormGuidance("en","returnFinanceExportReserved"),get:(row:Record<string,unknown>)=>String(row.supplierReturnReservedAmount ?? "") },
      { key: "returnAllocatable", labelFr: purchaseFormGuidance("fr","returnFinanceExportAllocatable"),labelEn:purchaseFormGuidance("en","returnFinanceExportAllocatable"),get:(row:Record<string,unknown>)=>String(row.supplierReturnAllocatableAmount ?? "") },
      { key: "claimOffsetReserved", labelFr: "Compensations réservées", labelEn: "Reserved claim offsets",get:(row:Record<string,unknown>)=>String(row.compensationReservedAmount ?? "") },
      { key: "claimOffsetPosted", labelFr: "Compensations comptabilisées", labelEn: "Posted non-cash offsets",get:(row:Record<string,unknown>)=>String(row.compensatedAmount ?? "") },
      { key: "payableAvailable", labelFr: "Dette mobilisable", labelEn: "Available payable",get:(row:Record<string,unknown>)=>String(row.payableAllocatableAmount ?? "") },
      { key: "returnClaim", labelFr: purchaseFormGuidance("fr","returnSettlementRecognized"),labelEn:purchaseFormGuidance("en","returnSettlementRecognized"),get:(row:Record<string,unknown>)=>{const linked=row.supplierReturn as InvoiceRecord["supplierReturn"];return linked?.status==="RECONCILED"?String(linked.settlementClaimAmount ?? ""):"";} },
    ] : []),
    { key: "party", labelFr: translateEnterpriseFinance("fr", isReceivables ? "customer" : "supplier"), labelEn: translateEnterpriseFinance("en", isReceivables ? "customer" : "supplier"), get: (row) => String(row.partyName || "") },
    ...(tab === "credits" ? [] : [{ key: "outstanding", labelFr: translateEnterpriseFinance("fr", "outstanding"), labelEn: translateEnterpriseFinance("en", "outstanding"), get: (row: Record<string, unknown>) => String(row.outstandingAmount ?? "") }]),
  ];

  const recordUnavailable = professionalErpT(locale, "common.recordUnavailable");
  const recordEndpoint = (kind: RecordKind) => `/api/enterprise/${organizationId}/${kind === "credit"
    ? (isReceivables ? "sales-credit-notes" : "supplier-credit-notes")
    : kind === "balance" ? (isReceivables ? "receivables" : "payables") : (isReceivables ? "sales-invoices" : "supplier-invoices")}`;
  const linkedCredit = searchParams.get(isReceivables ? "creditNoteId" : "supplierCreditNoteId") || searchParams.get("creditNote");
  const linkedInvoice = searchParams.get(isReceivables ? "invoiceId" : "supplierInvoiceId") || searchParams.get("invoice");
  const linkedKind: RecordKind | undefined = linkedCredit ? "credit" : linkedInvoice ? "invoice" : LINKED_ENTITIES[searchParams.get("entityType") || ""];
  const linkedId = linkedCredit || linkedInvoice || (linkedKind ? searchParams.get("recordId") : null);
  const linkedEndpoint = linkedKind ? recordEndpoint(linkedKind) : "";
  useEffect(() => {
    if (!linkedId || !linkedKind) return;
    let active = true;
    fetchOperationalFinanceRecord<InvoiceRecord>(linkedEndpoint, linkedId)
      .then((record) => { if (!active) return; if (record) setOpen({ record, kind: linkedKind }); else setErrorMessage(recordUnavailable); })
      .catch((error) => { if (active) setErrorMessage(safeFinanceError(error, recordUnavailable, locale)); });
    return () => { active = false; };
  }, [linkedEndpoint, linkedId, linkedKind, locale, recordUnavailable]);

  /** Closing a record named by the address clears it, so that a refresh does not open it again. */
  function closeRecord() {
    setOpen(null);
    if (linkedId) replaceAddress((params) => LINK_PARAMS.forEach((name) => params.delete(name)));
  }

  /** The invoice behind a balance or a credit note, with its lines and its actions. */
  async function openLinkedInvoice(invoiceId: string) {
    setBusy(true); setErrorMessage("");
    try {
      const record = await fetchOperationalFinanceRecord<InvoiceRecord>(recordEndpoint("invoice"), invoiceId);
      if (!record) throw new Error(recordUnavailable);
      setOpen({ record, kind: "invoice" });
    } catch (error) { setErrorMessage(safeFinanceError(error, recordUnavailable, locale)); }
    finally { setBusy(false); }
  }

  // "Facture fournisseur" on a purchase opens this form with its supplier and its purchase (#1373).
  const linkedPurchaseId = !isReceivables && canCreate ? searchParams.get("purchaseId") || "" : "";
  const linkedSupplierId = linkedPurchaseId ? searchParams.get("supplierId") || "" : "";
  useEffect(() => { if (linkedPurchaseId) setCreateOpen(true); }, [linkedPurchaseId, organizationId]);

  function resetCreate() {
    if (linkedPurchaseId) replaceAddress((params) => { params.delete("purchaseId"); params.delete("supplierId"); });
    setEditing(null);
    setLines([newLine(0)]);
    setSelectedPartyId("");
    setSelectedSupplierId("");
    setSelectedSupplierPartyId("");
    setSelectedOrderId("");
    setSelectedPurchaseId("");
  }

  /** The form opens with the invoice as it stands now, names included: a field left as it is keeps what it held. */
  async function startEdit(record: InvoiceRecord) {
    if (busy) return;
    setBusy(true); setErrorMessage("");
    try {
      const response = await fetch(`${recordEndpoint("invoice")}?${new URLSearchParams({ recordId: record.id, edit: "true", lang: locale, page: "1", pageSize: "5" })}`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as { edit?: InvoiceEdit; error?: string; message?: string } | null;
      if (!response.ok || !body?.edit) throw new Error(body?.error || "INVOICE_NOT_EDITABLE");
      const { edit } = body;
      closeRecord(); resetCreate();
      setSelectedPartyId(edit.references.customer?.id || "");
      setSelectedOrderId(edit.references.salesOrder?.id || "");
      setSelectedSupplierId(edit.references.supplier?.id || "");
      setSelectedSupplierPartyId(edit.references.supplier?.businessPartyId || "");
      setSelectedPurchaseId(edit.references.purchase?.id || "");
      setLines(edit.items.map(({ id, catalogItem, expenseAccount, kept, ...line }) => ({ ...line, key: id, catalogItemId: catalogItem?.id || "", expenseAccountId: expenseAccount?.id || "", saved: { catalogItem, expenseAccount, kept } })));
      setEditing(edit); setCreateOpen(true);
    } catch (error) { setErrorMessage(safeFinanceError(error, recordUnavailable, locale)); }
    finally { setBusy(false); }
  }

  function updateLine(key: string, patch: Partial<InvoiceLine>) {
    setLines((current) => current.map((item) => item.key === key ? { ...item, ...patch } : item));
  }

  async function createInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setMessage(""); setErrorMessage("");
    const common = {
      invoiceDate: String(form.get("invoiceDate") || ""),
      dueDate: String(form.get("dueDate") || "") || undefined,
      currencyCode: String(form.get("currencyCode") || "").toUpperCase(),
      projectId: String(form.get("projectId") || "") || undefined,
      items: lines.map((line) => ({
        ...line.saved?.kept,
        catalogItemId: line.catalogItemId || undefined,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountAmount: isReceivables ? line.discountAmount : "0",
        expenseAccountId: !isReceivables && line.expenseAccountId ? line.expenseAccountId : undefined,
        taxCodeId: line.taxCodeId || undefined,
        additionalTaxCodeIds: line.additionalTaxCodeIds.length ? line.additionalTaxCodeIds : undefined,
        taxCalculationMode: line.taxCalculationMode === "SEQUENTIAL" ? "SEQUENTIAL" : undefined,
        taxEvidenceReference: line.taxEvidenceReference.trim() || undefined,
        taxRecoveryRequested: !isReceivables && line.taxRecoveryRequested ? true : undefined,
      })),
    };
    const payload = isReceivables ? {
      ...common,
      businessPartyId: String(form.get("businessPartyId") || ""),
      salesOrderId: String(form.get("salesOrderId") || "") || undefined,
      fulfillmentId: String(form.get("fulfillmentId") || "") || undefined,
      contractId: String(form.get("contractId") || "") || undefined,
      paymentTerms: String(form.get("paymentTerms") || "") || undefined,
      notes: String(form.get("notes") || "") || undefined,
    } : {
      ...common,
      supplierId: String(form.get("supplierId") || ""),
      businessPartyId: selectedSupplierPartyId || undefined,
      purchaseId: String(form.get("purchaseId") || "") || undefined,
      purchaseReceiptId: String(form.get("purchaseReceiptId") || "") || undefined,
      expenseId: String(form.get("expenseId") || "") || undefined,
      assetId: String(form.get("assetId") || "") || undefined,
    };
    try {
      const path = `/api/enterprise/${organizationId}/${isReceivables ? "sales-invoices" : "supplier-invoices"}`;
      if (editing) await financeMutation(path, { ...payload, invoiceId: editing.id, revision: editing.revision }, "PATCH");
      else await financeMutation(path, payload);
      const editedId = editing?.id;
      setCreateOpen(false); resetCreate(); setRefreshKey((value) => value + 1); setMessage(t(editedId ? "invoiceUpdated" : "invoiceSavedDraft"));
      // A corrected invoice opens again: submitting it is the next step.
      if (editedId) void openLinkedInvoice(editedId);
    } catch (error) {
      setErrorMessage(safeFinanceError(error, t(editing ? "saveFailed" : "creationFailed"), locale));
    } finally { setBusy(false); }
  }

  async function transition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!actionTarget) return;
    const form = new FormData(event.currentTarget);
    const isCredit = actionTarget.kind === "credit";
    const action = actionTarget.action;
    const record = actionTarget.record;
    const baseName = isCredit ? (isReceivables ? "sales-credit-notes" : "supplier-credit-notes") : (isReceivables ? "sales-invoices" : "supplier-invoices");
    const path = isCredit && action === "POST" ? `/api/enterprise/${organizationId}/${baseName}/${record.id}/post` : `/api/enterprise/${organizationId}/${baseName}/${record.id}/transition`;
    const payload: Record<string, unknown> = { ...(isCredit && action === "POST" ? {} : { action }), revision: record.revision, reason: String(form.get("reason") || "") || undefined };
    if (action === "SUBMIT" && !isCredit && isReceivables) payload.approverUserId = String(form.get("approverUserId") || "");
    if (action === "SUBMIT" && !isCredit && !isReceivables) {
      payload.reviewerUserId = String(form.get("reviewerUserId") || "");
      payload.approverUserId = String(form.get("approverUserId") || "");
    }
    if (action === "SUBMIT" && isCredit) payload.approverUserId = String(form.get("approverUserId") || "");
    if (!isCredit && !isReceivables && action === "REVIEW") payload.verifyInputTaxEvidence = form.get("verifyInputTaxEvidence") === "on";
    setBusy(true); setErrorMessage("");
    try {
      await financeMutation(path, payload);
      setActionTarget(null); closeRecord(); setRefreshKey((value) => value + 1); setMessage(t(action === "CANCEL" ? "invoiceCancelled" : "invoiceWorkflowUpdated"));
    } catch (error) {
      setErrorMessage(safeFinanceError(error, t("transitionFailed"), locale));
    } finally { setBusy(false); }
  }

  async function openClaimRefund(claimId:string) {
    const requestOrganizationId=organizationId;
    setBusy(true);setErrorMessage("");setRefundPaymentId(null);setRefundBankValid(false);
    try {
      const response=await fetch(`/api/enterprise/${organizationId}/payments?supplierReturnClaimId=${encodeURIComponent(claimId)}`,{cache:"no-store"});
      const body=await response.json();
      if(!response.ok||!body.claim)throw new Error("CLAIM_UNAVAILABLE");
      if(activeOrganizationIdRef.current!==requestOrganizationId)return;
      setRefundClaim(body.claim as RefundClaim);setRefundKey(crypto.randomUUID());setOpen(null);
    }catch{if(activeOrganizationIdRef.current===requestOrganizationId)setErrorMessage(locale==="en"?"Unable to open the supplier claim. Check Finance access and accounting evidence.":"Impossible d’ouvrir la créance fournisseur. Vérifiez les droits Finance et les pièces comptables.");}
    finally{if(activeOrganizationIdRef.current===requestOrganizationId)setBusy(false);}
  }

  async function createClaimRefund(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!refundClaim?.canCreate||!refundBankValid||!refundKey)return;
    const form=new FormData(event.currentTarget);
    const requestOrganizationId=organizationId;
    setBusy(true);setErrorMessage("");
    try{
      const result=await financeMutation(`/api/enterprise/${organizationId}/payments`,{
        paymentType:"SUPPLIER_RETURN_REFUND",direction:"INBOUND",methodType:"BANK_TRANSFER",
        supplierReturnClaimId:refundClaim.id,businessPartyId:refundClaim.businessPartyId,
        financialAccountId:String(form.get("financialAccountId")||""),currencyCode:refundClaim.currencyCode,
        amount:String(form.get("amount")||""),paymentDate:String(form.get("paymentDate")||""),
        reference:String(form.get("reference")||""),idempotencyKey:refundKey,
      });
      const payment=result.payment as {id?:string}|undefined;
      if(!payment?.id)throw new Error("PAYMENT_ID_MISSING");
      if(activeOrganizationIdRef.current!==requestOrganizationId)return;
      setRefundPaymentId(payment.id);setRefreshKey(value=>value+1);
      setMessage(locale==="en"?"Supplier refund draft created. Submit it for independent approval.":"Brouillon de remboursement créé. Soumettez-le pour validation indépendante.");
    }catch(error){if(activeOrganizationIdRef.current===requestOrganizationId)setErrorMessage(safeFinanceError(error, locale === "en" ? "Unable to prepare refund" : "Impossible de préparer le remboursement", locale));}
    finally{if(activeOrganizationIdRef.current===requestOrganizationId)setBusy(false);}
  }

  async function createCredit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!creditTarget?.items?.length) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setErrorMessage("");
    try {
      await financeMutation(`/api/enterprise/${organizationId}/${isReceivables ? "sales-credit-notes" : "supplier-credit-notes"}`, {
        invoiceId: creditTarget.id,
        reason: String(form.get("reason") || ""),
        creditDate: String(form.get("creditDate") || ""),
        items: creditTarget.items.map((item) => ({ sourceInvoiceItemId: item.id, description: item.description, quantity: String(item.quantity), unitPrice: String(item.unitPrice), discountAmount: String(item.discountAmount || 0) })),
      });
      setCreditTarget(null); closeRecord(); selectTab("credits"); setRefreshKey((value) => value + 1); setMessage(t("creditNoteCreated"));
    } catch (error) {
      setErrorMessage(safeFinanceError(error, t("creditNoteCreationFailed"), locale));
    } finally { setBusy(false); }
  }

  const selectView = (next: string) => { setView(next); setPage(1); };
  const selectTab = (next: InvoiceTab) => {
    setTab(next); setView(defaultView[next]); setPage(1);
    replaceAddress((params) => { LINK_PARAMS.forEach((name) => params.delete(name)); if (next === "invoices") params.delete("tab"); else params.set("tab", next); });
  };
  const listKind: RecordKind = tab === "credits" ? "credit" : tab === "balances" ? "balance" : "invoice";
  const tabs: Array<{ id: InvoiceTab; label: string }> = [
    { id: "invoices", label: t("invoicesTab") }, { id: "balances", label: t(isReceivables ? "toCollect" : "toPay") }, { id: "credits", label: t("creditNotes") },
  ];
  const statuses = tab === "balances" ? ["OPEN", ...AGE_VIEWS, "CLOSED"]
    : tab === "credits" ? ["DRAFT", "PENDING_APPROVAL", "APPROVED", "POSTED", "REJECTED"]
      : isReceivables ? ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "ISSUED", "PARTIALLY_PAID", "PAID", "OVERDUE", "CANCELLED", "VOIDED"]
        : ["DRAFT", "PENDING_REVIEW", "PENDING_APPROVAL", "APPROVED", "REJECTED", "POSTED", "PARTIALLY_PAID", "PAID", "CANCELLED"];
  const viewName = (value: string) => value === "APPROVED" && tab === "invoices" ? t(isReceivables ? "toIssue" : "toPost") : viewLabels[value] ? t(viewLabels[value]) : financeStatusLabel(value, locale);
  const statusName = (value: string) => tab === "balances" ? viewName(value) : financeStatusLabel(value, locale);
  // Only what this person can act on, or what is going wrong, stands in one tap.
  const quickViews = tab === "balances" ? ["LATE", "TO_DUE"]
    : tab === "credits" ? [...(canApprove ? ["TO_DECIDE"] : []), "DRAFT"]
      : [...(canApprove ? ["TO_DECIDE"] : []), "LATE", ...(canManage ? ["APPROVED"] : []), "DRAFT"];
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => financeDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const applied = [
    ...(view && !quickViews.includes(view) ? [{ key: "status", label: viewName(view), onRemove: () => selectView("") }] : []),
    ...(periodLabel ? [{ key: "period", label: periodLabel, onRemove: () => { setDateFrom(""); setDateTo(""); setPage(1); } }] : []),
  ];
  const filtered = Boolean(search.trim() || (view && view !== defaultView[tab]) || dateFrom || dateTo);
  const title = t(isReceivables ? "customerInvoices" : "supplierInvoices");
  const listTitle = `${title} · ${tabs.find((item) => item.id === tab)?.label || ""}`;
  const [emptyTitle, emptyHelp] = ({ invoices: ["noInvoiceYet", "noInvoiceYetHelp"], balances: ["noBalanceYet", "noBalanceYetHelp"], credits: ["noCreditYet", "noCreditYetHelp"] } as const)[tab];
  const remaining = t(isReceivables ? "remainingToCollect" : "remainingToPay");

  const money = (value: unknown, record: { currencyCode?: string }) => record.currencyCode ? financeMoney(value, String(record.currencyCode), locale) : (locale === "en" ? "Currency unavailable" : "Devise indisponible");
  const actionRequiresReason = Boolean(actionTarget && ["REJECT", "REQUEST_CORRECTION", "CANCEL", "VOID"].includes(actionTarget.action));
  const printCustomerInvoice = (id: string) => window.open(`/api/enterprise/${organizationId}/sales-invoices/${encodeURIComponent(id)}/print?lang=${locale}`, "_blank", "noopener,noreferrer");
  const invoiceIdOf = (record: InvoiceRecord, kind: RecordKind) => kind === "invoice" ? record.id : (isReceivables ? record.salesInvoiceId : record.supplierInvoiceId) || null;
  const decides = (record: InvoiceRecord) => Boolean(record.capabilities?.canReview || record.capabilities?.canApprove);

  /** The steps the server allows this person on this record, in the order of the business, then what can be done around it. */
  const actionsFor = (detail: InvoiceRecord, kind: RecordKind): BusinessContextAction[] => {
    const invoiceId = invoiceIdOf(detail, kind);
    const steps = kind === "balance" ? [] : (kind === "credit" ? creditTransitionActions(detail.status, locale) : invoiceTransitionActions(detail.status, locale, isReceivables))
      .filter((action) => !(isReceivables && kind === "credit" && detail.retailOrigin && action.action === "POST") && capabilityAllowsAction(detail, action.action));
    return [
      { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => setOpen({ record: detail, kind }) },
      ...(kind !== "invoice" && invoiceId ? [{ id: "invoice", label: t("openLinkedInvoice"), icon: FileText, onSelect: () => void openLinkedInvoice(invoiceId) }] : []),
      ...(isReceivables && kind !== "credit" && invoiceId ? [{ id: "print", label: t("printInvoicePreview"), icon: Printer, onSelect: () => printCustomerInvoice(invoiceId) }] : []),
      ...(!isReceivables && kind === "invoice" && detail.purchaseId ? [{ id: "purchase", label: t("openPurchase"), icon: ShoppingCart, onSelect: () => { window.location.href = `/enterprise-modules/SUPPLIERS_PURCHASES?purchase=${encodeURIComponent(String(detail.purchaseId))}`; } }] : []),
      ...steps.filter((action) => action.action !== "CANCEL").map((action) => ({ id: action.action, label: action.label, icon: action.icon, destructive: "destructive" in action ? action.destructive : undefined, onSelect: () => setActionTarget({ record: detail, action: action.action, kind: kind === "credit" ? "credit" as const : "invoice" as const }) })),
      ...(kind === "invoice" && detail.capabilities?.canEdit ? [{ id: "edit", label: t("edit"), icon: Pencil, onSelect: () => void startEdit(detail) }] : []),
      ...(kind === "invoice" && detail.capabilities?.canCreateCredit ? [{ id: "credit", label: t("createCreditNote"), icon: FileMinus2, onSelect: () => setCreditTarget(detail) }] : []),
      ...steps.filter((action) => action.action === "CANCEL").map((action) => ({ id: action.action, label: action.label, icon: action.icon, destructive: true, separatorBefore: true, onSelect: () => { setErrorMessage(""); setActionTarget({ record: detail, action: action.action, kind: "invoice" as const }); } })),
    ];
  };
  /** A refused invoice is corrected before it is sent again. */
  const nextStepOf = (actions: BusinessContextAction[], kind: RecordKind, status?: string) => kind === "balance" ? "invoice" : status === "REJECTED" && actions.some((action) => action.id === "edit") ? "edit" : nextSteps.find((step) => actions.some((action) => action.id === step));

  /** How much, where it stands, and what waits for this person. */
  const standing = (record: InvoiceRecord, kind: RecordKind, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={money(kind === "balance" ? record.outstandingAmount : record.grandTotal, record)}>
    {decides(record) ? <StatusBadge tone="warning">{t("decisionRequired")}</StatusBadge>
      : kind === "balance" ? (record.status === "OPEN" ? null : <StatusBadge tone="success">{t("settledBalances")}</StatusBadge>)
        : record.status ? <StatusBadge tone={financeStatusTone(record.status)}>{financeStatusLabel(record.status, locale)}</StatusBadge> : null}
    {record.isLate ? <StatusBadge tone="danger">{t("overdue")}</StatusBadge> : null}
  </RegisterStanding>;
  const waitingFor = (record: InvoiceRecord) => record.pendingApproverName && !decides(record) ? `${t("waitingFor")} ${record.pendingApproverName}` : "";
  const rowDescription = (record: InvoiceRecord, kind: RecordKind) => {
    const total = kind === "balance" ? record.originalAmount : record.grandTotal;
    const partly = Number(record.outstandingAmount || 0) > 0 && Number(record.outstandingAmount) < Number(total || 0);
    return [
      kind === "credit" ? record.reason : record.dueDate && !(kind === "invoice" && ["PAID", "CANCELLED", "VOIDED"].includes(record.status || "")) ? `${t("dueOn")} ${financeDate(record.dueDate, locale)}` : "",
      partly && kind === "invoice" ? `${remaining} ${money(record.outstandingAmount, record)}` : partly ? `${t("total")} : ${money(total, record)}` : "",
      waitingFor(record),
    ].filter(Boolean).join(" · ");
  };

  const estimate = createOpen ? estimateQuote(lines.map((line) => ({ quantity: line.quantity, unitPrice: line.unitPrice, discountRate: "0", taxRate: "0" }))) : null;
  const discounts = isReceivables ? lines.reduce((sum, line) => sum + Math.round(Number(line.discountAmount || 0) * 100), 0) : 0;
  const beforeTax = estimate && Number.isFinite(discounts) ? Math.round(Number(estimate.subtotal) * 100) - discounts : null;
  const detail = open?.record || null;
  const detailKind: RecordKind = open?.kind || "invoice";
  const detailActions = detail ? actionsFor(detail, detailKind).filter((action) => action.id !== "open") : [];
  const feedbackInDialog = createOpen || open || actionTarget || creditTarget || refundClaim;
  const dialogError = errorMessage ? <ProfessionalError message={errorMessage} notify={false} /> : null;
  const moduleDescription = <p className="text-meta text-dtsc-muted">{locale === "en" ? definition.descriptionEn : definition.descriptionFr} {t("currenciesSeparated")}</p>;

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title}
      primaryAction={canCreate ? <Button className="min-w-11" onClick={() => { setErrorMessage(""); setCreateOpen(true); }}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{t("newInvoice")}</span></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={selectTab} items={tabs} label={t("financeModuleViews")} />
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} label={t(isReceivables ? "searchCustomerInvoices" : "searchSupplierInvoices")} placeholder={t(isReceivables ? "searchCustomerInvoices" : "searchSupplierInvoices")} />}
      controls={<ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={listTitle}
        subtitleFr="DTSC Platform · Comptabilité & conformité" subtitleEn="DTSC Platform · Accounting & compliance"
        endpoint={endpoint} columns={exportColumns}
        filters={{ search: search.trim(), status, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value).map(([key, value]) => [key, String(value)])) }}
        reportFilters={[
          ...(search.trim() ? [{ label: professionalErpT(locale, "common.reportSearch"), value: search.trim() }] : []),
          ...(view ? [{ label: t("status"), value: viewName(view) }] : []),
          ...(periodLabel ? [{ label: t("period"), value: periodLabel }] : []),
        ]}
        status={view} onStatusChange={selectView}
        statuses={[{ id: "", label: t(tab === "balances" ? "allBalances" : "allStatuses") }, ...(tab === "invoices" ? [{ id: "WORKFLOW", label: t("pendingApproval") }] : []), ...statuses.map((id) => ({ id, label: statusName(id) }))]}
        dateFrom={dateFrom} dateTo={dateTo} onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
        folded={{
          applied, resultCount: collection.pagination.total,
          onReset: () => { setView(defaultView[tab]); setDateFrom(""); setDateTo(""); setPage(1); },
          quick: quickViews.map((entry) => { const count = knownTotal(collection, collection.statusTotals[entry] ?? 0); return <FilterChip key={entry} active={view === entry} onSelect={() => selectView(view === entry ? defaultView[tab] : entry)}>{viewName(entry)}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
          menu: [{ key: "amounts", label: professionalErpT(locale, "sales.amounts"), icon: Coins, onSelect: () => setAmountsOpen(true) }],
        }} />}
    />
    {errorMessage && !feedbackInDialog ? dialogError : null}
    <ErpDesign2RegisterSection id="finance-invoices-register" hideHeading title={listTitle}>
      {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading />
        : !collection.items.length ? <EmptyState compact title={filtered ? professionalErpT(locale, "sales.noMatch") : t(emptyTitle)} description={filtered ? professionalErpT(locale, "common.noMatchHelp") : t(emptyHelp)} />
          : <BusinessList ariaLabel={listTitle}>{collection.items.map((record) => {
            const number = financeRecordTitle(record, locale);
            return <BusinessListItem key={record.id} title={record.partyName || number} status={standing(record, listKind)}
              meta={[record.partyName ? number : "", listKind === "balance" ? "" : financeDate(record.invoiceDate || record.creditDate, locale)].filter(Boolean).join(" · ") || undefined}
              description={<>
                {rowDescription(record, listKind) || null}
                {!isReceivables && record.supplierReturn?.status === "DISPATCHED" ? <span className="block text-dtsc-warning">{purchaseFormGuidance(locale, "returnFinanceReserved")} : {financeMoney(record.supplierReturnReservedAmount, String(record.currencyCode), locale)}</span> : null}
              </>}
              onOpen={() => { setErrorMessage(""); setOpen({ record, kind: listKind }); }} openLabel={`${t("openRecord")} ${number}`}
              actions={<ContextActions label={`${t("recordActions")} ${number}`} actions={actionsFor(record, listKind)} />} />;
          })}</BusinessList>}
    </ErpDesign2RegisterSection>
    <RegisterPager page={collection.pagination.page} pageCount={collection.pagination.pageCount} onPage={setPage} />
    <FinanceAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={locale} rows={collection.filteredTotals} />
    {moduleDescription}
    <ProfessionalHelp moduleCode={moduleCode} />

    <Dialog open={createOpen} onClose={() => { if (!busy) { setCreateOpen(false); resetCreate(); } }} title={t(editing ? (isReceivables ? "editCustomerInvoice" : "editSupplierInvoice") : isReceivables ? "newCustomerInvoice" : "newSupplierInvoice")} presentation="editor" className="h-[96dvh] max-w-5xl"
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={() => { setCreateOpen(false); resetCreate(); }}>{t("cancel")}</Button><Button type="submit" form="finance-invoice-form" disabled={busy}>{busy ? t("saving") : t(editing ? "saveChanges" : "saveDraft")}</Button></>}>
      <form key={editing?.id || "new"} id="finance-invoice-form" onSubmit={createInvoice} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 p-4 sm:p-5" data-dtsc-guided-form="finance-invoice">
        {dialogError}
        {editing ? <p className="rounded-control bg-dtsc-soft px-3 py-2 text-meta text-dtsc-ink">{t("invoiceEditHelp")}</p> : null}
        <ProfessionalFormSection title={t("partyAndSource")}>
          {isReceivables ? <>
            <Field label={t("customer")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_RECEIVABLES" kind="customer" initialOption={editing?.references.customer} name="businessPartyId" label={t("customer")} locale={rawLocale} required disabled={busy} onOptionChange={(option) => { setSelectedPartyId(option?.id || ""); setSelectedOrderId(""); }} /></Field>
            <Field label={t("sourceOrder")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_RECEIVABLES" kind="sales-order" initialOption={editing?.references.salesOrder} name="salesOrderId" label={t("sourceOrder")} locale={rawLocale} parentId={selectedPartyId} disabled={busy} onOptionChange={(option) => setSelectedOrderId(option?.id || "")} /></Field>
            <Field label={t("sourceFulfillment")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_RECEIVABLES" kind="fulfillment" initialOption={editing?.references.fulfillment} name="fulfillmentId" label={t("sourceFulfillment")} locale={rawLocale} parentId={selectedOrderId} disabled={busy} /></Field>
            <Field label={t("sourceContract")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_RECEIVABLES" kind="contract" initialOption={editing?.references.contract} name="contractId" label={t("sourceContract")} locale={rawLocale} parentId={selectedPartyId} disabled={busy} /></Field>
          </> : <>
            <Field label={t("supplier")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYABLES" kind="supplier" name="supplierId" initialId={editing ? undefined : linkedSupplierId} initialOption={editing?.references.supplier} label={t("supplier")} locale={rawLocale} required disabled={busy} onOptionChange={(option) => { setSelectedSupplierId(option?.id || ""); setSelectedSupplierPartyId(option?.businessPartyId || ""); setSelectedPurchaseId(""); }} /></Field>
            <Field label={t("sourcePurchaseOrder")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYABLES" kind="purchase" name="purchaseId" initialId={editing ? undefined : linkedPurchaseId} initialOption={editing?.references.purchase} label={t("sourcePurchaseOrder")} locale={rawLocale} parentId={selectedSupplierId} disabled={busy} onOptionChange={(option) => setSelectedPurchaseId(option?.id || "")} /></Field>
            <Field label={t("sourceReceipt")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYABLES" kind="purchase-receipt" initialOption={editing?.references.purchaseReceipt} name="purchaseReceiptId" label={t("sourceReceipt")} locale={rawLocale} parentId={selectedPurchaseId} disabled={busy || !selectedPurchaseId} /></Field>
            <Field label={locale === "en" ? "Approved expense" : "Dépense approuvée"}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYABLES" kind="expense" initialOption={editing?.references.expense} name="expenseId" label={locale === "en" ? "approved expense" : "dépense approuvée"} locale={rawLocale} parentId={selectedSupplierId} disabled={busy} /></Field>
            <Field label={locale === "en" ? "Related asset" : "Actif lié"}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYABLES" kind="asset" initialOption={editing?.references.asset} name="assetId" label={locale === "en" ? "related asset" : "actif lié"} locale={rawLocale} parentId={selectedSupplierId} disabled={busy} /></Field>
          </>}
          <Field label={t("project")}><FinanceReferenceSelect organizationId={organizationId} moduleCode={moduleCode} kind="project" initialOption={editing?.references.project} name="projectId" label={t("project")} locale={rawLocale} disabled={busy} /></Field>
        </ProfessionalFormSection>
        <ProfessionalFormSection title={t("datesAndTerms")}>
          <Field label={t("invoiceDate")}><Input name="invoiceDate" type="date" defaultValue={editing ? editing.invoiceDate.split("T")[0] : businessContext?.businessDate || ""} required disabled={busy} /></Field>
          <Field label={t("dueDate")}><Input name="dueDate" type="date" defaultValue={editing?.dueDate?.split("T")[0]} disabled={busy} /></Field>
          <Field label={t("currency")}><Input name="currencyCode" defaultValue={editing?.currencyCode || businessContext?.functionalCurrencyCode || ""} maxLength={3} required disabled={busy} /></Field>
          {isReceivables ? <Field label={t("paymentTerms")}><Input name="paymentTerms" defaultValue={editing?.paymentTerms} disabled={busy} /></Field> : null}
        </ProfessionalFormSection>
        <ProfessionalFormSection title={t("invoiceLines")}>
          {taxSelectorMessage ? <p role="status" className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-meta text-dtsc-warning md:col-span-2">{taxSelectorMessage}</p> : null}
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 md:col-span-2">{lines.map((line, index) => <div key={line.key} data-invoice-line className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 border-b border-dtsc-border pb-4 md:grid-cols-12">
            <div className="md:col-span-4"><Field label={`${t("productOrService")} ${index + 1}`}><FinanceReferenceSelect organizationId={organizationId} moduleCode={moduleCode} kind="catalog-item" initialOption={line.saved?.catalogItem} name={`catalog-${line.key}`} label={t("productOrService")} locale={rawLocale} disabled={busy} onOptionChange={(option) => updateLine(line.key, { catalogItemId: option?.id || "", ...(line.saved ? { taxCodeId: "", additionalTaxCodeIds: [] } : {}), ...(option ? { description: option.label, unitPrice: option.amount !== null && option.amount !== undefined ? String(option.amount) : line.unitPrice } : {}) })} /></Field></div>
            <div className="md:col-span-4"><Field label={`${t("description")} ${index + 1}`}><Input value={line.description} onChange={(event) => updateLine(line.key, { description: event.target.value })} required disabled={busy} /></Field></div>
            {!isReceivables ? <div className="md:col-span-4"><Field label={t("expense")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYABLES" kind="expense-account" initialOption={line.saved?.expenseAccount} name={`expenseAccount-${line.key}`} label={t("expense")} locale={rawLocale} disabled={busy} onOptionChange={(option) => updateLine(line.key, { expenseAccountId: option?.id || "" })} /></Field></div> : null}
            <div className="md:col-span-2"><Field label={t("quantityShort")}><Input type="number" min="0.000001" step="0.000001" value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} required disabled={busy} /></Field></div>
            <div className="md:col-span-2"><Field label={t("price")}><Input type="number" min="0" step={line.saved ? "any" : "0.01"} value={line.unitPrice} onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })} required disabled={busy} /></Field></div>
            {isReceivables ? <div className="md:col-span-2"><Field label={t("discount")}><Input type="number" min="0" step="0.01" value={line.discountAmount} onChange={(event) => updateLine(line.key, { discountAmount: event.target.value })} disabled={busy} /></Field></div> : null}
            <details className="group min-w-0 md:col-span-12">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-control text-body font-semibold text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden">{t("lineTaxOptions")}<ChevronDown aria-hidden="true" className="size-4 text-dtsc-muted transition-transform group-open:rotate-180" /></summary>
              <div className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-12">
            <div className="md:col-span-4"><Field label={locale === "en" ? "Primary tax" : "Taxe principale"}>
              <NativeSelect value={line.taxCodeId} onChange={(value) => updateLine(line.key, { taxCodeId: value, additionalTaxCodeIds: line.additionalTaxCodeIds.filter((id) => id !== value) })}
                items={[{ id: "", label: locale === "en" ? "Use item tax policy" : "Règle fiscale de l'article" }, ...availableTaxes.map((tax) => ({ id: tax.id, label: `${tax.code} — ${locale === "en" ? tax.nameEn : tax.nameFr}` }))]} />
            </Field></div>
            <div className="md:col-span-4"><Field label={locale === "en" ? "Additional tax" : "Taxe complémentaire"}>
              <NativeSelect value={line.additionalTaxCodeIds[0] || ""} onChange={(value) => updateLine(line.key, { additionalTaxCodeIds: value ? [value] : [] })}
                items={[{ id: "", label: locale === "en" ? "None" : "Aucune" }, ...availableTaxes.filter((tax) => tax.id !== line.taxCodeId).map((tax) => ({ id: tax.id, label: `${tax.code} — ${locale === "en" ? tax.nameEn : tax.nameFr}` }))]} />
            </Field></div>
            <div className="md:col-span-4"><Field label={locale === "en" ? "Tax basis" : "Assiette fiscale"}>
              <NativeSelect value={line.taxCalculationMode} onChange={(value) => updateLine(line.key, { taxCalculationMode: value === "SEQUENTIAL" ? "SEQUENTIAL" : "NET" })}
                items={[{ id: "NET", label: locale === "en" ? "Same net amount" : "Même montant HT" }, { id: "SEQUENTIAL", label: locale === "en" ? "Sequential (approved rule)" : "Cumul séquentiel (règle approuvée)" }]} />
            </Field></div>
            <div className="md:col-span-7"><Field label={locale === "en" ? "Tax evidence reference" : "Référence justificative fiscale"}>
              <Input value={line.taxEvidenceReference} maxLength={180} disabled={busy} placeholder={locale === "en" ? "Document / decision / legal reference" : "Document / décision / référence légale"} onChange={(event) => updateLine(line.key, { taxEvidenceReference: event.target.value })}/>
            </Field></div>
            {!isReceivables ? <label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink md:col-span-5"><input type="checkbox" className="size-5 shrink-0 accent-dtsc-accent" checked={line.taxRecoveryRequested} disabled={busy} onChange={(event) => updateLine(line.key, { taxRecoveryRequested: event.target.checked })}/><span>{locale === "en" ? "Request input VAT recovery (proof + review)" : "Demander la TVA récupérable (preuve et revue exigées)"}</span></label> : null}
            <p className="text-meta text-dtsc-muted md:col-span-12">{locale === "en" ? "Codes are company-specific. Withholding, unsupported cross-border regimes remain blocked." : "Codes propres à l'entreprise. Retenues et régimes transfrontaliers non qualifiés restent bloqués."}</p>
              </div>
            </details>
            {lines.length > 1 ? <div className="md:col-span-12"><Button type="button" variant="outline" disabled={busy} aria-label={`${t("remove")} · ${t("productOrService")} ${index + 1}`} onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}><Trash2 aria-hidden="true" />{t("remove")}</Button></div> : null}
          </div>)}<Button type="button" variant="outline" className="w-fit" disabled={busy} onClick={() => setLines((current) => [...current, newLine(current.length)])}><Plus aria-hidden="true" />{t("addLine")}</Button></div>
        </ProfessionalFormSection>
        <section aria-live="polite" aria-atomic="true" aria-label={t("estimateBeforeTax")} data-invoice-estimate className="min-w-0 border-t border-dtsc-border pt-4">
          {beforeTax !== null && beforeTax >= 0 ? <p className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 text-body font-semibold text-dtsc-ink"><span>{t("estimateBeforeTax")}</span><span className="tabular-nums [overflow-wrap:anywhere]">{new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { minimumFractionDigits: 2 }).format(beforeTax / 100)}</span></p> : <p className="text-meta text-dtsc-muted">{t("estimateIncomplete")}</p>}
          <p className="mt-1 text-meta text-dtsc-muted">{t("estimateBeforeTaxHelp")}</p>
        </section>
        {isReceivables ? <ProfessionalFormSection title={t("notes")}><Field label={t("internalNotes")}><textarea name="notes" defaultValue={editing?.notes} rows={4} disabled={busy} className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink disabled:opacity-60 md:text-sm" /></Field></ProfessionalFormSection> : null}
      </form>
    </Dialog>

    <Dialog open={Boolean(open)} onClose={closeRecord} title={detail ? financeRecordTitle(detail, locale) : ""} description={detail?.partyName || undefined} className="max-w-3xl"
      footer={detail && detailActions.length ? <RecordFooter label={t("recordActions")} actions={detailActions} next={nextStepOf(detailActions, detailKind, detail.status)} busy={busy} onClose={closeRecord} /> : undefined}>
      {detail ? <div role="group" aria-label={t("financeDetails")} tabIndex={0} data-finance-record className="grid min-w-0 gap-5 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
        {dialogError}
        {standing(detail, detailKind, true)}
        {detail.refusal ? <div data-finance-refusal className={`rounded-control px-3 py-2 text-body ${detail.status === "REJECTED" ? "bg-dtsc-danger-soft text-dtsc-danger" : "bg-dtsc-warning-soft text-dtsc-warning"}`}><p className="font-semibold">{t(detail.status === "REJECTED" ? "refusedBecause" : "returnedBecause")}</p><p className="mt-0.5 whitespace-pre-wrap break-words">{detail.refusal.reason}</p></div> : null}
        {waitingFor(detail) ? <p className="text-body text-dtsc-muted">{waitingFor(detail)}</p> : null}
        <RecordFacts facts={[
          ...(detail.partyName ? [{ label: t(isReceivables ? "customer" : "supplier"), value: detail.partyName }] : []),
          ...(detailKind === "balance" ? [] : [{ label: t("date"), value: financeDate(detail.invoiceDate || detail.creditDate || detail.createdAt, locale) }]),
          ...(detail.dueDate ? [{ label: t("dueDate"), value: financeDate(detail.dueDate, locale) }] : []),
          ...(detailKind === "credit" ? [{ label: t("originalInvoice"), value: detail.salesInvoice?.number || detail.supplierInvoice?.number || "—" }, { label: t("creditReason"), value: detail.reason || "—" }] : []),
          ...(detailKind === "balance" ? [{ label: t("total"), value: money(detail.originalAmount, detail) }] : []),
          ...(detailKind !== "credit" && detail.outstandingAmount !== undefined ? [{ label: t("outstanding"), value: money(detail.outstandingAmount, detail) }] : []),
          ...(Number(detail.amountPaid || 0) > 0 ? [{ label: t("amountPaidLabel"), value: money(detail.amountPaid, detail) }] : []),
          ...(Number(detail.amountCredited || 0) > 0 ? [{ label: t("amountCreditedLabel"), value: money(detail.amountCredited, detail) }] : []),
          ...(!isReceivables && Number(detail.compensatedAmount || 0) > 0 ? [{ label: locale === "en" ? "Non-cash settled" : "Réglé par compensation", value: money(detail.compensatedAmount, detail) }] : []),
          ...(!isReceivables && Number(detail.amountCompensated || 0) > 0 ? [{ label: locale === "en" ? "Invoice offset settlement" : "Compensation sur facture", value: money(detail.amountCompensated, detail) }] : []),
          ...(!isReceivables && Number(detail.compensationReservedAmount || 0) > 0 ? [{ label: locale === "en" ? "Reserved non-cash offsets" : "Compensations réservées", value: money(detail.compensationReservedAmount, detail) }] : []),
          ...(!isReceivables && detail.payableAllocatableAmount !== undefined && detail.payableAllocatableAmount !== detail.outstandingAmount ? [{ label: locale === "en" ? "Payable still available" : "Dette encore mobilisable", value: money(detail.payableAllocatableAmount, detail) }] : []),
        ]} />
        {detail.items?.length ? <section className="min-w-0" aria-label={t("invoiceLines")}>
          <h3 className="mb-2 text-heading text-dtsc-ink">{t("invoiceLines")}</h3>
          <BusinessList ariaLabel={t("invoiceLines")}>{detail.items.map((item) => <BusinessListItem key={item.id} title={item.description}
            status={item.netAmount !== undefined ? <span className="text-body font-semibold tabular-nums text-dtsc-ink">{money(item.netAmount, detail)}</span> : undefined}
            meta={`${localizeInventoryQuantity(String(item.quantity), locale === "en" ? "en-GB" : "fr-FR")} × ${money(item.unitPrice, detail)}${Number(item.discountAmount || 0) > 0 ? ` · ${t("discount")} ${money(item.discountAmount, detail)}` : ""}`} />)}</BusinessList>
          <dl className="mt-3 grid min-w-0 gap-1.5 text-meta text-dtsc-muted">
            {([["subtotalBeforeTax", detail.subtotal], ["discountTotal", Number(detail.discountTotal || 0) > 0 ? detail.discountTotal : undefined], ["taxTotal", detail.taxTotal]] as const).map(([label, value]) => value === undefined ? null : <div key={label} className="flex min-w-0 flex-wrap justify-between gap-x-4"><dt>{t(label)}</dt><dd className="tabular-nums [overflow-wrap:anywhere]">{money(value, detail)}</dd></div>)}
            <div className="flex min-w-0 flex-wrap justify-between gap-x-4 text-body font-semibold text-dtsc-ink"><dt>{t("total")}</dt><dd className="tabular-nums [overflow-wrap:anywhere]">{money(detail.grandTotal, detail)}</dd></div>
          </dl>
        </section> : null}
        {!isReceivables && detail.replacementCreditNoteId ? <div className="min-w-0"><a className="inline-flex min-h-11 items-center break-words text-body font-semibold text-dtsc-blue underline" href={`/enterprise-modules/FINANCE_PAYABLES?supplierCreditNoteId=${encodeURIComponent(detail.replacementCreditNoteId)}`}>{purchaseFormGuidance(locale,"returnCreditReplacementLink")}</a></div>:null}
        {!isReceivables && detail.supplierReturn ? <section className="grid min-w-0 gap-3 border-t border-dtsc-border pt-4" data-supplier-return-finance>
          <div className="flex min-w-0 flex-wrap justify-between gap-2"><h3 className="text-heading text-dtsc-ink break-words">{purchaseFormGuidance(locale,"returnFinanceTitle")} · {detail.supplierReturn.reference}</h3><StatusBadge tone={detail.supplierReturn.status==="RECONCILED"?"success":"warning"}>{purchaseFormGuidance(locale,detail.supplierReturn.status==="RECONCILED"?"returnReconciled":"returnDispatched")}</StatusBadge></div>
          <FinanceDetailGrid>
            <FinanceDetailValue label={purchaseFormGuidance(locale,"returnCreditStockValue")}>{financeMoney(detail.supplierReturn.totalCost,String(detail.currencyCode),locale)}</FinanceDetailValue>
            {Number(detail.supplierReturn.recoverableTaxAmount)>0?<FinanceDetailValue label={purchaseFormGuidance(locale,"returnCreditRecoverableTax")}>{financeMoney(detail.supplierReturn.recoverableTaxAmount,String(detail.currencyCode),locale)}</FinanceDetailValue>:null}
            {detail.supplierReturn.settlementClaimAmount?<><FinanceDetailValue label={purchaseFormGuidance(locale,"returnSettlementPayableReduction")}>{financeMoney(detail.supplierReturn.settlementPayableAmount,String(detail.currencyCode),locale)}</FinanceDetailValue><FinanceDetailValue label={purchaseFormGuidance(locale,detail.supplierReturn.status==="RECONCILED"?"returnSettlementRecognized":"returnSettlementClaim")}>{financeMoney(detail.supplierReturn.settlementClaimAmount,String(detail.currencyCode),locale)}</FinanceDetailValue></>:null}
            <FinanceDetailValue label={purchaseFormGuidance(locale,"returnFinanceReserved")}>{financeMoney(detail.supplierReturnReservedAmount,String(detail.currencyCode),locale)}</FinanceDetailValue>
            <FinanceDetailValue label={purchaseFormGuidance(locale,"returnFinanceAllocatable")}>{financeMoney(detail.supplierReturnAllocatableAmount,String(detail.currencyCode),locale)}</FinanceDetailValue>
          </FinanceDetailGrid>
          <p className="text-meta text-dtsc-muted">{purchaseFormGuidance(locale,detail.supplierReturn.settlementClaimAmount?(detail.supplierReturn.status==="RECONCILED"?"returnFinanceClaimMatched":"returnSettlementClaimReadyHelp"):detail.supplierReturn.status==="RECONCILED"?"returnFinanceMatched":"returnFinanceExplain")}</p>
          <div data-responsive-actions className="flex min-w-0 flex-wrap gap-2">
            <a className="inline-flex min-h-11 items-center break-words text-body text-dtsc-blue underline" href={`/enterprise-modules/SUPPLIERS_PURCHASES?purchase=${encodeURIComponent(detail.supplierReturn.purchaseId)}&returnMovement=${encodeURIComponent(detail.supplierReturn.sourceMovementId)}`}>{purchaseFormGuidance(locale,"returnFinanceSource")}</a>
            {detail.supplierReturn.status==="RECONCILED"&&Number(detail.supplierReturn.settlementClaimAmount)>0?<Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void openClaimRefund(detail.supplierReturn!.id)}>{locale==="en"?"View or record supplier refund":"Consulter ou enregistrer le remboursement fournisseur"}</Button>:null}
            {detail.supplierReturn.supplierCreditNoteId?<a className="inline-flex min-h-11 items-center break-words text-body text-dtsc-blue underline" href={`/enterprise-modules/FINANCE_PAYABLES?supplierCreditNoteId=${encodeURIComponent(detail.supplierReturn.supplierCreditNoteId)}`}>{purchaseFormGuidance(locale,"returnCreditReview")}</a>:null}
          </div>
        </section>:null}
        {!isReceivables && detailKind === "invoice" && detail.threeWayMatch ? <section className="min-w-0 space-y-3 border-t border-dtsc-border pt-4">
          <h3 className="text-heading text-dtsc-ink">{t("poReceiptInvoiceControl")}</h3>
          <dl className="grid gap-3 sm:grid-cols-3">
            <FinanceDetailValue label={t("status")}>{financeStatusLabel(detail.threeWayMatch.status, locale)}</FinanceDetailValue>
            <FinanceDetailValue label={t("matchingPriceDifference")}>{formatAnalyticsAmount({ amount: String(detail.threeWayMatch.priceVariance ?? "0"), currencyCode: String(detail.currencyCode) }, locale)}</FinanceDetailValue>
            <FinanceDetailValue label={t("matchingTaxDifference")}>{formatAnalyticsAmount({ amount: String(detail.threeWayMatch.taxVariance ?? "0"), currencyCode: String(detail.currencyCode) }, locale)}</FinanceDetailValue>
          </dl>
          {detail.threeWayMatch.lineMatchJson ? <div className="space-y-2">
            <p className="text-meta text-dtsc-muted">{t(detail.threeWayMatch.lineMatchJson.scope === "RECEIPT" ? "matchingSelectedReceipt" : "matchingWholePurchase")}</p>
            {(detail.threeWayMatch.lineMatchJson.unmatchedInvoiceLines || detail.threeWayMatch.lineMatchJson.unmatchedReceiptLines) ? <p role="status" className="text-body font-semibold text-dtsc-warning">{t("matchingUnmatchedLines")}</p> : null}
            <ul className="space-y-2">{detail.threeWayMatch.lineMatchJson.lines.map(line => <li key={line.purchaseItemId} className="min-w-0 rounded-lg border border-dtsc-border p-2 [overflow-wrap:anywhere]">
              <p className="text-sm font-semibold text-dtsc-ink">{line.description}</p>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <FinanceDetailValue label={t("matchingOrdered")}>{localizeInventoryQuantity(line.ordered, locale === "fr" ? "fr-FR" : "en-GB")} {line.unit}</FinanceDetailValue>
                <FinanceDetailValue label={t("matchingReceived")}>{localizeInventoryQuantity(line.received, locale === "fr" ? "fr-FR" : "en-GB")} {line.unit}</FinanceDetailValue>
                <FinanceDetailValue label={t("matchingInvoiced")}>{localizeInventoryQuantity(line.invoiced, locale === "fr" ? "fr-FR" : "en-GB")} {line.unit}</FinanceDetailValue>
              </dl>
              {line.priceVariance !== "0" || line.taxVariance !== "0" ? <dl className="mt-2 grid grid-cols-2 gap-2">
                <FinanceDetailValue label={t("matchingPriceDifference")}>{formatAnalyticsAmount({ amount: line.priceVariance, currencyCode: String(detail.currencyCode) }, locale)}</FinanceDetailValue>
                <FinanceDetailValue label={t("matchingTaxDifference")}>{formatAnalyticsAmount({ amount: line.taxVariance, currencyCode: String(detail.currencyCode) }, locale)}</FinanceDetailValue>
              </dl> : null}
              {!line.quantityMatches ? <p className="text-meta font-semibold text-dtsc-warning">{t("matchingQuantityDifference")}</p> : null}
            </li>)}</ul>
          </div> : <FinanceDetailGrid><FinanceDetailValue label={t("quantity")}>{String(detail.threeWayMatch.quantityVariance ?? 0)}</FinanceDetailValue></FinanceDetailGrid>}
        </section> : null}
        {isReceivables && detailKind === "credit" && detail.retailOrigin ? <section
          data-retail-credit-provenance className="min-w-0 space-y-2 border-t border-dtsc-border pt-4">
          <h3 className="text-heading text-dtsc-ink">{t("retailCreditOriginTitle")}{detail.retailOrigin.returnNumber ? ` · ${detail.retailOrigin.returnNumber}` : ""}</h3>
          <p className="text-meta text-dtsc-muted">{t("retailCreditOriginHelp")}</p>
          {detail.retailOrigin.returnRequestId ? <p className="text-sm text-dtsc-ink">
            {t("retailCreditReturnStatus")}: <strong>{t(retailReturnStatusKey(detail.retailOrigin.returnStatus))}</strong>
          </p> : <p role="alert" className="text-body font-semibold text-dtsc-warning">{t("retailCreditUnlinked")}</p>}
          <a className="inline-flex min-h-11 items-center rounded-control text-body font-semibold text-dtsc-blue underline focus-visible:ring-2 focus-visible:ring-dtsc-focus"
            href={`/enterprise-modules/RETAIL_POS?section=invoices&siteId=${encodeURIComponent(detail.retailOrigin.siteId)}&q=${encodeURIComponent(detail.retailOrigin.invoiceNumber)}&returnInvoiceId=${encodeURIComponent(detail.retailOrigin.invoiceId)}`}>
            {t("retailCreditOriginAction")}
          </a>
        </section> : null}
        <FinanceCollaboration organizationId={organizationId} moduleCode={moduleCode} record={detail} locale={locale} />
      </div> : null}
    </Dialog>

    <Dialog open={Boolean(refundClaim)} onClose={()=>{if(!busy){setRefundClaim(null);setRefundPaymentId(null);}}} title={locale==="en"?"Supplier return claim":"Créance sur fournisseur — retour"} presentation="editor" className="max-w-5xl">
      {refundClaim?<div className="grid min-w-0 gap-4 p-4 sm:p-5">
        {dialogError}
        <p className="break-words font-semibold">{refundClaim.reference} · {refundClaim.invoiceReference}</p>
        <FinanceDetailGrid>
          <FinanceDetailValue label={locale==="en"?"Recognized claim":"Créance reconnue"}>{financeMoney(refundClaim.original,refundClaim.currencyCode,locale)}</FinanceDetailValue>
          <FinanceDetailValue label={locale==="en"?"Refunded":"Remboursé"}>{financeMoney(refundClaim.refunded,refundClaim.currencyCode,locale)}</FinanceDetailValue>
          <FinanceDetailValue label={locale==="en"?"Offset against supplier debt":"Compensé avec une dette fournisseur"}>{financeMoney(refundClaim.compensated||"0",refundClaim.currencyCode,locale)}</FinanceDetailValue>
          <FinanceDetailValue label={locale==="en"?"Reserved for non-cash offset":"Réservé aux compensations"}>{financeMoney(refundClaim.compensationReserved||"0",refundClaim.currencyCode,locale)}</FinanceDetailValue>
          <FinanceDetailValue label={locale==="en"?"Pending settlements reserved":"Règlements en attente réservés"}>{financeMoney(refundClaim.reserved,refundClaim.currencyCode,locale)}</FinanceDetailValue>
          <FinanceDetailValue label={locale==="en"?"Remaining claim":"Créance restante"}>{financeMoney(refundClaim.remaining,refundClaim.currencyCode,locale)}</FinanceDetailValue>
          <FinanceDetailValue label={locale==="en"?"Available for new refund":"Disponible pour un nouveau remboursement"}>{financeMoney(refundClaim.available,refundClaim.currencyCode,locale)}</FinanceDetailValue>
        </FinanceDetailGrid>
        {refundPaymentId?<section className="grid gap-2 rounded-xl border border-dtsc-border p-3"><p>{locale==="en"?"Draft saved; the claim has not yet been reduced.":"Brouillon enregistré ; la créance n’a pas encore été réduite."}</p><a className="font-semibold text-dtsc-blue underline" href={`/enterprise-modules/FINANCE_PAYMENTS?paymentId=${encodeURIComponent(refundPaymentId)}`}>{locale==="en"?"Open payment for approval":"Ouvrir le paiement pour validation"}</a></section>:refundClaim.canCreate?<form onSubmit={createClaimRefund} className="grid min-w-0 gap-3">
          <p className="text-sm text-dtsc-muted">{locale==="en"?"Record only an actual bank receipt in the original claim currency. A different approver and confirmer are required.":"Enregistrez un remboursement bancaire réellement reçu dans la devise de la créance. Un validateur et un confirmateur distincts sont requis."}</p>
          <Field label={locale==="en"?"Receiving bank account":"Compte bancaire de réception"}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="financial-account" name="financialAccountId" label={locale==="en"?"Bank account":"Compte bancaire"} locale={rawLocale} required disabled={busy} onOptionChange={option=>setRefundBankValid(Boolean(option?.accountType==="BANK"&&option.currency===refundClaim.currencyCode))}/></Field>
          <Field label={locale==="en"?"Amount received":"Montant reçu"}><Input name="amount" type="number" min="0.000001" step="0.000001" max={refundClaim.available} required disabled={busy}/></Field>
          <Field label={locale==="en"?"Bank receipt date":"Date de réception bancaire"}><Input name="paymentDate" type="date" defaultValue={businessContext?.businessDate||""} min={refundClaim.creditDate.slice(0,10)} required disabled={busy}/></Field>
          <Field label={locale==="en"?"Bank transaction reference":"Référence de transaction bancaire"}><Input name="reference" required maxLength={160} disabled={busy}/></Field>
          <Button type="submit" disabled={busy||!refundBankValid}>{locale==="en"?"Prepare refund draft":"Préparer le brouillon de remboursement"}</Button>
        </form>:<p className="text-sm text-dtsc-muted">{locale==="en"?"No refundable amount is available or payment creation is not authorized.":"Aucun montant disponible ou création de paiement non autorisée."}</p>}
        <SupplierClaimCompensationPanel key={`${organizationId}:${refundClaim.id}`} organizationId={organizationId} claim={refundClaim} locale={locale}
          businessDate={businessContext?.businessDate} canWrite={canWrite} canSubmit={canSubmit} canApprove={canApprove} canManage={canManage}
          onMutated={()=>{setRefreshKey(value=>value+1);void openClaimRefund(refundClaim.id);}} />
      </div>:null}
    </Dialog>

    <Dialog open={Boolean(actionTarget)} onClose={() => { if (!busy) setActionTarget(null); }} title={actionTarget ? `${actionLabel(actionTarget.action, locale)} · ${String(actionTarget.record.number || actionTarget.record.reference || "")}` : ""} description={actionTarget?.record.partyName || undefined} className="max-w-xl"
      footer={actionTarget ? <><Button type="button" variant="outline" disabled={busy} onClick={() => setActionTarget(null)}>{t("cancel")}</Button><Button type="submit" form="finance-invoice-decision" variant={["REJECT", "CANCEL"].includes(actionTarget.action) ? "destructive" : "default"} disabled={busy || (actionTarget.action === "APPROVE" && !canApprove) || (["POST", "ISSUE"].includes(actionTarget.action) && !canManage)}>{busy ? t("processing") : actionLabel(actionTarget.action, locale)}</Button></> : undefined}>
      {actionTarget ? <form id="finance-invoice-decision" onSubmit={transition} className="grid min-w-0 gap-4">
        {dialogError}
        <p className="text-body font-semibold tabular-nums text-dtsc-ink">{money(actionTarget.record.grandTotal, actionTarget.record)}</p>
        <p className="text-meta text-dtsc-muted">{t(actionTarget.action !== "CANCEL" ? "sodAndPeriodChecked" : isReceivables ? "cancelInvoiceHelp" : "cancelSupplierInvoiceHelp")}</p>
        {actionTarget.action === "SUBMIT" && actionTarget.kind === "invoice" && isReceivables && canSubmit ? <EnterpriseApproverSelect organizationId={organizationId} moduleCode="FINANCE_RECEIVABLES" locale={rawLocale} label={t("approverField")} /> : null}
        {actionTarget.action === "SUBMIT" && actionTarget.kind === "invoice" && !isReceivables && canSubmit ? <><EnterpriseApproverSelect organizationId={organizationId} moduleCode="FINANCE_PAYABLES" locale={rawLocale} name="reviewerUserId" label={locale === "en" ? "Reviewer" : "Responsable de revue"} /><EnterpriseApproverSelect organizationId={organizationId} moduleCode="FINANCE_PAYABLES" locale={rawLocale} name="approverUserId" label={locale === "en" ? "Final approver" : "Approbateur final"} /></> : null}
        {actionTarget.action === "SUBMIT" && actionTarget.kind === "credit" ? <EnterpriseApproverSelect organizationId={organizationId} moduleCode={moduleCode} locale={rawLocale} label={t("approverField")} /> : null}
        {actionTarget.action === "REVIEW" && actionTarget.kind === "invoice" && !isReceivables ? <label className="flex min-h-11 items-start gap-3 rounded-control bg-dtsc-soft p-3 text-body text-dtsc-ink"><input type="checkbox" name="verifyInputTaxEvidence" className="mt-0.5 size-5 shrink-0 accent-dtsc-accent" /><span>{locale === "en" ? "I checked the supplier invoice and input tax evidence." : "Je confirme la vérification de la facture fournisseur et des justificatifs fiscaux."}</span></label> : null}
        {actionTarget.action !== "POST" && actionTarget.action !== "ISSUE" ? <Field label={t("decisionReasonComment")}><textarea name="reason" rows={4} minLength={actionRequiresReason ? 4 : undefined} required={actionRequiresReason} disabled={busy} className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink disabled:opacity-60 md:text-sm" /><p className="mt-2 text-meta text-dtsc-muted">{t(actionRequiresReason ? "rejectionReasonMinimumHint" : "decisionCommentOptionalHint")}</p></Field> : null}
      </form> : null}
    </Dialog>

    <Dialog open={Boolean(creditTarget)} onClose={() => { if (!busy) setCreditTarget(null); }} title={t("createCreditNote")} description={t("creditNoteKeepsOriginal")} className="max-w-2xl"
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={() => setCreditTarget(null)}>{t("cancel")}</Button><Button type="submit" form="finance-credit-form" disabled={busy}>{busy ? t("saving") : t("createCreditNote")}</Button></>}>
      {creditTarget ? <form id="finance-credit-form" onSubmit={createCredit} className="grid min-w-0 gap-4">{dialogError}<Field label={t("creditDate")}><Input name="creditDate" type="date" defaultValue={businessContext?.businessDate || ""} required disabled={busy} /></Field><Field label={t("detailedReason")}><textarea name="reason" minLength={8} rows={4} required disabled={busy} className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink disabled:opacity-60 md:text-sm" /></Field></form> : null}
    </Dialog>
  </ModuleWorkspace>;
}
