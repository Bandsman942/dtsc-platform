"use client";
import Link from "next/link";

import type * as React from "react";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { BadgeCheck, CircleHelp, Eye, Plus, Send, Trash2, Undo2 } from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ListControls } from "@/components/ui/list-controls";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { actionFeedback } from "@/lib/client-action-feedback";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { translate } from "@/lib/i18n";
import { PHARMACY_PRODUCT_LABELS } from "@/lib/pharmacy-products";
import { PharmacyFieldHelp, PharmacyMetric, PharmacyMetricGroup, PharmacyStatus, PharmacyTabs, formatPharmacyAmount, formatPharmacyQuantity, pharmacyLocalDate } from "@/components/enterprise/pharmacy-ui";
import type { ToastNotice } from "@/lib/client-toast";

type Opt = {
  id: string;
  name?: string;
  labelFr?: string;
  title?: string;
  productId?: string;
  batchNumber?: string;
  expiryDate?: string;
  availableQuantity?: string;
  stockUnit?: string;
  referenceSalePrice?: string | null;
  prescriptionRequired?: boolean;
  pharmacistValidationRequired?: boolean;
  controlledProduct?: boolean;
};
type SaleReference = { id: string; title: string; dosage?: string | null; pharmaceuticalForm?: string | null; stockUnit?: string; referenceSalePrice?: string | null };
type SaleReferenceResult = { items: SaleReference[]; selected: SaleReference | null; page: number; pageCount: number; total: number };
type Line = { id: string; productId: string; batchId: string; quantity: string; unit: string; unitPrice: string; totalLine: string; requiresPrescription: boolean; requiresPharmacistValidation: boolean };
type Sale = { id: string; saleNumber: string; saleType: string; customerName: string | null; prescriptionId: string | null; cashierId: string; saleDate: string; currency: string; totalAmount: string; paidAmount: string; remainingAmount: string; paymentMethod: string | null; paymentStatus: string; pharmacistValidationStatus: string; status: string; stockImpactApplied: boolean; lines: Line[]; refunds: unknown[]; anomalies: unknown[] };
type TaxChoice = { id: string; code: string; nameFr: string; nameEn: string };
type Data = { businessDate?: string; currencies?: Array<{ code: string; label: string }>; taxCodes?: TaxChoice[]; metrics: Record<string, number | null>; financialKpiReliable: { today: boolean; month: boolean }; currency: string; sales: Sale[]; pagination: { page: number; pageSize: number; total: number; totalUnfiltered: number; pageCount: number }; products: Opt[]; members: Opt[]; departments: Opt[]; movements: Array<{ id: string; movementType: string; quantity: string; createdAt: string }> };
type FLine = { taxCodeId: string; additionalTaxCodeIds: string[]; taxCalculationMode: "NET" | "SEQUENTIAL"; taxEvidenceReference: string; productId: string; batchId: string; quantity: string; unit: string; unitPrice: string; lineDiscount: string; notes: string };
type Form = { saleNumber: string; saleType: string; customerName: string; customerPhone: string; customerType: string; prescriptionId: string; prescriberName: string; cashierId: string; departmentId: string; saleDate: string; currency: string; globalDiscount: string; taxAmount: string; paidAmount: string; paymentMethod: string; paymentReference: string; notes: string; lines: FLine[] };
type Tab = "dashboard" | "today" | "history" | "lines" | "validation" | "refunds" | "exceptional" | "receipts" | "anomalies" | "movements";

const SALE_TABS: Array<[Tab, string]> = [
  ["dashboard", "Tableau de bord"],
  ["today", "Ventes du jour"],
  ["validation", "Validations pharmacien"],
  ["history", "Historique des ventes"],
  ["refunds", "Annulations & remboursements"],
  ["lines", "Lignes de vente"],
  ["exceptional", "Sorties exceptionnelles"],
  ["receipts", "Reçus / factures"],
  ["anomalies", "Anomalies de vente"],
  ["movements", "Historique des mouvements"],
];
const PRIMARY_SALE_TABS: Tab[] = ["dashboard", "today", "validation", "history"];

