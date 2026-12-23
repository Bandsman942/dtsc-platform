"use client";

import { useCallback, useEffect, useMemo, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { Archive, BadgeCheck, Boxes, CircleHelp, ClipboardCheck, Eye, Plus, RefreshCw } from "lucide-react";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ListControls } from "@/components/ui/list-controls";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { translate } from "@/lib/i18n";
import { useSmartList } from "@/lib/hooks/use-smart-list";

import { useToastMessage } from "@/components/ui/use-toast-message";
type ProductStock = { id: string; name: string; genericName: string | null; category: string; stockUnit: string; available: number; reserved: number; damaged: number; value: number; minStock: number; maxStock: number | null; status: string; location: string | null; nearestExpiry: string | null; activeLots: number };
type BatchStock = { id: string; productId: string; batchNumber: string; effectiveStatus: string; availableQuantity: string; reservedQuantity: string; damagedQuantity: string; expiryDate: string; location: string | null; product: { name: string; internalCode: string }; stockMovements: Array<{ createdAt: string }> };
type Movement = { id: string; movementType: string; direction: string; quantity: string; quantityBefore: string | null; quantityAfter: string | null; reason: string; createdAt: string; product: { name: string }; batch: { batchNumber: string } | null; createdBy: { name: string } };
type Line = { id: string; systemQuantity: string; countedQuantity: string | null; variance: string | null; varianceType: string | null; status: string; product: { name: string }; batch: { batchNumber: string } | null };
type Session = { id: string; title: string; inventoryDate: string; inventoryType: string; status: string; responsible: { name: string }; lines: Line[] };
type Adjustment = { id: string; adjustmentType: string; direction: string; quantity: string; reason: string; status: string; product: { name: string }; batch: { batchNumber: string } | null; requestedBy: { name: string } };
type Location = { id: string; name: string; code: string; locationType: string; status: string; refrigerated: boolean; temperatureControlled: boolean };
type Member = { id: string; name: string; email: string };
type Dataset = { metrics: Record<string, number>; productStock: ProductStock[]; batches: BatchStock[]; movements: Movement[]; sessions: Session[]; adjustments: Adjustment[]; locations: Location[]; members: Member[]; departments: Array<{ id: string; labelFr: string }> };
type MovementPage = { movements: Movement[]; pagination: { page: number; pageSize: number; pageCount: number; total: number; totalUnfiltered: number } };
type Tab = "overview" | "products" | "batches" | "movements" | "sessions" | "variances" | "adjustments" | "locations" | "alerts" | "history";
type FormKind = "session" | "adjustment" | "location";