const LABELS: Record<string, string> = {
  COUNTER: "Vente comptoir",
  PRESCRIPTION: "Dispensation sur ordonnance",
  INSURANCE: "Assurance / prise en charge",
  CREDIT: "Vente à crédit",
  INTERNAL_EXIT: "Sortie interne",
  EXCEPTIONAL_EXIT: "Sortie exceptionnelle",
  OTHER: "Autre",
  DRAFT: "Brouillon",
  PHARMACIST_VALIDATION: "En validation pharmacien",
  VALIDATED: "Validée",
  PAID: "Payée",
  PARTIALLY_PAID: "Partiellement payée",
  UNPAID: "Non payée",
  CANCELLED: "Annulée",
  REFUNDED: "Remboursée",
  REJECTED: "Rejetée",
  PENDING: "En attente",
  SALE: "Vente",
  SALE_CANCELLATION: "Annulation de vente",
  CASH: "Espèces",
  MOBILE_MONEY: "Mobile Money",
  CARD: "Carte",
  TRANSFER: "Virement",
};
const HELP: Record<string, string> = {
  saleType: "Nature de la vente ou dispensation.",
  currency: "Devise saisie pour cette vente, convertie côté serveur vers la devise principale.",
  cashierId: "Collaborateur responsable de la vente.",
  prescriptionId: "Ordonnance liée, si disponible.",
  productId: "Produit actif à vendre.",
  batchId: "Lot vendable proposé selon l'ordre FEFO.",
  quantity: "Quantité à sortir du stock.",
  unitPrice: "Prix unitaire appliqué.",
  paidAmount: "Montant déjà encaissé.",
};

const emptyLine = (product?: Opt): FLine => ({
  productId: product?.id || "",
  batchId: "",
  quantity: "1",
  unit: product?.stockUnit || "unité",
  unitPrice: product?.referenceSalePrice || "0",
  lineDiscount: "0",
  taxCodeId: "",
  additionalTaxCodeIds: [],
  taxCalculationMode: "NET",
  taxEvidenceReference: "",
  notes: "",
});
const emptyForm = (data: Data | null): Form => ({
  saleNumber: "",
  saleType: "COUNTER",
  customerName: "",
  customerPhone: "",
  customerType: "COUNTER",
  prescriptionId: "",
  prescriberName: "",
  cashierId: data?.members[0]?.id || "",
  departmentId: "",
  saleDate: data?.businessDate || pharmacyLocalDate(),
  currency: data?.currency || "",
  globalDiscount: "0",
  taxAmount: "0",
  paidAmount: "0",
  paymentMethod: "CASH",
  paymentReference: "",
  notes: "",
  lines: [emptyLine()],
});

export function PharmacySalesWorkspace({ organizationId }: { organizationId: string }) {
  const locale = useAppLocale() || "fr";
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Sale | null>(null);
  const [form, setForm] = useState<Form>(() => emptyForm(null));
  const [notice, setNotice] = useState<ToastNotice | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingAction, setPendingAction] = useState(false);
  useToastMessage(notice);

  useEffect(() => {
    const timeout = setTimeout(() => { setPage(1); setDebouncedQuery(query); }, 250);
    return () => clearTimeout(timeout);
  }, [query]);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "12", q: debouncedQuery, view: tab });
      const response = await fetch(`/api/enterprise/${organizationId}/pharmacy/sales?${params.toString()}`, { cache: "no-store", signal });
      const body = await response.json().catch(() => null) as Data | null;
      if (signal?.aborted) return;
      if (response.ok && body) setData(body);
      else setNotice({ description: "Chargement des ventes impossible. Vérifiez votre connexion ou réessayez.", tone: "error" });
    } catch {
      if (!signal?.aborted) setNotice({ description: "Impossible de charger les ventes. Vérifiez votre connexion.", tone: "error" });
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [organizationId, page, debouncedQuery, tab]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const productMap = useMemo(() => new Map((data?.products || []).map((product) => [product.id, product])), [data]);

  async function save(event: FormEvent) {
    event.preventDefault();
    // One click, one sale: the form stays locked until the server has answered.
    if (saving) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/enterprise/${organizationId}/pharmacy/sales`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const body = await response.json().catch(() => null) as { message?: string } | null;
      setNotice(actionFeedback(response.ok, body, { success: "Vente enregistrée.", failure: "Enregistrement impossible." }));
      if (response.ok) {
        setOpen(false);
        await load();
      }
    } catch {
      setNotice({ description: "Enregistrement impossible. Vérifiez votre connexion puis réessayez.", tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function action(sale: Sale, actionName: string, extra: Record<string, unknown> = {}) {
    if (pendingAction) return;
    if (actionName === "confirm") {
      const confirmation = await confirmSensitiveAction({
        title: `Sortir du stock la vente ${sale.saleNumber} ?`,
        description: `${sale.lines.length} ligne(s) pour ${formatAmount(sale.totalAmount, sale.currency)} seront retirées des lots. Pour revenir en arrière, il faudra annuler la vente avec un motif.`,
        confirmLabel: "Valider et sortir du stock",
        tone: "warning",
      });
      if (!confirmation.confirmed) return;
    }
    setPendingAction(true);
    try {
      const response = await fetch(`/api/enterprise/${organizationId}/pharmacy/sales/${sale.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: actionName, ...extra }) });
      const body = await response.json().catch(() => null) as { message?: string } | null;
      setNotice(actionFeedback(response.ok, body, { success: "Action de vente enregistrée.", failure: "Action impossible." }));
      if (response.ok) {
        setDetail(null);
        await load();
      }
    } catch {
      setNotice({ description: "Action impossible. Vérifiez votre connexion puis réessayez.", tone: "error" });
    } finally {
      setPendingAction(false);
    }
  }

  function updateLine(index: number, key: keyof FLine, value: string | string[]) {
    setForm((current) => ({ ...current, lines: current.lines.map((line, lineIndex) => lineIndex === index ? { ...line, [key]: value } : line) }));
  }
  function removeLine(index: number) {
    setForm((current) => current.lines.length <= 1 ? current : ({ ...current, lines: current.lines.filter((_, lineIndex) => lineIndex !== index) }));
  }

  const sales = data?.sales || [];
  const pagination = data?.pagination;
  const changeTab = (next: Tab) => { setPage(1); setTab(next); };

  return <section className="w-full min-w-0 overflow-hidden rounded-2xl border border-dtsc-border bg-dtsc-page p-3 sm:p-4">
    <div className="flex flex-wrap justify-between gap-3">
      <div>
        <h3 className="text-lg font-black text-dtsc-ink">Sorties, ventes & dispensation</h3>
        <p className="text-sm text-dtsc-muted">Panier, contrôle pharmacien, paiement léger et sortie stock FEFO.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/enterprise-insurance/verify" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 text-sm font-bold text-dtsc-ink hover:bg-cyan-500/15">
          {locale === "en" ? "Verify MSO card" : "Vérifier carte MSO"}
        </Link>
        <Link href="/enterprise-insurance/invoices" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-dtsc-border px-3 text-sm font-bold text-dtsc-ink hover:bg-dtsc-page">
          {locale === "en" ? "HIRMS invoices" : "Factures HIRMS"}
        </Link>
        <Button disabled={!data?.currency} onClick={() => { setForm(emptyForm(data)); setOpen(true); }} className="w-full sm:w-auto"><Plus />Nouvelle vente</Button>
      </div>
    </div>
    {data && !data.currency && <p role="alert" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Configurez la devise principale de la pharmacie avant de créer une vente.</p>}
    <PharmacyTabs label="Vues des ventes" tabs={SALE_TABS} primary={PRIMARY_SALE_TABS} active={tab} onSelect={changeTab} />
    {loading && <p className="py-2 text-xs text-dtsc-muted" role="status">Actualisation des ventes…</p>}
    {tab === "dashboard" ? <>
        {data && (!data.financialKpiReliable?.today || !data.financialKpiReliable?.month) &&
          <p role="alert" className="my-3 min-w-0 break-words rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
            {translate(locale, "pharmacySaleKpis.currencyWarning")}
          </p>}
        <Metrics metrics={data?.metrics || {}} currency={data?.currency || ""} locale={locale} />
      </>
      : tab === "movements" ? <><p className="mb-2 text-xs text-dtsc-muted">100 derniers mouvements (historique récent).</p><Grid>{(data?.movements || []).map((movement) => <Card key={movement.id} title={label(movement.movementType)} text={`${formatPharmacyQuantity(movement.quantity, locale)} · ${formatDate(movement.createdAt)}`} />)}</Grid></>
      : <>
        <ListControls query={query} onQueryChange={setQuery} page={page} pageCount={pagination?.pageCount || 1} totalCount={pagination?.totalUnfiltered || 0} filteredCount={pagination?.total || 0} onPageChange={setPage} placeholder="Numéro, client ou statut..." />
        {tab === "lines" ?
        <Grid>{sales.flatMap((sale) => sale.lines.map((line) => <Card key={line.id} title={productMap.get(line.productId)?.name || "Produit"} text={`${formatPharmacyQuantity(line.quantity, locale)} ${line.unit} · ${formatPharmacyAmount(line.totalLine, sale.currency || data?.currency, locale)}`} />))}</Grid> :
          <Grid>{sales.map((sale) => <SaleCard key={sale.id} sale={sale} locale={locale} actions={actions(sale, setDetail, action)} />)}</Grid>}
        {!loading && !sales.length && <p className="py-6 text-center text-sm text-dtsc-muted">Aucune vente pour ces critères.</p>}
      </>}
    <SaleForm organizationId={organizationId} open={open} close={() => setOpen(false)} form={form} setForm={setForm} data={data} updateLine={updateLine} removeLine={removeLine} save={save} saving={saving} />
    <Dialog open={Boolean(detail)} title={detail?.saleNumber || "Détail vente"} description="Traçabilité de la vente et actions contrôlées." onClose={() => setDetail(null)} className="h-[94dvh] max-w-5xl">
      {detail && <Detail sale={detail} products={productMap} action={action} locale={locale} />}
    </Dialog>
  </section>;
}