const tabs: Array<[Tab, string]> = [["overview", "Vue stock global"], ["products", "Stock par produit"], ["batches", "Stock par lot"], ["movements", "Mouvements de stock"], ["sessions", "Sessions d'inventaire"], ["variances", "Écarts d'inventaire"], ["adjustments", "Ajustements stock"], ["locations", "Emplacements"], ["alerts", "Alertes stock"], ["history", "Historique stock"]];
const labels: Record<string, string> = {
  AVAILABLE: "Disponible", LOW_STOCK: "Stock faible", OUT_OF_STOCK: "Rupture", OVERSTOCK: "Surstock", BLOCKED: "Bloqué", NOT_TRACKED: "Non suivi",
  ACTIVE: "Actif", NEAR_EXPIRY: "Proche péremption", EXPIRED: "Expiré", QUARANTINED: "En quarantaine", RECALLED: "Rappelé", DRAFT: "Brouillon",
  IN_PROGRESS: "En cours", SUBMITTED: "Soumis", VALIDATED: "Validé", APPROVED: "Validé", CANCELLED: "Annulé", VARIANCE_DETECTED: "Écart détecté",
  NONE: "Aucun écart", SURPLUS: "Surplus", MISSING: "Manquant", IN: "Entrée en stock", OUT: "Sortie de stock", NEUTRAL: "Sans variation de quantité",
  FULL: "Inventaire complet", PARTIAL: "Inventaire partiel", CYCLE: "Inventaire tournant", CONTROL: "Inventaire de contrôle", EXPIRY: "Inventaire des péremptions",
  PRE_CLOSING: "Inventaire avant clôture", OTHER: "Autre", ALL_PRODUCTS: "Tous les produits", CATEGORY: "Une catégorie de produits", LOCATION: "Un emplacement",
  SUPPLIER: "Un fournisseur", SELECTED_PRODUCTS: "Produits sélectionnés", SENSITIVE: "Produits sensibles", INVENTORY_CORRECTION: "Correction après inventaire",
  ENTRY_ERROR: "Correction d'une erreur de saisie", LOSS: "Perte", BREAKAGE: "Casse", DAMAGED: "Produit endommagé", EXPIRY_REMOVAL: "Retrait d'un produit expiré",
  RETURN_CUSTOMER: "Retour client", RETURN_SUPPLIER: "Retour fournisseur", EXCEPTIONAL_OUT: "Sortie exceptionnelle", TRANSFER_LOCATION: "Transfert d'emplacement",
  SHELF: "Rayon", RACK: "Étagère", CABINET: "Armoire", REFRIGERATOR: "Réfrigérateur", STORAGE: "Réserve", COUNTER: "Comptoir",
  QUARANTINE: "Mise en quarantaine", RECEIVING: "Zone de réception",
  INITIAL_BATCH_CREATION: "Création initiale du lot", RECEIPT: "Réception fournisseur", SALE: "Vente client", SALE_CANCELLATION: "Annulation d'une vente",
  ADJUSTMENT: "Ajustement de stock", ADJUSTMENT_POSITIVE: "Ajustement positif", ADJUSTMENT_NEGATIVE: "Ajustement négatif", DAMAGE: "Produit endommagé",
  RELEASE_QUARANTINE: "Sortie de quarantaine", RECALL: "Rappel de produit", MANUAL_CORRECTION: "Correction manuelle", APPLIED: "Appliqué",
  REJECTED: "Rejeté", PLANNED: "Planifié", IN_REVIEW: "En vérification", TO_COUNT: "À compter", COUNTED: "Compté",
  CANCELLATION: "Annulation d'une opération",
};
const FIELD_HELP: Record<string, string> = {
  title: "Nom clair permettant d'identifier cette opération d'inventaire.",
  inventoryDate: "Date prévue ou réelle du comptage physique.",
  inventoryType: "Méthode de comptage adaptée au périmètre à contrôler.",
  responsibleUserId: "Collaborateur chargé de coordonner et suivre l'opération.",
  departmentId: "Département concerné par l'inventaire, si applicable.",
  locationId: "Zone physique dans laquelle le comptage sera réalisé.",
  scopeType: "Définit les produits ou lots qui seront intégrés au comptage.",
  scopeValue: "Précision utile lorsque le périmètre cible une catégorie, un lieu ou une sélection.",
  productId: "Produit concerné par la correction de stock.",
  batchId: "Lot précis dont la quantité disponible sera corrigée.",
  adjustmentType: "Raison métier qui explique la correction volontaire du stock.",
  direction: "Indique si la correction ajoute ou retire une quantité du stock.",
  quantity: "Quantité positive à ajouter ou retirer.",
  reason: "Justification obligatoire conservée dans l'historique et l'audit.",
  name: "Nom facilement reconnaissable de la zone de stockage.",
  code: "Code court et unique utilisé pour identifier l'emplacement.",
  locationType: "Nature physique ou fonctionnelle de la zone de stockage.",
  temperatureControlled: "Indique si la température de cette zone fait l'objet d'un contrôle.",
  refrigerated: "Indique que cette zone maintient les produits au froid.",
  notes: "Informations complémentaires utiles aux collaborateurs autorisés.",
};