function Metrics({ metrics, currency, locale }: { metrics: Record<string, number | null>; currency: string; locale: string }) {
  const amount = (value: number | null | undefined) => value === null
    ? translate(locale, "pharmacySaleKpis.unavailable")
    : `${new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { maximumFractionDigits: 2 }).format(value ?? 0)} ${currency}`;
  const count = (value: number | null | undefined) => value ?? 0;
  // What asks someone to act comes first, highlighted while it is not zero.
  const todo: Array<[string, number]> = [
    ["Validations en attente", count(metrics.pendingValidation)],
    ["Anomalies ouvertes", count(metrics.anomalies)],
    ["Partiellement payées", count(metrics.partial)],
  ];
  return <>
    <PharmacyMetricGroup title="À traiter">{todo.map(([title, value]) => <PharmacyMetric key={title} title={title} value={value} attention={value > 0} />)}</PharmacyMetricGroup>
    <PharmacyMetricGroup title="Activité">{([
      ["Ventes du jour", count(metrics.today)],
      [translate(locale, "pharmacySaleKpis.todayAmount"), amount(metrics.todayAmount)],
      ["Ventes du mois", count(metrics.month)],
      [translate(locale, "pharmacySaleKpis.monthAmount"), amount(metrics.monthAmount)],
      ["Ventes payées", count(metrics.paid)],
      ["Liées à ordonnance", count(metrics.prescriptions)],
      ["Stock impacté aujourd'hui", count(metrics.stockImpacted)],
      ["Annulées", count(metrics.cancelled)],
      ["Remboursements", count(metrics.refunds)],
    ] as Array<[string, string | number]>).map(([title, value]) => <PharmacyMetric key={title} title={title} value={value} />)}</PharmacyMetricGroup>
  </>;
}

function SaleCard({ sale, actions: menuActions, locale }: { sale: Sale; actions: ActionMenuItem[]; locale: string }) {
  return <article className="dtsc-glass-list-item min-w-0 rounded-2xl p-4">
    <div className="flex justify-between gap-2">
      <div className="min-w-0">
        <PharmacyStatus status={sale.status}>{label(sale.status)}</PharmacyStatus>
        <h4 className="mt-2 truncate font-bold">{sale.saleNumber}</h4>
        <p className="text-xs text-dtsc-muted">{sale.customerName || "Vente anonyme"} · {formatDate(sale.saleDate)}</p>
      </div>
      <ActionMenu items={menuActions} />
    </div>
    <p className="mt-2 text-base font-bold text-dtsc-ink">{formatPharmacyAmount(sale.totalAmount, sale.currency, locale)}</p>
    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-dtsc-muted">
      <PharmacyStatus status={sale.paymentStatus}>{label(sale.paymentStatus)}</PharmacyStatus>
      <span>{sale.lines.length} ligne(s) · {sale.stockImpactApplied ? "Stock impacté" : "Stock non impacté"}</span>
    </p>
  </article>;
}

function actions(sale: Sale, setDetail: (sale: Sale) => void, action: (sale: Sale, actionName: string, extra?: Record<string, unknown>) => Promise<void>): ActionMenuItem[] {
  const items: ActionMenuItem[] = [{ key: "view", label: "Voir détail", icon: Eye, onSelect: () => setDetail(sale) }];
  if (sale.pharmacistValidationStatus === "PENDING") items.push({ key: "validate", label: "Valider comme pharmacien", icon: BadgeCheck, onSelect: () => void action(sale, "pharmacist-validate") });
  if (!sale.stockImpactApplied && sale.pharmacistValidationStatus !== "PENDING") items.push({ key: "confirm", label: "Valider et sortir du stock", icon: Send, onSelect: () => void action(sale, "confirm") });
  return items;
}

function Detail({ sale, products, action, locale }: { sale: Sale; products: Map<string, Opt>; action: (sale: Sale, actionName: string, extra?: Record<string, unknown>) => Promise<void>; locale: string }) {
  const [reason, setReason] = useState("");
  const money = (value: string) => formatPharmacyAmount(value, sale.currency, locale);
  return <div className="grid gap-3">
    <dl className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <DetailFact term="Total" value={money(sale.totalAmount)} />
      <DetailFact term="Payé" value={money(sale.paidAmount)} />
      <DetailFact term="Reste à payer" value={money(sale.remainingAmount)} />
      <DetailFact term="Paiement" value={<PharmacyStatus status={sale.paymentStatus}>{label(sale.paymentStatus)}{sale.paymentMethod ? ` · ${label(sale.paymentMethod)}` : ""}</PharmacyStatus>} />
      <DetailFact term="Type" value={label(sale.saleType)} />
      <DetailFact term="Client" value={sale.customerName || "Vente anonyme"} />
      <DetailFact term="Ordonnance" value={sale.prescriptionId ? "Liée à une ordonnance" : "Sans ordonnance"} />
      <DetailFact term="Validation pharmacien" value={<PharmacyStatus status={sale.pharmacistValidationStatus}>{label(sale.pharmacistValidationStatus)}</PharmacyStatus>} />
    </dl>
    <h4 className="text-sm font-bold text-dtsc-ink">Lignes</h4>
    {sale.lines.map((line) => <Card key={line.id} title={products.get(line.productId)?.name || "Produit"} text={`${formatPharmacyQuantity(line.quantity, locale)} ${line.unit} · ${money(line.unitPrice)} l’unité · ${money(line.totalLine)}`} />)}
    {sale.stockImpactApplied && <div className="rounded-xl border border-dtsc-danger/25 p-3">
      <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motif obligatoire" />
      <Button className="mt-2" variant="outline" disabled={!reason} onClick={() => void action(sale, "cancel", { reason })}><Undo2 />Annuler et restaurer le stock</Button>
    </div>}
  </div>;
}

function DetailFact({ term, value }: { term: string; value: ReactNode }) {
  return <div className="min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface p-3"><dt className="text-xs font-bold text-dtsc-muted">{term}</dt><dd className="mt-1 break-words text-sm font-bold text-dtsc-ink">{value}</dd></div>;
}