export function PharmacyStockWorkspace({ organizationId }: { organizationId: string }) {
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  useToastMessage(message);
  const [formKind, setFormKind] = useState<FormKind | null>(null);
  const [detail, setDetail] = useState<Session | ProductStock | BatchStock | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean>>({});
  const [query, setQuery] = useState("");
  const locale = useAppLocale();
  const t = useCallback((key: string) => translate(locale, `pharmacyStockHistory.${key}`), [locale]);
  const [movementPage, setMovementPage] = useState(1);
  const [movementQuery, setMovementQuery] = useState("");
  const [movementResult, setMovementResult] = useState<MovementPage | null>(null);
  const [movementLoading, setMovementLoading] = useState(false);
  const [movementError, setMovementError] = useState("");
  const [movementRefreshKey, setMovementRefreshKey] = useState(0);

  useEffect(() => {
    if (tab !== "movements" && tab !== "history") return;
    const controller = new AbortController();
    setMovementLoading(true);
    setMovementError("");
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        page: String(movementPage),
        pageSize: "20",
        q: movementQuery.trim(),
      });
      void fetch(`/api/enterprise/${organizationId}/pharmacy/stock/movements?${params}`, {
        cache: "no-store",
        signal: controller.signal,
      }).then(async (response) => {
        const body = (await response.json().catch(() => null)) as MovementPage | null;
        if (!response.ok || !body || !Array.isArray(body.movements) || !body.pagination) {
          throw new Error("Movement history unavailable");
        }
        if (!controller.signal.aborted) setMovementResult(body);
      }).catch(() => {
        if (!controller.signal.aborted) setMovementError(t("loadError"));
      }).finally(() => {
        if (!controller.signal.aborted) setMovementLoading(false);
      });
    }, movementQuery.trim() ? 300 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [organizationId, tab, movementPage, movementQuery, movementRefreshKey, t]);


  const load = useCallback(async () => {
    setLoading(true);
    const response = await fetch(`/api/enterprise/${organizationId}/pharmacy/stock`);
    const body = (await response.json().catch(() => null)) as Dataset | { message?: string } | null;
    if (response.ok) { setDataset(body as Dataset); setMovementRefreshKey((value) => value + 1); } else setMessage((body as { message?: string } | null)?.message || "Chargement du stock impossible.");
    setLoading(false);
  }, [organizationId]);
  useEffect(() => { void load(); }, [load]);

  const productList = useSmartList({ items: dataset?.productStock || [], pageSize: 12, getSearchText: useCallback((item: ProductStock) => `${item.name} ${item.genericName || ""} ${item.category} ${item.status} ${item.location || ""}`, []) });
  const visibleProducts = useMemo(() => query ? productList.paginatedItems.filter((item) => `${item.name} ${item.genericName || ""}`.toLocaleLowerCase("fr").includes(query.toLocaleLowerCase("fr"))) : productList.paginatedItems, [productList.paginatedItems, query]);
  const variances = useMemo(() => (dataset?.sessions || []).flatMap((session) => session.lines.map((line) => ({ ...line, sessionTitle: session.title }))).filter((line) => Number(line.variance || 0) !== 0), [dataset]);
  const alerts = useMemo(() => [...(dataset?.productStock || []).filter((item) => ["LOW_STOCK", "OUT_OF_STOCK", "OVERSTOCK"].includes(item.status)).map((item) => ({ id: `product-${item.id}`, title: item.name, type: item.status, detail: `${item.available} ${item.stockUnit}` })), ...(dataset?.batches || []).filter((item) => ["EXPIRED", "NEAR_EXPIRY", "QUARANTINED", "RECALLED"].includes(item.effectiveStatus)).map((item) => ({ id: `batch-${item.id}`, title: `${item.product.name} · lot ${item.batchNumber}`, type: item.effectiveStatus, detail: formatDate(item.expiryDate) }))], [dataset]);

  function openForm(kind: FormKind) {
    setFormKind(kind);
    setForm(kind === "session" ? { title: "", inventoryDate: new Date().toISOString().slice(0, 10), inventoryType: "FULL", departmentId: "", locationId: "", responsibleUserId: dataset?.members[0]?.id || "", scopeType: "ALL_PRODUCTS", scopeValue: "", notes: "" } : kind === "adjustment" ? { productId: dataset?.productStock[0]?.id || "", batchId: "", adjustmentType: "INVENTORY_CORRECTION", direction: "IN", quantity: "1", reason: "", notes: "" } : { name: "", code: "", locationType: "SHELF", parentLocationId: "", responsibleUserId: "", temperatureControlled: false, refrigerated: false, description: "" });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await fetch(`/api/enterprise/${organizationId}/pharmacy/stock`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: formKind, ...form, participants: [] }) });
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    setMessage(response.ok ? "Opération stock enregistrée." : body?.message || "Enregistrement impossible.");
    if (response.ok) { setFormKind(null); await load(); }
  }
  async function action(entity: string, actionName: string, id: string, extra: Record<string, unknown> = {}) {
    const response = await fetch(`/api/enterprise/${organizationId}/pharmacy/stock`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "action", entity, action: actionName, id, ...extra }) });
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    setMessage(response.ok ? "Action stock appliquée et historisée." : body?.message || "Action impossible.");
    if (response.ok) await load();
  }

  if (loading && !dataset) return <p className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4 text-sm font-bold text-dtsc-muted">Chargement du stock réel...</p>;
  return <section className="w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-dtsc-border bg-dtsc-page p-3 sm:p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black text-dtsc-ink">Stock & inventaire</h3><p className="text-sm text-dtsc-muted">Stock théorique issu des lots, inventaires physiques, écarts et ajustements traçables.</p></div><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={() => void load()}><RefreshCw />Actualiser</Button><Button type="button" onClick={() => openForm("session")} className="bg-[#002b5b] text-white"><Plus />Nouvel inventaire</Button></div></div>
    <div className="mt-4 flex gap-2 overflow-x-auto pb-2">{tabs.map(([code, title]) => <button key={code} type="button" onClick={() => setTab(code)} className={`shrink-0 rounded-full border px-3 py-2 text-xs font-black ${tab === code ? "border-emerald-400 bg-emerald-400/15 text-emerald-700 dark:text-emerald-300" : "border-dtsc-border text-dtsc-muted"}`}>{title}</button>)}</div>
    {tab === "overview" && <Overview metrics={dataset?.metrics || {}} movements={dataset?.movements || []} sessions={dataset?.sessions || []} />}
    {tab === "products" && <><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un produit..." className="mt-3 max-w-xl" /><CardGrid>{visibleProducts.map((item) => <StockCard key={item.id} title={item.name} status={item.status} details={[`${item.available} ${item.stockUnit} disponibles`, `${item.activeLots} lots actifs`, `Seuil minimal: ${item.minStock}`, `Valeur estimée: ${item.value.toFixed(2)}`]} actions={[{ key: "view", label: "Voir les lots liés", icon: Eye, onSelect: () => setDetail(item) }]} />)}</CardGrid></>}
    {tab === "batches" && <CardGrid>{(dataset?.batches || []).map((item) => <StockCard key={item.id} title={`${item.product.name} · lot ${item.batchNumber}`} status={item.effectiveStatus} details={[`${item.availableQuantity} disponibles`, `Péremption: ${formatDate(item.expiryDate)}`, `Emplacement: ${item.location || "Non défini"}`, `Dernier mouvement: ${item.stockMovements[0] ? formatDate(item.stockMovements[0].createdAt) : "Aucun"}`]} actions={[{ key: "view", label: "Voir le lot", icon: Eye, onSelect: () => setDetail(item) }]} />)}</CardGrid>}
    {(tab === "movements" || tab === "history") && <div className="mt-3 min-w-0">
      <ListControls
        query={movementQuery}
        onQueryChange={(value) => { setMovementQuery(value); setMovementPage(1); }}
        page={movementResult?.pagination.page || movementPage}
        pageCount={movementResult?.pagination.pageCount || 1}
        totalCount={movementResult?.pagination.totalUnfiltered || 0}
        filteredCount={movementResult?.pagination.total || 0}
        placeholder={t("searchPlaceholder")}
        onPageChange={setMovementPage}
      />
      {movementLoading ? <p role="status" className="p-3 text-sm text-dtsc-muted">{t("loading")}</p> :
        movementError ? <div role="alert" className="rounded-xl border border-red-500/30 p-3 text-sm text-red-700 dark:text-red-300">{movementError}<Button type="button" variant="outline" className="ml-2" onClick={() => setMovementRefreshKey((value) => value + 1)}>{t("retry")}</Button></div> :
        movementResult?.movements.length ? <CardGrid>{movementResult.movements.map((item) =>
          <StockCard key={item.id} title={`${item.product.name} · ${item.batch?.batchNumber || t("withoutBatch")}`} status={item.movementType} details={[`${label(item.direction)} ${item.quantity}`, `${item.quantityBefore ?? "?"} → ${item.quantityAfter ?? "?"}`, item.reason, `${item.createdBy.name} · ${formatDate(item.createdAt)}`]} />
        )}</CardGrid> : <p role="status" className="rounded-xl border border-dtsc-border bg-dtsc-surface p-4 text-sm text-dtsc-muted">{t("empty")}</p>}
    </div>}
    {tab === "sessions" && <><Toolbar action={() => openForm("session")} labelText="Nouvel inventaire" /><CardGrid>{(dataset?.sessions || []).map((item) => <StockCard key={item.id} title={item.title} status={item.status} details={[formatDate(item.inventoryDate), `${item.lines.length} lignes`, `${item.lines.filter((line) => Number(line.variance || 0) !== 0).length} écarts`, `Responsable: ${item.responsible.name}`]} actions={sessionActions(item, action, setDetail)} />)}</CardGrid></>}
    {tab === "variances" && <CardGrid>{variances.map((item) => <StockCard key={item.id} title={`${item.product.name} · ${item.batch?.batchNumber || "sans lot"}`} status={item.varianceType || "VARIANCE_DETECTED"} details={[`Session: ${item.sessionTitle}`, `Système: ${item.systemQuantity}`, `Compté: ${item.countedQuantity || "Non saisi"}`, `Écart: ${item.variance || "0"}`]} />)}</CardGrid>}
    {tab === "adjustments" && <><Toolbar action={() => openForm("adjustment")} labelText="Nouvel ajustement" /><CardGrid>{(dataset?.adjustments || []).map((item) => <StockCard key={item.id} title={`${item.product.name} · ${item.batch?.batchNumber || "sans lot"}`} status={item.status} details={[`${label(item.direction)} ${item.quantity}`, label(item.adjustmentType), item.reason, `Demandé par ${item.requestedBy.name}`]} actions={adjustmentActions(item, action)} />)}</CardGrid></>}
    {tab === "locations" && <><Toolbar action={() => openForm("location")} labelText="Nouvel emplacement" /><CardGrid>{(dataset?.locations || []).map((item) => <StockCard key={item.id} title={`${item.name} · ${item.code}`} status={item.status} details={[label(item.locationType), item.refrigerated ? "Réfrigéré" : "Non réfrigéré", item.temperatureControlled ? "Température contrôlée" : "Température non contrôlée"]} actions={[{ key: "archive", label: "Archiver", icon: Archive, destructive: true, onSelect: () => void action("location", "archive", item.id) }]} />)}</CardGrid></>}
    {tab === "alerts" && <CardGrid>{alerts.map((item) => <StockCard key={item.id} title={item.title} status={item.type} details={[item.detail, "Alerte calculée depuis les données réelles du stock."]} />)}</CardGrid>}

    <StockFormDialog kind={formKind} form={form} setForm={setForm} dataset={dataset} onClose={() => setFormKind(null)} onSave={save} />
    <Dialog open={Boolean(detail)} title="Détail stock" description="Informations réelles issues du stock de l'organisation." onClose={() => setDetail(null)} className="h-[94dvh] max-w-5xl">{detail && <StockDetail detail={detail} action={action} />}</Dialog>
  </section>;
}