function SaleForm({ organizationId, open, close, form, setForm, data, updateLine, removeLine, save, saving }: { organizationId: string; open: boolean; close: () => void; form: Form; setForm: React.Dispatch<React.SetStateAction<Form>>; data: Data | null; updateLine: (index: number, key: keyof FLine, value: string | string[]) => void; removeLine: (index: number) => void; save: (event: FormEvent) => Promise<void>; saving: boolean }) {
  const lineTotals = form.lines.map((line) => Math.max(0, toNumber(line.quantity) * toNumber(line.unitPrice) - toNumber(line.lineDiscount)));
  const cartTotal = lineTotals.reduce((sum, value) => sum + value, 0);
  return <Dialog open={open} title="Nouvelle vente / dispensation" description="Formulaire plein écran avec lots vendables FEFO." onClose={close} className="h-[96dvh] max-w-6xl">
    <form onSubmit={save} className="grid min-w-0 gap-4 overflow-x-hidden">
      <Section title="Informations vente">
        <GridFields>
          <Choice name="saleType" labelText="Type de vente" value={form.saleType} onChange={(value) => setForm((current) => ({ ...current, saleType: value }))} options={["COUNTER", "PRESCRIPTION", "INSURANCE", "CREDIT", "INTERNAL_EXIT", "EXCEPTIONAL_EXIT", "OTHER"].map((value) => [value, label(value)])} />
          <Choice name="currency" labelText="Devise de vente" value={form.currency} onChange={(value) => setForm((current) => ({ ...current, currency: value }))} options={saleCurrencyOptions(data)} />
          <Choice name="cashierId" labelText="Caissier" value={form.cashierId} onChange={(value) => setForm((current) => ({ ...current, cashierId: value }))} options={(data?.members || []).map((member) => [member.id, member.name || "Collaborateur"])} />
          <ReferenceChoice organizationId={organizationId} open={open} kind="prescriptions" labelText="Ordonnance liée" value={form.prescriptionId} onChange={(value) => setForm((current) => ({ ...current, prescriptionId: value }))} />
          <Field name="customerName" labelText="Client ou patient"><Input value={form.customerName} onChange={(event) => setForm((current) => ({ ...current, customerName: event.target.value }))} /></Field>
        </GridFields>
      </Section>
      <Section title="Panier et lots FEFO">
        {form.lines.map((line, index) => <div key={index} className="grid min-w-0 gap-3 rounded-xl border p-3 md:grid-cols-2 xl:grid-cols-3">
          <ReferenceChoice organizationId={organizationId} open={open} kind="products" labelText="Produit" value={line.productId} onChange={(value, product) => {
            setForm((current) => ({ ...current, lines: current.lines.map((item, lineIndex) => lineIndex === index ? {
              ...item, productId: value, batchId: "", unit: product?.stockUnit || "unité", unitPrice: product?.referenceSalePrice || "0",
            } : item) }));
          }} />
          <ReferenceChoice key={`batch-${index}-${line.productId}`} organizationId={organizationId} open={open} kind="batches" labelText="Lot vendable FEFO" productId={line.productId} value={line.batchId} onChange={(value) => updateLine(index, "batchId", value)} />
          <Field name="quantity" labelText="Quantité"><Input required type="number" min="0.001" step="any" value={line.quantity} onChange={(event) => updateLine(index, "quantity", event.target.value)} /></Field>
          <Field name="unitPrice" labelText={`Prix unitaire (${form.currency})`}><Input required type="number" min="0" step="0.01" value={line.unitPrice} onChange={(event) => updateLine(index, "unitPrice", event.target.value)} /></Field>
          <details className="group min-w-0 rounded-xl border border-dtsc-border p-3 md:col-span-2 xl:col-span-3" open={Boolean(line.taxCodeId || line.additionalTaxCodeIds.length || line.taxEvidenceReference || line.taxCalculationMode !== "NET")}>
            <summary className="cursor-pointer text-sm font-bold text-dtsc-ink">Options fiscales{line.taxCodeId ? " · taxe appliquée" : " · sans taxe explicite"}</summary>
            <div className="mt-3 grid min-w-0 gap-3 md:grid-cols-2">
            <Field name="taxCodeId" labelText="Taxe appliquée à la ligne"><select className="h-11 w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3" value={line.taxCodeId} onChange={(event) => updateLine(index, "taxCodeId", event.target.value)}><option value="">Sans taxe explicite</option>{(data?.taxCodes || []).map(tax => <option key={tax.id} value={tax.id}>{tax.code} · {tax.nameFr}</option>)}</select></Field>
            <Field name="additionalTaxCodeIds" labelText="Taxe complémentaire"><select className="h-11 w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3" value={line.additionalTaxCodeIds[0] || ""} onChange={(event) => updateLine(index, "additionalTaxCodeIds", event.target.value ? [event.target.value] : [])}><option value="">Aucune</option>{(data?.taxCodes || []).filter(tax=>tax.id!==line.taxCodeId).map(tax => <option key={tax.id} value={tax.id}>{tax.code} · {tax.nameFr}</option>)}</select></Field>
            <Field name="taxCalculationMode" labelText="Assiette fiscale"><select className="h-11 w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3" value={line.taxCalculationMode} onChange={(event) => updateLine(index, "taxCalculationMode", event.target.value)}><option value="NET">Même assiette nette</option><option value="SEQUENTIAL">Cumul séquentiel (règle approuvée)</option></select></Field>
            <Field name="taxEvidenceReference" labelText="Justificatif de taxe"><Input value={line.taxEvidenceReference} placeholder="Référence légale / document" onChange={(event) => updateLine(index, "taxEvidenceReference", event.target.value)} /></Field>
            </div>
          </details>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 md:col-span-2 xl:col-span-3">
            <p className="text-sm font-bold text-dtsc-ink">Ligne {index + 1} · {formatAmount(lineTotals[index], form.currency)}</p>
            {form.lines.length > 1 ? <Button type="button" variant="outline" size="sm" onClick={() => removeLine(index)} aria-label={`Retirer la ligne ${index + 1} du panier`}><Trash2 />Retirer la ligne</Button> : null}
          </div>
        </div>)}
        <Button type="button" variant="outline" onClick={() => setForm((current) => ({ ...current, lines: [...current.lines, emptyLine()] }))}><Plus />Ajouter un produit</Button>
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 rounded-xl border border-dtsc-border bg-dtsc-soft p-3" aria-live="polite">
          <span className="text-sm font-bold text-dtsc-ink">Total estimé du panier · {form.lines.length} ligne(s)</span>
          <span className="text-lg font-bold text-dtsc-ink">{formatAmount(cartTotal, form.currency)}</span>
          <span className="w-full text-xs text-dtsc-muted">Avant taxes. Le montant final est calculé à l’enregistrement.</span>
        </div>
      </Section>
      <Section title="Encaissement">
        <p className="text-sm text-dtsc-muted">La vente est créée non payée. Enregistrez ensuite chaque encaissement dans le module Caisse, factures & paiements afin de conserver la session, le mode et l&apos;audit.</p>
      </Section>
      <div className="grid gap-2 sm:flex">
        <Button disabled={saving} aria-busy={saving}>{saving ? "Enregistrement…" : "Enregistrer brouillon"}</Button>
        <Button type="button" variant="outline" onClick={close}>Retour</Button>
      </div>
    </form>
  </Dialog>;
}