function Overview({ metrics, movements, sessions }: { metrics: Record<string, number>; movements: Movement[]; sessions: Session[] }) { const cards = [["Produits suivis", metrics.trackedProducts], ["Lots actifs", metrics.activeLots], ["Valeur estimée", metrics.estimatedValue?.toFixed(2)], ["Ruptures", metrics.outOfStock], ["Stock faible", metrics.lowStock], ["Surstock", metrics.overstock], ["Lots expirés", metrics.expired], ["Péremptions proches", metrics.nearExpiry], ["Quarantaines", metrics.quarantine], ["Rappels", metrics.recalled], ["Écarts en attente", metrics.pendingVariances], ["Ajustements en attente", metrics.pendingAdjustments]]; return <div className="mt-3 space-y-4"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([title, value]) => <article key={String(title)} className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4"><p className="text-xs font-black uppercase text-emerald-700 dark:text-emerald-300">{title}</p><p className="mt-2 text-2xl font-black text-dtsc-ink">{value ?? 0}</p></article>)}</div><div className="grid gap-4 xl:grid-cols-2"><MiniList title="Derniers mouvements" rows={movements.slice(0, 5).map((item) => `${item.product.name} · ${label(item.movementType)} · ${item.quantity}`)} /><MiniList title="Dernières sessions" rows={sessions.slice(0, 5).map((item) => `${item.title} · ${label(item.status)} · ${item.lines.length} lignes`)} /></div></div>; }
function StockCard({ title, status, details, actions = [] }: { title: string; status: string; details: string[]; actions?: ActionMenuItem[] }) { return <article className="dtsc-glass-list-item rounded-2xl p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><Badge value={status} /><h4 className="mt-2 break-words font-black text-dtsc-ink">{title}</h4></div><ActionMenu items={actions} /></div><div className="mt-3 grid gap-1">{details.map((detailText) => <p key={detailText} className="text-xs text-dtsc-muted">{detailText}</p>)}</div></article>; }
function CardGrid({ children }: { children: ReactNode }) { return <div className="mt-3 grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">{children}</div>; }
function Toolbar({ action, labelText }: { action: () => void; labelText: string }) { return <div className="mt-3 flex justify-end"><Button type="button" onClick={action} className="bg-[#002b5b] text-white"><Plus />{labelText}</Button></div>; }
function MiniList({ title, rows }: { title: string; rows: string[] }) { return <section className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4"><h4 className="font-black text-dtsc-ink">{title}</h4>{rows.length ? rows.map((row) => <p key={row} className="mt-2 text-xs text-dtsc-muted">{row}</p>) : <p className="mt-2 text-xs text-dtsc-muted">Aucune donnée enregistrée.</p>}</section>; }
function Badge({ value }: { value: string }) { return <span className="inline-flex rounded-full bg-emerald-400/15 px-2 py-1 text-[0.68rem] font-black uppercase text-emerald-700 dark:text-emerald-300">{label(value)}</span>; }
function sessionActions(item: Session, action: (entity: string, actionName: string, id: string, extra?: Record<string, unknown>) => Promise<void>, detail: (item: Session) => void): ActionMenuItem[] { return [{ key: "view", label: "Voir les lignes", icon: Eye, onSelect: () => detail(item) }, { key: "generate", label: "Générer les lignes", icon: Boxes, onSelect: () => void action("session", "generate-lines", item.id) }, { key: "submit", label: "Soumettre", icon: ClipboardCheck, onSelect: () => void action("session", "submit", item.id) }, { key: "validate", label: "Valider", icon: BadgeCheck, onSelect: () => void action("session", "validate", item.id) }]; }
function adjustmentActions(item: Adjustment, action: (entity: string, actionName: string, id: string, extra?: Record<string, unknown>) => Promise<void>): ActionMenuItem[] { return item.status === "APPROVED" ? [{ key: "cancel", label: "Annuler par mouvement inverse", icon: Archive, destructive: true, onSelect: () => void action("adjustment", "cancel", item.id) }] : [{ key: "approve", label: "Valider et appliquer", icon: BadgeCheck, onSelect: () => void action("adjustment", "approve", item.id) }]; }
function StockDetail({ detail, action }: { detail: Session | ProductStock | BatchStock; action: (entity: string, actionName: string, id: string, extra?: Record<string, unknown>) => Promise<void> }) { if ("lines" in detail) return <div className="grid gap-3">{detail.lines.length ? detail.lines.map((line) => <InventoryLineCount key={line.id} line={line} action={action} />) : <p className="rounded-xl border border-dtsc-border bg-dtsc-page p-4 text-sm text-dtsc-muted">Générez les lignes pour commencer le comptage physique.</p>}</div>; if ("available" in detail) return <div className="grid gap-3 md:grid-cols-2"><DetailItem labelText="Produit" value={detail.name} /><DetailItem labelText="Quantité disponible" value={`${detail.available} ${detail.stockUnit}`} /><DetailItem labelText="Quantité réservée" value={String(detail.reserved)} /><DetailItem labelText="Quantité endommagée" value={String(detail.damaged)} /><DetailItem labelText="Statut stock" value={label(detail.status)} /><DetailItem labelText="Valeur estimée" value={detail.value.toFixed(2)} /></div>; return <div className="grid gap-3 md:grid-cols-2"><DetailItem labelText="Produit" value={detail.product.name} /><DetailItem labelText="Numéro de lot" value={detail.batchNumber} /><DetailItem labelText="Quantité disponible" value={detail.availableQuantity} /><DetailItem labelText="Quantité réservée" value={detail.reservedQuantity} /><DetailItem labelText="Quantité endommagée" value={detail.damagedQuantity} /><DetailItem labelText="Péremption" value={formatDate(detail.expiryDate)} /></div>; }
function InventoryLineCount({ line, action }: { line: Line; action: (entity: string, actionName: string, id: string, extra?: Record<string, unknown>) => Promise<void> }) { const [count, setCount] = useState(line.countedQuantity || ""); return <article className="min-w-0 rounded-xl border border-dtsc-border bg-dtsc-page p-3"><div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><div className="min-w-0"><p className="break-words font-black text-dtsc-ink">{line.product.name} · {line.batch?.batchNumber || "sans lot"}</p><p className="text-xs text-dtsc-muted">Quantité système: {line.systemQuantity} · Écart: {line.variance || "Non calculé"}</p></div><div className="grid min-w-0 gap-2 sm:grid-cols-[7rem_auto]"><Input type="number" min="0" step="any" value={count} onChange={(event) => setCount(event.target.value)} className="w-full min-w-0" /><Button type="button" className="w-full sm:w-auto" onClick={() => void action("line", "count", line.id, { countedQuantity: Number(count) })}>Enregistrer le comptage</Button></div></div></article>; }
function DetailItem({ labelText, value }: { labelText: string; value: string }) { return <div className="rounded-xl border border-dtsc-border bg-dtsc-page p-3"><p className="text-xs font-black uppercase text-dtsc-muted">{labelText}</p><p className="mt-1 font-bold text-dtsc-ink">{value}</p></div>; }
function StockFormDialog({ kind, form, setForm, dataset, onClose, onSave }: { kind: FormKind | null; form: Record<string, string | boolean>; setForm: Dispatch<SetStateAction<Record<string, string | boolean>>>; dataset: Dataset | null; onClose: () => void; onSave: (event: FormEvent<HTMLFormElement>) => Promise<void> }) { function change(key: string, value: string | boolean) { setForm((current) => ({ ...current, [key]: value })); } const batches = (dataset?.batches || []).filter((batch) => !form.productId || batch.productId === form.productId); return <Dialog open={Boolean(kind)} title={kind === "session" ? "Nouvelle session d'inventaire" : kind === "adjustment" ? "Nouvel ajustement stock" : "Nouvel emplacement"} description="Formulaire plein écran isolé dans l'organisation active." onClose={onClose} className="h-[94dvh] max-w-5xl"><form onSubmit={onSave} className="grid min-w-0 gap-4 overflow-x-hidden"><div className="grid min-w-0 gap-3 md:grid-cols-2">{kind === "session" && <><Field name="title" labelText="Nom de l'inventaire" form={form} change={change} required /><Field name="inventoryDate" labelText="Date de l'inventaire" form={form} change={change} type="date" required /><SelectField name="inventoryType" labelText="Type d'inventaire" form={form} change={change} options={["FULL", "PARTIAL", "CYCLE", "CONTROL", "EXPIRY", "PRE_CLOSING", "OTHER"]} /><Reference name="responsibleUserId" labelText="Responsable de l'inventaire" form={form} change={change} options={(dataset?.members || []).map((item) => [item.id, item.name])} /><Reference name="departmentId" labelText="Département concerné" form={form} change={change} options={(dataset?.departments || []).map((item) => [item.id, item.labelFr])} /><Reference name="locationId" labelText="Emplacement à contrôler" form={form} change={change} options={(dataset?.locations || []).map((item) => [item.id, item.name])} /><SelectField name="scopeType" labelText="Périmètre de comptage" form={form} change={change} options={["ALL_PRODUCTS", "CATEGORY", "LOCATION", "SUPPLIER", "SELECTED_PRODUCTS", "NEAR_EXPIRY", "SENSITIVE"]} /><Field name="scopeValue" labelText="Précision du périmètre" form={form} change={change} /></>}{kind === "adjustment" && <><Reference name="productId" labelText="Produit concerné" form={form} change={change} options={(dataset?.productStock || []).map((item) => [item.id, item.name])} /><Reference name="batchId" labelText="Lot concerné" form={form} change={change} options={batches.map((item) => [item.id, `${item.product.name} · ${item.batchNumber}`])} /><SelectField name="adjustmentType" labelText="Motif de l'ajustement" form={form} change={change} options={["INVENTORY_CORRECTION", "ENTRY_ERROR", "LOSS", "BREAKAGE", "DAMAGED", "EXPIRY_REMOVAL", "RETURN_CUSTOMER", "RETURN_SUPPLIER", "EXCEPTIONAL_OUT", "TRANSFER_LOCATION", "OTHER"]} /><SelectField name="direction" labelText="Effet sur le stock" form={form} change={change} options={["IN", "OUT"]} /><Field name="quantity" labelText="Quantité à corriger" form={form} change={change} type="number" required /><Field name="reason" labelText="Justification obligatoire" form={form} change={change} required /></>}{kind === "location" && <><Field name="name" labelText="Nom de l'emplacement" form={form} change={change} required /><Field name="code" labelText="Code unique de l'emplacement" form={form} change={change} required /><SelectField name="locationType" labelText="Type d'emplacement" form={form} change={change} options={["SHELF", "RACK", "CABINET", "REFRIGERATOR", "STORAGE", "COUNTER", "QUARANTINE", "EXPIRED", "RECEIVING", "OTHER"]} /><Reference name="responsibleUserId" labelText="Responsable de l'emplacement" form={form} change={change} options={(dataset?.members || []).map((item) => [item.id, item.name])} /><Check name="temperatureControlled" labelText="Température contrôlée" form={form} change={change} /><Check name="refrigerated" labelText="Emplacement réfrigéré" form={form} change={change} /></>}</div><Field name="notes" labelText="Notes complémentaires" form={form} change={change} /><div className="grid gap-3 sm:flex"><Button className="w-full bg-[#002b5b] text-white sm:w-auto">Enregistrer</Button><Button type="button" variant="outline" className="w-full sm:w-auto" onClick={onClose}>Annuler</Button></div></form></Dialog>; }
function LabelWithHelp({ name, labelText }: { name: string; labelText: string }) { const hint = FIELD_HELP[name]; return <span className="flex min-w-0 items-center gap-1 text-xs font-black uppercase text-dtsc-muted"><span className="min-w-0 break-words">{labelText}</span>{hint && <span tabIndex={0} title={hint} aria-label={`${labelText} : ${hint}`} className="shrink-0 cursor-help"><CircleHelp className="h-3.5 w-3.5" /></span>}</span>; }
function Field({ name, labelText, form, change, type = "text", required = false }: { name: string; labelText: string; form: Record<string, string | boolean>; change: (key: string, value: string | boolean) => void; type?: string; required?: boolean }) { return <label className="grid min-w-0 gap-1"><LabelWithHelp name={name} labelText={labelText} /><Input type={type} title={FIELD_HELP[name]} value={String(form[name] || "")} onChange={(event) => change(name, event.target.value)} required={required} className="w-full min-w-0 max-w-full" /></label>; }
function Reference({ name, labelText, form, change, options }: { name: string; labelText: string; form: Record<string, string | boolean>; change: (key: string, value: string | boolean) => void; options: string[][] }) { return <label className="grid min-w-0 gap-1"><LabelWithHelp name={name} labelText={labelText} /><select title={FIELD_HELP[name]} value={String(form[name] || "")} onChange={(event) => change(name, event.target.value)} className="h-11 w-full min-w-0 max-w-full truncate rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm text-dtsc-ink"><option value="">Sélectionner...</option>{options.map(([id, nameText]) => <option key={id} value={id}>{nameText}</option>)}</select></label>; }
function SelectField({ name, labelText, form, change, options }: { name: string; labelText: string; form: Record<string, string | boolean>; change: (key: string, value: string | boolean) => void; options: string[] }) { return <Reference name={name} labelText={labelText} form={form} change={change} options={options.map((option) => [option, name === "locationType" && option === "EXPIRED" ? "Zone des produits expirés" : label(option)])} />; }
function Check({ name, labelText, form, change }: { name: string; labelText: string; form: Record<string, string | boolean>; change: (key: string, value: string | boolean) => void }) { return <label title={FIELD_HELP[name]} className="flex min-w-0 items-center gap-2 text-sm font-bold text-dtsc-ink"><input type="checkbox" className="shrink-0" checked={form[name] === true} onChange={(event) => change(name, event.target.checked)} /><span className="min-w-0 break-words">{labelText}</span>{FIELD_HELP[name] && <CircleHelp className="h-3.5 w-3.5 shrink-0 text-dtsc-muted" />}</label>; }
function label(value: string) { return labels[value] || value.replaceAll("_", " ").toLocaleLowerCase("fr"); }
function formatDate(value: string) { return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(value)); }