function ReferenceChoice({ organizationId, open, kind, labelText, value, onChange, productId }: {
  organizationId: string;
  open: boolean;
  kind: "products" | "batches" | "prescriptions";
  labelText: string;
  value: string;
  productId?: string;
  onChange: (value: string, selected: SaleReference | null) => void;
}) {
  const locale = useAppLocale() || "fr";
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<SaleReferenceResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const timeout = setTimeout(() => { setPage(1); setDebouncedQuery(query); }, 250);
    return () => clearTimeout(timeout);
  }, [query]);

  useEffect(() => {
    if (!open || (kind === "batches" && !productId)) {
      setResult(null);
      setError(false);
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams({ kind, q: debouncedQuery, page: String(page), pageSize: "20", selectedId: value });
    if (kind === "batches" && productId) params.set("productId", productId);
    setLoading(true);
    setError(false);
    void fetch(`/api/enterprise/${organizationId}/pharmacy/sales/references?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("REFERENCE_SEARCH_UNAVAILABLE");
        return response.json() as Promise<SaleReferenceResult>;
      })
      .then((next) => { if (!controller.signal.aborted) setResult(next); })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [organizationId, kind, open, productId, debouncedQuery, page, value]);

  const selected = result?.selected;
  const options = new Map((result?.items || []).map((item) => [item.id, item]));
  if (selected) options.set(selected.id, selected);
  // Keep the selected ID visible during search, even before a response arrives.
  if (value && !options.has(value)) options.set(value, { id: value, title: translate(locale, loading ? "pharmacySaleReferences.loading" : "pharmacySaleReferences.unavailable") });
  const disabled = !open || (kind === "batches" && !productId);

  return <div className="grid min-w-0 gap-2">
    <Input value={query} disabled={disabled} onChange={(event) => setQuery(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        // A barcode scanner ends with Enter: pick the single match instead of submitting the sale.
        event.preventDefault();
        const only = result && result.total === 1 && result.items.length === 1 && debouncedQuery === query ? result.items[0] : null;
        if (only) { onChange(only.id, only); setQuery(""); }
      }}
      aria-label={`${labelText} — ${translate(locale, "pharmacySaleReferences.search")}`}
      placeholder={translate(locale, kind === "products" ? "pharmacySaleReferences.searchProduct" : "pharmacySaleReferences.search")} />
    <Choice name={kind} labelText={labelText} value={value} disabled={disabled}
      onChange={(next) => onChange(next, options.get(next) || null)}
      options={[...options.values()].map((item) => [item.id, referenceTitle(item)])} />
    {disabled && kind === "batches" ? <p className="text-xs text-dtsc-muted">{translate(locale, "pharmacySaleReferences.chooseProduct")}</p> : null}
    {loading ? <p role="status" className="text-xs text-dtsc-muted">{translate(locale, "pharmacySaleReferences.loading")}</p> : null}
    {error ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{translate(locale, "pharmacySaleReferences.error")}</p> : null}
    {!loading && !error && result?.total === 0 && !disabled ? <p className="text-xs text-dtsc-muted">{translate(locale, "pharmacySaleReferences.empty")}</p> : null}
    {result && result.pageCount > 1 ? <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
      <Button type="button" size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>{translate(locale, "pharmacySaleReferences.previous")}</Button>
      <span aria-live="polite">{page} / {result.pageCount}</span>
      <Button type="button" size="sm" variant="outline" disabled={page >= result.pageCount || loading} onClick={() => setPage((current) => current + 1)}>{translate(locale, "pharmacySaleReferences.next")}</Button>
    </div> : null}
  </div>;
}

// Name, strength and form tell apart products that share a name (500 mg tablet vs 1 g tablet).
// The pharmacy's active currencies, base first; its main currency alone while none is configured.
function saleCurrencyOptions(data: Data | null) {
  const configured = data?.currencies?.length ? data.currencies : data?.currency ? [{ code: data.currency, label: data.currency }] : [];
  return configured.map((currency) => [currency.code, currency.label === currency.code ? currency.code : `${currency.label} (${currency.code})`]);
}
function referenceTitle(item: SaleReference) {
  const form = item.pharmaceuticalForm ? PHARMACY_PRODUCT_LABELS[item.pharmaceuticalForm] || item.pharmaceuticalForm.replaceAll("_", " ").toLocaleLowerCase("fr") : "";
  return [item.title, item.dosage, form].filter(Boolean).join(" · ");
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="min-w-0 space-y-3 overflow-hidden rounded-2xl border p-3"><h4 className="font-black text-emerald-700 dark:text-emerald-300">{title}</h4>{children}</section>;
}
function GridFields({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">{children}</div>;
}
function Grid({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
}
function Card({ title, text }: { title: string; text: string }) {
  return <article className="rounded-2xl border bg-dtsc-surface p-4"><p className="font-black text-dtsc-ink">{title}</p><p className="mt-1 text-sm text-dtsc-muted">{text}</p></article>;
}
function Field({ name, labelText, children }: { name: string; labelText: string; children: ReactNode }) {
  return <PharmacyFieldHelp labelText={labelText} help={HELP[name]} icon={<CircleHelp className="h-4 w-4" aria-hidden="true" />}>{children}</PharmacyFieldHelp>;
}
function Choice({ name, labelText, value, onChange, options, disabled = false }: { name: string; labelText: string; value: string; onChange: (value: string) => void; options: string[][]; disabled?: boolean }) {
  return <Field name={name} labelText={labelText}><select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="h-11 w-full min-w-0 truncate rounded-xl border bg-dtsc-surface px-3 disabled:opacity-60"><option value="">Sélectionner...</option>{options.map(([id, optionLabel]) => <option key={id} value={id}>{optionLabel}</option>)}</select></Field>;
}
function label(value: string) {
  return LABELS[value] || value.replaceAll("_", " ").toLocaleLowerCase("fr");
}
function toNumber(value: string | number | null | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
function formatAmount(value: string | number | null | undefined, currency: string) {
  return formatPharmacyAmount(value, currency);
}
function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(value));
}
