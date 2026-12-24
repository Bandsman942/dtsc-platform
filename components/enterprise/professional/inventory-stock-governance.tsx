"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { BellRing, History, PackagePlus, PackageX, Settings2, ShieldCheck, Split, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InventoryReturnCustodyDialog } from "@/components/enterprise/professional/inventory-return-custody-dialog";
import { InventoryHistoricalLotDialog, type HistoricalInventoryItem } from "@/components/enterprise/professional/inventory-historical-lot-dialog";
import { notifyToast } from "@/lib/client-toast";
import { customerFacingError } from "@/lib/customer-facing-language";
import { ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import { ProfessionalError, ProfessionalLoading, ProfessionalSearch } from "@/components/enterprise/professional/professional-erp-ui";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { MODULE_REFRESH_EVENT } from "@/components/workspace/module-refresh-button";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { FilterChip, ViewSwitch } from "@/components/workspace/view-switch";
import { stockMovementLabel, stockMovementSourceLabel } from "@/lib/enterprise/inventory/movement-labels";
import { localizeInventoryQuantity } from "@/lib/enterprise/inventory/quantity-display";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";

type Item = HistoricalInventoryItem & { sectorManaged?: boolean; minimumQuantity: string | number | null; reorderQuantity: string | number | null; lotTracking: boolean; expiryTracking: boolean };
type BatchOption = { id: string; expiryTracking: boolean; catalogItem: { code: string; name: string } };
type Warehouse = { id: string; code: string; name: string };
type Lot = { effectiveRecalled?:boolean; inheritedRecall?:boolean; quantityPrecisionMismatch?:boolean; stockUnit?:{code:string;name:string;symbol:string|null;decimalScale:number}; sectorManaged?: boolean; warehouse?: Warehouse|null; expired?: boolean; expiresSoon?:boolean; recallReference?:string|null; qualityReason?:string|null; qualityChangedAt?:string|null; qualityChangedByUserId?:string|null; id: string; revision: number; lotNumber: string; warehouseId: string; status: string; productionDate: string | null; expiryDate: string | null; notes: string | null; quantityOnHand: string; quantityReserved: string; inventoryItem: { catalogItem: { name: string; code: string } } };
type TraceMovement={id:string;movementType:string;direction:string;quantity:string;occurredAt:string;sourceEntityType:string|null;sourceEntityId:string|null;sourceLineId:string|null;warehouse:{name:string;code:string};stockLot:{lotNumber:string;status:string;recallReference:string|null}|null};
const dateInput = (value: string | null) => value ? value.slice(0, 10) : "";
const formatDate = (value: string | null, en: boolean) => value ? new Intl.DateTimeFormat(en ? "en-GB" : "fr-FR").format(new Date(value)) : "—";
// A batch expiry is a civil date, not an event instant.
const formatCivilDate = (value: string | null, en: boolean) => value ? new Intl.DateTimeFormat(en ? "en-GB" : "fr-FR",{timeZone:"UTC"}).format(new Date(value)) : "—";

/** Product master data declares stockability; this workspace owns stock
 * policy and local batch identities. No lot creation changes stock quantity. */
export function InventoryStockGovernance({ organizationId, organizationName, locale, warehouses, mainActionSlot }: { organizationId: string; organizationName:string; locale: "fr" | "en"; warehouses: Warehouse[]; /** The place of the main action in the header of the page. */ mainActionSlot: HTMLElement | null }) {
  const en = locale === "en";
  const t=(key:Parameters<typeof professionalErpT>[1],values?:Record<string,string|number>)=>professionalErpT(locale,key,values);
  const statusOptions=[{id:"",label:t("inventory.batchAllStatuses")},{id:"AVAILABLE",label:t("inventory.batchAvailable")},{id:"BLOCKED",label:t("inventory.batchBlocked")},{id:"QUARANTINED",label:t("inventory.batchQuarantined")},{id:"RECALLED",label:t("inventory.batchRecalled")}];
  const [pane, setPane] = useState<"LOTS" | "RULES">("LOTS");
  const [custodyOpen,setCustodyOpen]=useState(false);
  const [initialCustodyId,setInitialCustodyId]=useState("");
  const [disposalDrilldown,setDisposalDrilldown]=useState(false);
  const [focusedLotId, setFocusedLotId] = useState("");
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const custodyId = query.get("custodyId");
    if (custodyId && custodyId.length <= 191) {
      setInitialCustodyId(custodyId);
      setCustodyOpen(true);
    }
    const lotId = query.get("lotId");
    if (lotId && lotId.length <= 191) {
      setFocusedLotId(lotId);
    }
  }, []);
  const [items, setItems] = useState<Item[]>([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [canAdminister, setCanAdminister] = useState(false);
  const [canRegisterLot, setCanRegisterLot] = useState(false);
  const [itemPage, setItemPage] = useState(1);
  const [itemPages, setItemPages] = useState(1);
  const [itemSearch, setItemSearch] = useState("");
  const [lots, setLots] = useState<Lot[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [lotTotal, setLotTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [lotStatus,setLotStatus]=useState("");
  const [expiryFilter,setExpiryFilter]=useState("");
  const [expiryDates,setExpiryDates]=useState({from:"",to:""});
  const [lotMetrics,setLotMetrics]=useState<{expired:number;expiring:number;undated:number;isolated:number;recalled:number;pendingDisposal:number}|null>(null);
  const [lotsLoading,setLotsLoading]=useState(false);
  const [lotsError,setLotsError]=useState("");
  const [lotWarehouse,setLotWarehouse]=useState("");
  const [canRecall,setCanRecall]=useState(false);
  const [currentUserId,setCurrentUserId]=useState("");
  const [nextStatus,setNextStatus]=useState("");
  const [recall,setRecall]=useState(false);
  const [traceLot,setTraceLot]=useState<Lot|null>(null);
  const [traceItems,setTraceItems]=useState<TraceMovement[]>([]);
  const [tracePage,setTracePage]=useState(1);
  const [tracePages,setTracePages]=useState(1);
  const [traceTotal,setTraceTotal]=useState(0);
  const [traceLoading,setTraceLoading]=useState(false);
  const [traceError,setTraceError]=useState("");
  const [editPolicy, setEditPolicy] = useState<Item | null>(null);
  const [historicalItem, setHistoricalItem] = useState<Item | null>(null);
  const [lastApproval, setLastApproval] = useState<{ id: string; reference: string } | null>(null);
  const [editLot, setEditLot] = useState<Lot | null>(null);
  const [lotDialog, setLotDialog] = useState(false);
  const [batchWarehouse, setBatchWarehouse] = useState("");
  const [batchSearch, setBatchSearch] = useState("");
  const [batchPage, setBatchPage] = useState(1);
  const [batchPages, setBatchPages] = useState(1);
  const [batchOptions, setBatchOptions] = useState<BatchOption[]>([]);
  const [batchItem, setBatchItem] = useState("");
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchError, setBatchError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useEffect(() => {
    window.addEventListener(MODULE_REFRESH_EVENT, refresh);
    return () => window.removeEventListener(MODULE_REFRESH_EVENT, refresh);
  }, [refresh]);

  // Rules and lot monitoring have independent queries.
  useEffect(() => {
    const controller=new AbortController();
    setItemsLoading(true);
    void fetch(`/api/enterprise/${organizationId}/inventory?${new URLSearchParams({page:String(itemPage),pageSize:"50",search:itemSearch})}`,{signal:controller.signal,cache:"no-store"}).then(async response=>{
      const inventory=await response.json().catch(()=>null) as {items?:Item[];pagination?:{pageCount:number};message?:string;canAdminister?:boolean}|null;
      if(!response.ok||!inventory?.items)throw new Error(inventory?.message||(en?"Stock rules unavailable":"Règles de stock indisponibles"));
      if(!controller.signal.aborted){setItems(inventory.items);setCanAdminister(Boolean(inventory.canAdminister));setItemPages(inventory.pagination?.pageCount||1);setError("");}
    }).catch(caught=>{if(!controller.signal.aborted)setError(customerFacingError(caught,locale));}).finally(()=>{if(!controller.signal.aborted)setItemsLoading(false);});
    return()=>controller.abort();
  },[organizationId,itemPage,itemSearch,reload,en,locale]);
  useEffect(()=>{
    if(expiryDates.from&&expiryDates.to&&expiryDates.from>expiryDates.to)return;
    const controller=new AbortController();setLotsLoading(true);setLotsError("");
    const query=new URLSearchParams({page:String(page),search,status:lotStatus,warehouseId:lotWarehouse,expiry:expiryFilter,expiryFrom:expiryDates.from,expiryTo:expiryDates.to});
    if (focusedLotId) query.set("lotId", focusedLotId);
    const timer=setTimeout(()=>{
      void fetch(`/api/enterprise/${organizationId}/inventory/lots?${query}`,{signal:controller.signal,cache:"no-store"}).then(async response=>{
        const batches=await response.json().catch(()=>null) as {items?:Lot[];pagination?:{pageCount:number;total?:number};message?:string;canManage?:boolean;canRecall?:boolean;currentUserId?:string;metrics?:{expired:number;expiring:number;undated:number;isolated:number;recalled:number;pendingDisposal:number}}|null;
        if(!response.ok||!batches?.items)throw new Error(batches?.message||(en?"Batch list unavailable":"Liste des lots indisponible"));
        if(!controller.signal.aborted){setLots(batches.items);setPages(batches.pagination?.pageCount||1);setLotTotal(batches.pagination?.total??batches.items.length);setCanRegisterLot(Boolean(batches.canManage));setCanRecall(Boolean(batches.canRecall));setCurrentUserId(batches.currentUserId||"");setLotMetrics(batches.metrics||null);}
      }).catch(caught=>{if(!controller.signal.aborted){setLots([]);setLotTotal(0);setLotMetrics(null);setLotsError(customerFacingError(caught,locale));}}).finally(()=>{if(!controller.signal.aborted)setLotsLoading(false);});
    },200);
    return()=>{clearTimeout(timer);controller.abort();};
  },[organizationId,page,search,lotStatus,lotWarehouse,expiryFilter,expiryDates,focusedLotId,reload,en,locale]);

  useEffect(() => {
    if (!lotDialog || editLot || !batchWarehouse) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ view: "lot-options", warehouseId: batchWarehouse, search: batchSearch, page: String(batchPage) });
    const timer = setTimeout(() => {
      setBatchLoading(true); setBatchError(""); setBatchOptions([]);
      void fetch(`/api/enterprise/${organizationId}/inventory?${query}`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
        const body = await response.json() as { items?: BatchOption[]; pagination?: { pageCount: number }; message?: string };
        if (!response.ok) throw new Error(body.message || (en ? "Products unavailable for this warehouse." : "Articles indisponibles pour ce dépôt."));
        if (!controller.signal.aborted) { setBatchOptions(body.items || []); setBatchPages(body.pagination?.pageCount || 1); }
      }).catch((caught) => { if (!controller.signal.aborted) setBatchError(customerFacingError(caught, locale)); }).finally(() => { if (!controller.signal.aborted) setBatchLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [lotDialog, editLot, batchWarehouse, batchSearch, batchPage, organizationId, en, locale, reload]);

  useEffect(()=>{
    if(!traceLot)return;
    const controller=new AbortController();setTraceLoading(true);setTraceError("");setTraceItems([]);
    const query=new URLSearchParams({view:"trace",lotId:traceLot.id,page:String(tracePage)});
    void fetch(`/api/enterprise/${organizationId}/inventory/lots?${query}`,{signal:controller.signal,cache:"no-store"}).then(async res=>{
      const body=await res.json().catch(()=>null) as {items?:TraceMovement[];pagination?:{pageCount:number;total:number};message?:string}|null;
      if(!res.ok || !body?.items)throw new Error(body?.message||(en?"Trace unavailable":"Traçabilité indisponible"));
      if(!controller.signal.aborted){setTraceItems(body.items);setTracePages(body.pagination?.pageCount||1);setTraceTotal(body.pagination?.total||0);}
    }).catch(error=>{if(!controller.signal.aborted)setTraceError(customerFacingError(error,locale));}).finally(()=>{if(!controller.signal.aborted)setTraceLoading(false);});
    return()=>controller.abort();
  },[traceLot,tracePage,organizationId,en,locale]);
  function openEditLot(lot:Lot){setEditLot(lot);setNextStatus(lot.status);setRecall(false);setLotDialog(true);}
  function openIsolatedReturns(){setDisposalDrilldown(false);setCustodyOpen(true);}
  function openBatchDialog() {
    setRecall(false);setNextStatus("");
    setEditLot(null); setBatchWarehouse(""); setBatchSearch(""); setBatchPage(1); setBatchPages(1); setBatchOptions([]); setBatchItem(""); setBatchError(""); setBatchLoading(false); setLotDialog(true);
  }

  async function savePolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editPolicy) return;
    const form = new FormData(event.currentTarget); setBusy(true);
    try {
      const response = await fetch(`/api/enterprise/${organizationId}/inventory/item-policy`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inventoryItemId: editPolicy.id, revision: editPolicy.revision, minimumQuantity: form.get("minimumQuantity") === "" ? null : Number(form.get("minimumQuantity")), reorderQuantity: form.get("reorderQuantity") === "" ? null : Number(form.get("reorderQuantity")), lotTracking: form.get("lotTracking") === "on", expiryTracking: form.get("expiryTracking") === "on" }) });
      const body = await response.json().catch(() => null) as { message?: string } | null;
      if (!response.ok) throw new Error(body?.message || (en ? "Policy update refused." : "Modification de politique refusée."));
      setEditPolicy(null); refresh(); notifyToast(en ? "Stock rules updated" : "Règles de stock actualisées", "success");
    } catch (caught) { notifyToast({ title: en ? "Policy not saved" : "Règles non enregistrées", description: customerFacingError(caught, locale), tone: "error" }); }
    finally { setBusy(false); }
  }

  async function saveLot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true);
    try {
      const payload = { inventoryItemId: String(form.get("inventoryItemId") || ""), warehouseId: String(form.get("warehouseId") || ""), lotNumber: String(form.get("lotNumber") || "").trim(), productionDate: String(form.get("productionDate") || "") || null, expiryDate: String(form.get("expiryDate") || "") || null, notes: String(form.get("notes") || "") || null };
      const response = await fetch(`/api/enterprise/${organizationId}/inventory/lots`, { method: editLot ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editLot ? { id: editLot.id, revision: editLot.revision, status: nextStatus||editLot.status, productionDate: payload.productionDate, expiryDate: payload.expiryDate, notes: payload.notes, ...((recall||nextStatus!==editLot.status)?{qualityReason:String(form.get("qualityReason")||"").trim()}:{}), ...(recall?{recall:true}:{}) } : payload) });
      const body = await response.json().catch(() => null) as { message?: string;recallReference?:string;affectedLots?:number;notifications?:{recipients:number;queued:number;failed:number;discoveryFailed?:boolean} } | null;
      if (!response.ok) throw new Error(body?.message || (en ? "Batch save failed." : "Enregistrement du lot impossible."));
      setLotDialog(false); setEditLot(null); refresh(); if(body?.recallReference){
         const alerts=body.notifications;
         const notificationSummary=alerts
           ? (en ? ` · ${alerts.queued}/${alerts.recipients} manager alerts queued`
             : ` · ${alerts.queued}/${alerts.recipients} alertes responsables enregistrées`)
           : "";
         notifyToast({title:en?"Recall registered":"Rappel enregistré",description:`${body.recallReference} · ${body.affectedLots||0} ${en?"batch records quarantined":"fiches de lot mises en quarantaine"}${notificationSummary}`,tone:"success"});
         if(alerts?.discoveryFailed){
           notifyToast({title:en?"Recall notifications need retry":"Alertes de rappel à relancer",
             description:en?"The warehouse manager list could not be verified. The batches remain quarantined; retry notifications from a recalled batch."
               :"Les responsables des dépôts n'ont pas pu être vérifiés. Les lots restent en quarantaine ; relancez les alertes depuis un lot rappelé.",
             tone:"error"});
         }else if(alerts?.failed){
           notifyToast({title:en?"Recall notification issue":"Alerte de rappel incomplète",
             description:en
               ? `${alerts.failed} manager notifications could not be queued. The affected batches remain quarantined.`
               : `${alerts.failed} notifications n'ont pas pu être enregistrées. Les lots restent en quarantaine.`,
             tone:"error"});
         }
         return;
       } notifyToast({ title: en ? "Batch metadata recorded; quantity unchanged" : "Lot enregistré ; quantité inchangée", description: en ? "Record the physical receipt through an approved stock adjustment or goods receipt." : "Enregistrez la réception physique par une entrée de stock approuvée.", tone: "success" });
    } catch (caught) { notifyToast({ title: en ? "Batch not saved" : "Lot non enregistré", description: customerFacingError(caught, locale), tone: "error" }); }
    finally { setBusy(false); }
  }

  async function retryRecallAlerts(lot:Lot) {
    if(!canRecall||!lot.recallReference||busy)return;
    setBusy(true);
    try {
      const response=await fetch(`/api/enterprise/${organizationId}/inventory/lots`,{
        method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"RETRY_RECALL_ALERTS",id:lot.id,revision:lot.revision}),
      });
      const body=await response.json().catch(()=>null) as {
        message?:string;notifications?:{recipients:number;queued:number;failed:number};
      }|null;
      if(!response.ok||!body?.notifications)
        throw new Error(body?.message||(en?"Unable to retry recall alerts.":"Relance des alertes impossible."));
      const alert=body.notifications;
      notifyToast({title:en?"Recall alerts checked":"Alertes de rappel vérifiées",
        description:en?`${alert.queued}/${alert.recipients} notifications available. No stock changes were made.`
          :`${alert.queued}/${alert.recipients} notifications disponibles. Aucun changement de stock.`,
        tone:"success"});
      if(alert.failed)notifyToast({title:en?"Notifications still unavailable":"Notifications toujours indisponibles",
        description:en?`${alert.failed} alerts could not be queued. The lots remain quarantined.`
          :`${alert.failed} alertes n'ont pas pu être enregistrées. Les lots restent en quarantaine.`,
        tone:"error"});
    }catch(error){
      notifyToast({title:en?"Retry rejected":"Relance refusée",description:customerFacingError(error,locale),tone:"error"});
    }finally{setBusy(false);}
  }

  const lotState=(lot:Lot):{label:string;tone:StatusBadgeTone}=>{
    if(lot.effectiveRecalled||lot.recallReference)return{label:t("inventory.batchRecalled"),tone:"danger"};
    if(lot.expired)return{label:t("inventory.batchExpired"),tone:"danger"};
    if(lot.expiresSoon&&lot.status==="AVAILABLE")return{label:t("inventory.batchExpiring"),tone:"warning"};
    if(lot.status==="AVAILABLE")return{label:t("inventory.batchAvailable"),tone:"success"};
    return{label:t(lot.status==="QUARANTINED"?"inventory.batchQuarantined":"inventory.batchBlocked"),tone:"warning"};
  };
  const lotQuantity=(value:string,lot:Lot)=>`${localizeInventoryQuantity(value,en?"en-GB":"fr-FR")} ${lot.stockUnit?.symbol||lot.stockUnit?.code||""}`.trim();
  // An alert without any batch stays out of the way, unless it is the applied filter.
  const alerts=([["EXPIRED","inventory.batchExpired",lotMetrics?.expired],["EXPIRING","inventory.batchExpiringSoon",lotMetrics?.expiring],["UNDATED","inventory.batchUndated",lotMetrics?.undated],["ISOLATED","inventory.batchIsolated",lotMetrics?.isolated],["RECALLED","inventory.batchRecalled",lotMetrics?.recalled]] as const)
    .filter(([key,,value])=>Boolean(value)||expiryFilter===key);
  const invertedDates=Boolean(expiryDates.from&&expiryDates.to&&expiryDates.from>expiryDates.to);
  const resetLotFilters=()=>{setLotWarehouse("");setLotStatus("");setExpiryFilter("");setExpiryDates({from:"",to:""});setPage(1);};
  const lotWarehouseLabel=warehouses.find(warehouse=>warehouse.id===lotWarehouse)?.name||t("inventory.selectedWarehouse");
  const applied=[
    ...(lotWarehouse?[{key:"warehouse",label:lotWarehouseLabel,onRemove:()=>{setLotWarehouse("");setPage(1);}}]:[]),
    ...(lotStatus?[{key:"status",label:statusOptions.find(option=>option.id===lotStatus)?.label||lotStatus,onRemove:()=>{setLotStatus("");setPage(1);}}]:[]),
    ...(expiryDates.from||expiryDates.to?[{key:"expiry",label:`${t("inventory.batchExpiryActive")} · ${expiryDates.from?formatCivilDate(expiryDates.from,en):"…"} → ${expiryDates.to?formatCivilDate(expiryDates.to,en):"…"}`,onRemove:()=>{setExpiryDates({from:"",to:""});setPage(1);}}]:[]),
  ];
  const pager=(label:string,current:number,total:number,onChange:(page:number)=>void)=>total>1?<nav aria-label={label} className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 text-meta text-dtsc-muted"><span>{t("common.page",{current,total})}</span><span className="flex gap-2"><Button type="button" variant="outline" disabled={current<=1} onClick={()=>onChange(current-1)}>{t("common.previous")}</Button><Button type="button" variant="outline" disabled={current>=total} onClick={()=>onChange(current+1)}>{t("common.next")}</Button></span></nav>:null;
  const warehouseSelect=<select data-testid="inventory-lot-warehouse" value={lotWarehouse} onChange={event=>{setLotWarehouse(event.target.value);setPage(1);}} className="h-11 w-full min-w-0 max-w-full truncate rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base text-dtsc-ink md:text-sm"><option value="">{t("inventory.allWarehouses")}</option>{warehouses.map(warehouse=><option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}</select>;

  return <section data-testid="inventory-stock-governance" className="min-w-0 space-y-3">
    <h2 className="sr-only">{en ? "Stock rules, batches and expiry" : "Règles de stock, lots et péremptions"}</h2>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <ViewSwitch label={t("inventory.batchPanes")} items={[{label:t("inventory.batchPane"),active:pane==="LOTS",onSelect:()=>setPane("LOTS")},{label:t("inventory.rulesPane"),active:pane==="RULES",onSelect:()=>setPane("RULES")}]} />
      {pane==="LOTS"?<Button type="button" variant="outline" className="max-sm:hidden" onClick={openIsolatedReturns}><PackageX aria-hidden="true" />{en?"Isolated returns":"Retours isolés"}</Button>:null}
    </div>
    {mainActionSlot?createPortal(<Button type="button" className="min-w-11" disabled={!canRegisterLot} onClick={openBatchDialog}><PackagePlus aria-hidden="true" /><span className="max-[374px]:sr-only">{en ? "Register batch" : "Enregistrer un lot"}</span></Button>,mainActionSlot):null}
    {lastApproval ? <p role="status" className="rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-body text-dtsc-ink"><strong className="font-semibold">{lastApproval.reference}</strong> · <a className="font-semibold text-dtsc-blue underline" href={`/enterprise-modules/VALIDATIONS?approval=${encodeURIComponent(lastApproval.id)}`}>{en ? "Open approval" : "Ouvrir la validation"}</a></p> : null}
    {pane==="LOTS"?<>
      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(16rem,1fr)_minmax(0,auto)]">
        <ProfessionalSearch value={search} onChange={value=>{setSearch(value);setPage(1);}} label={en ? "Search batches" : "Rechercher des lots"} placeholder={en ? "Item or batch number…" : "Article ou numéro de lot…"} />
          <ErpDesign2RegisterTools locale={locale} title={t("inventory.batchRegister")} organizationName={organizationName}
            endpoint={`/api/enterprise/${organizationId}/inventory/lots`}
            filters={{search,warehouseId:lotWarehouse,status:lotStatus,expiry:expiryFilter,expiryFrom:expiryDates.from,expiryTo:expiryDates.to}}
            reportFilters={[
              ...(search.trim()?[{label:t("inventory.reportSearch"),value:search.trim()}]:[]),
              {label:t("inventory.reportWarehouse"),value:lotWarehouse?lotWarehouseLabel:t("inventory.allWarehouses")},
              ...(lotStatus?[{label:t("inventory.reportStatus"),value:statusOptions.find(option=>option.id===lotStatus)?.label||lotStatus}]:[]),
              ...alerts.filter(([key])=>key===expiryFilter).map(([,label])=>({label:en?"Alert":"Alerte",value:t(label)})),
              ...(expiryDates.from||expiryDates.to?[{label:t("inventory.batchExpiryDateFilter"),value:`${expiryDates.from||"…"} → ${expiryDates.to||"…"}`}]:[]),
            ]}
            status={lotStatus} statuses={statusOptions} onStatusChange={value=>{setLotStatus(value);setPage(1);}}
            folded={{applied,onReset:resetLotFilters,resultCount:lotTotal,
              menu:[{key:"isolated",label:en?"Isolated returns":"Retours isolés",icon:PackageX,onSelect:openIsolatedReturns}],
              quick:<>
                {focusedLotId?<FilterChip removeLabel={en?"Show all batches":"Voir tous les lots"} onSelect={()=>{setFocusedLotId("");setPage(1);}}>{en?"Selected batch":"Lot sélectionné"}</FilterChip>:null}
                {alerts.map(([key,label,value])=><FilterChip key={key} active={expiryFilter===key} onSelect={()=>{setExpiryFilter(current=>current===key?"":key);setLotStatus("");setPage(1);}}>{t(label)} · {value??0}</FilterChip>)}
                {lotMetrics?.pendingDisposal?<FilterChip onSelect={()=>{setDisposalDrilldown(true);setCustodyOpen(true);}}>{t("inventory.batchDisposal")} · {lotMetrics.pendingDisposal}</FilterChip>:null}
              </>,
              filters:<>
                <Field label={t("inventory.reportWarehouse")}>{warehouseSelect}</Field>
                <fieldset className="min-w-0"><legend className="mb-2 text-heading text-dtsc-ink">{t("inventory.batchExpiryDateFilter")}</legend>
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
                    <Field label={t("inventory.batchExpiryFrom")}><Input type="date" className="min-w-0 w-full" value={expiryDates.from} aria-invalid={invertedDates||undefined} onChange={event=>{setExpiryDates(value=>({...value,from:event.target.value}));setPage(1);}}/></Field>
                    <Field label={t("inventory.batchExpiryTo")}><Input type="date" className="min-w-0 w-full" value={expiryDates.to} aria-invalid={invertedDates||undefined} onChange={event=>{setExpiryDates(value=>({...value,to:event.target.value}));setPage(1);}}/></Field>
                  </div>
                  {invertedDates?<p role="alert" className="mt-2 text-meta font-medium text-dtsc-danger">{t("inventory.batchDateOrder")}</p>:null}
                  <p className="mt-2 text-meta text-dtsc-muted">{t("inventory.batchExpiryHelp")}</p>
                </fieldset>
                <p className="text-meta text-dtsc-muted">{t("inventory.batchMetricScope")}</p>
              </>}}
            columns={[
              {key:"lot",labelFr:"Lot",labelEn:"Batch",get:row=>String(row.lotNumber||"")},
              {key:"code",labelFr:"Code article",labelEn:"Item code",get:row=>String((row.inventoryItem as Lot["inventoryItem"]|undefined)?.catalogItem.code||"")},
              {key:"item",labelFr:"Article",labelEn:"Item",get:row=>String((row.inventoryItem as Lot["inventoryItem"]|undefined)?.catalogItem.name||"")},
              {key:"warehouse",labelFr:"Dépôt",labelEn:"Warehouse",get:row=>String((row.warehouse as Warehouse|null)?.code||"")+" · "+String((row.warehouse as Warehouse|null)?.name||"")},
              {key:"production",labelFr:"Date de production",labelEn:"Production date",get:row=>dateInput(typeof row.productionDate==="string"?row.productionDate:null)},
              {key:"expiry",labelFr:"Péremption",labelEn:"Expiry date",get:row=>dateInput(typeof row.expiryDate==="string"?row.expiryDate:null)},
              {key:"quality",labelFr:"Statut qualité",labelEn:"Quality status",get:row=>statusOptions.find(option=>option.id===(row.effectiveRecalled||row.recallReference?"RECALLED":row.status))?.label||"—"},
              {key:"alert",labelFr:"Alerte péremption",labelEn:"Expiry alert",get:row=>row.expired?t("inventory.batchExpired"):row.expiresSoon?t("inventory.batchExpiring"):""},
              {key:"onHand",labelFr:"Stock physique",labelEn:"Physical stock",get:row=>String(row.quantityOnHand??"")},
              {key:"reserved",labelFr:"Réservé au solde",labelEn:"Balance reservation",get:row=>String(row.quantityReserved??"")},
              {key:"unit",labelFr:"Unité de stock",labelEn:"Stock unit",get:row=>String((row.stockUnit as Lot["stockUnit"])?.symbol||(row.stockUnit as Lot["stockUnit"])?.code||"")},
              {key:"precision",labelFr:"Précision historique",labelEn:"Historical precision",get:row=>row.quantityPrecisionMismatch?(en?"Check unit precision":"Précision à vérifier"):""},
              {key:"familyRecall",labelFr:"Rappel de famille",labelEn:"Batch-family recall",get:row=>row.inheritedRecall?(en?"Recalled in another record":"Rappel sur une autre fiche"):""},
              {key:"recall",labelFr:"Référence rappel",labelEn:"Recall reference",get:row=>String(row.recallReference||"")},
              {key:"reason",labelFr:"Motif qualité",labelEn:"Quality reason",get:row=>String(row.qualityReason||"")},
            ]} />
      </div>
      <div aria-busy={lotsLoading}>{lotsError?<ProfessionalError message={lotsError} notify={false} />:lotsLoading&&!lots.length?<ProfessionalLoading />:lots.length?<BusinessList ariaLabel={t("inventory.batchRegister")}>{lots.map(lot=>{const state=lotState(lot);const name=lot.inventoryItem.catalogItem.name;return <BusinessListItem key={lot.id} title={`${name} · ${lot.lotNumber}`}
        status={<span className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 sm:justify-end"><span className="min-w-0 break-words text-body font-semibold tabular-nums text-dtsc-ink">{lotQuantity(lot.quantityOnHand,lot)}</span><StatusBadge tone={state.tone}>{state.label}</StatusBadge></span>}
        meta={<>
          <span className="block">{lot.warehouse?.name||warehouses.find(warehouse=>warehouse.id===lot.warehouseId)?.name||"—"} · {en?"Expires":"Péremption"} {formatCivilDate(lot.expiryDate,en)} · {en?"Balance reservation":"Réservé au solde"} {lotQuantity(lot.quantityReserved,lot)}</span>
          {lot.inheritedRecall?<span className="mt-1 block font-semibold text-dtsc-danger">{en?"Blocked by a batch-family recall. The local record is not proof of availability.":"Bloqué par un rappel de famille de lots. Le statut local ne garantit pas la disponibilité."}</span>:null}
          {lot.quantityPrecisionMismatch?<span className="mt-1 block font-semibold text-dtsc-warning">{en?"Historical quantity kept at its exact precision. Check the stock unit.":"Quantité historique conservée sans arrondi. Vérifiez la précision de l’unité."}</span>:null}
          {lot.recallReference?<span className="mt-1 block font-semibold text-dtsc-danger">{lot.recallReference}</span>:null}
          {lot.qualityReason?<span className="mt-1 block">{lot.qualityReason}</span>:null}
          {lot.sectorManaged?<span className="mt-1 block">{en?"Read-only projection. Use the dedicated sector register.":"Projection en lecture seule. Utilisez le registre sectoriel dédié."}</span>:null}
        </>}
        onOpen={()=>{setTraceLot(lot);setTracePage(1);setTraceItems([]);}} openLabel={t("inventory.batchOpenTrace",{name,number:lot.lotNumber})}
        actions={<ContextActions label={t("inventory.batchActions",{number:lot.lotNumber})} actions={[
          {id:"trace",label:en?"Trace movements":"Tracer les mouvements",icon:History,onSelect:()=>{setTraceLot(lot);setTracePage(1);setTraceItems([]);}},
          {id:"quality",label:en?"Quality / edit":"Qualité / modifier",icon:ShieldCheck,disabled:!canRegisterLot||Boolean(lot.effectiveRecalled||lot.recallReference)||Boolean(lot.sectorManaged),onSelect:()=>openEditLot(lot)},
          ...(lot.recallReference&&canRecall&&!lot.sectorManaged?[{id:"alerts",label:en?"Retry recall alerts":"Relancer les alertes",icon:BellRing,disabled:busy,onSelect:()=>void retryRecallAlerts(lot)}]:[]),
        ]} />} />;})}</BusinessList>:<EmptyState compact title={en?"No batch for these filters.":"Aucun lot pour ces filtres."} description={en ? "A batch has zero stock until a receipt is approved." : "Un lot n'a aucun stock avant validation d'une entrée physique."} />}</div>
      {pager(t("inventory.batchRegister"),page,pages,setPage)}
    </>:<>
      <ProfessionalSearch value={itemSearch} onChange={value=>{setItemSearch(value);setItemPage(1);}} label={en ? "Search items" : "Rechercher les articles"} placeholder={en ? "Item name or SKU…" : "Article ou SKU…"} />
      {!canAdminister&&!itemsLoading ? <p className="text-meta text-dtsc-muted">{en ? "Company-wide stock rules require inventory administration rights." : "Les règles de stock communes à tous les dépôts exigent le droit d’administration du stock."}</p> : null}
      {error ? <ProfessionalError message={error} notify={false} /> : itemsLoading&&!items.length ? <ProfessionalLoading /> : items.length ? <BusinessList ariaLabel={t("inventory.rulesPane")}>{items.map((item) => {
        const editable = canAdminister && !item.sectorManaged;
        const rules = [item.minimumQuantity != null ? t("inventory.ruleMinimum", { value: localizeInventoryQuantity(String(item.minimumQuantity), en ? "en-GB" : "fr-FR") }) : "", item.reorderQuantity != null ? t("inventory.ruleReorder", { value: localizeInventoryQuantity(String(item.reorderQuantity), en ? "en-GB" : "fr-FR") }) : "", item.lotTracking ? t("inventory.ruleLots") : "", item.expiryTracking ? t("inventory.ruleExpiry") : ""].filter(Boolean).join(" · ");
        const allocatable = editable && item.balances?.some((balance) => !balance.stockLotId && Number(balance.quantityOnHand) > 0);
        return <BusinessListItem key={item.id} title={item.catalogItem.name} meta={`${item.catalogItem.code} · ${rules || t("inventory.ruleNone")}`} description={item.sectorManaged?(en?"Managed in the dedicated sector module.":"Géré dans le module sectoriel dédié."):undefined}
          onOpen={editable?()=>setEditPolicy(item):undefined} openLabel={t("inventory.ruleEdit",{name:item.catalogItem.name})}
          actions={editable?<ContextActions label={t("inventory.ruleActions",{name:item.catalogItem.name})} actions={[{id:"rules",label:en ? "Rules" : "Règles",icon:Settings2,onSelect:()=>setEditPolicy(item)},...(allocatable?[{id:"allocate",label:en ? "Allocate historical stock" : "Répartir le stock historique",icon:Split,onSelect:()=>setHistoricalItem(item)}]:[])]} />:undefined} />;
      })}</BusinessList> : <EmptyState compact title={t("inventory.noMatch")} description={t("inventory.noMatchDescription")} />}
      {pager(t("inventory.rulesPane"),itemPage,itemPages,setItemPage)}
    </>}
    {custodyOpen?<InventoryReturnCustodyDialog organizationId={organizationId} locale={locale} warehouses={warehouses} initialCustodyId={initialCustodyId} initialWarehouse={disposalDrilldown?lotWarehouse:""} initialStatus={disposalDrilldown?"DISPOSAL_PENDING":""} onClose={()=>{setCustodyOpen(false);setInitialCustodyId("");setDisposalDrilldown(false);refresh();}} />:null}
    {historicalItem ? <InventoryHistoricalLotDialog key={historicalItem.id} organizationId={organizationId} locale={locale} item={historicalItem} onClose={() => setHistoricalItem(null)} onSubmitted={(result) => { setLastApproval(result); setHistoricalItem(null); refresh(); }} /> : null}
    <Dialog open={Boolean(editPolicy)} onClose={() => { if (!busy) setEditPolicy(null); }} title={en ? "Stock rules" : "Règles de stock"} presentation="editor"><form key={editPolicy?.id || "none"} onSubmit={savePolicy} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 p-2">
      <p className="text-meta text-dtsc-muted">{editPolicy?.catalogItem.name}</p>
      <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-meta font-medium text-dtsc-ink">{en ? "Low-stock threshold (physical units)" : "Seuil d’alerte du stock physique"}<Input name="minimumQuantity" type="number" min="0" step="0.001" defaultValue={editPolicy?.minimumQuantity?.toString() || ""} /></label>
      <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-meta font-medium text-dtsc-ink">{en ? "Reorder quantity" : "Quantité de réapprovisionnement"}<Input name="reorderQuantity" type="number" min="0" step="0.001" defaultValue={editPolicy?.reorderQuantity?.toString() || ""} /></label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-dtsc-ink"><input name="lotTracking" type="checkbox" defaultChecked={editPolicy?.lotTracking} />{en ? "Require batch tracking for stock movements" : "Suivre les lots sur les mouvements"}</label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-dtsc-ink"><input name="expiryTracking" type="checkbox" defaultChecked={editPolicy?.expiryTracking} />{en ? "Require expiry dates for batches" : "Exiger la date de péremption par lot"}</label>
      <p className="flex gap-2 text-meta text-dtsc-warning"><TriangleAlert className="h-4 w-4 shrink-0" />{en ? "Traceability cannot be turned off while active batches exist." : "La traçabilité ne peut être désactivée si des lots actifs existent."}</p>
      <div className="flex min-w-0 flex-wrap justify-end gap-2"><Button variant="outline" type="button" disabled={busy} onClick={() => setEditPolicy(null)}>{en ? "Cancel" : "Annuler"}</Button><Button type="submit" disabled={busy}>{busy ? en ? "Saving…" : "Enregistrement…" : en ? "Save rules" : "Enregistrer les règles"}</Button></div>
    </form></Dialog>
    <Dialog open={lotDialog} onClose={() => { if (!busy) { setLotDialog(false); setEditLot(null); } }} title={editLot ? en ? "Update batch metadata" : "Modifier le lot" : en ? "Register a batch" : "Enregistrer un lot"} description={en ? "Batch identification and expiry are managed here. Quantity is recorded only by an approved stock operation." : "Identification et péremption du lot. La quantité se saisit exclusivement par une opération de stock approuvée."} presentation="editor"><form key={editLot?.id || "new"} onSubmit={saveLot} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 p-2">
      {editLot ? <p className="text-sm font-semibold text-dtsc-ink">{editLot.inventoryItem.catalogItem.code} · {editLot.inventoryItem.catalogItem.name}</p> : null}
      <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-meta font-medium text-dtsc-ink">{en ? "Warehouse" : "Dépôt"} *<select name="warehouseId" required disabled={Boolean(editLot)} value={editLot?.warehouseId || batchWarehouse} onChange={(event) => { setBatchWarehouse(event.target.value); setBatchSearch(""); setBatchPage(1); setBatchItem(""); setBatchOptions([]); setBatchError(""); setBatchLoading(Boolean(event.target.value)); }} className="min-h-11 min-w-0 w-full max-w-full rounded-xl border border-dtsc-border bg-dtsc-page px-2 text-sm"><option value="">{en ? "Choose" : "Choisir"}</option>{warehouses.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
      {!editLot ? <div className="grid gap-2">
        <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-meta font-medium text-dtsc-ink">{en ? "Search tracked items" : "Rechercher un article suivi"}<Input value={batchSearch} disabled={!batchWarehouse} onChange={(event) => { setBatchSearch(event.target.value); setBatchPage(1); setBatchItem(""); setBatchOptions([]); setBatchLoading(true); }} placeholder={en ? "Name, code or SKU" : "Nom, code ou SKU"} /></label>
        <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-meta font-medium text-dtsc-ink">{en ? "Tracked item" : "Article suivi"} *<select name="inventoryItemId" required disabled={!batchWarehouse || batchLoading || Boolean(batchError)} value={batchItem} onChange={(event) => setBatchItem(event.target.value)} className="min-h-11 min-w-0 w-full max-w-full rounded-xl border border-dtsc-border bg-dtsc-page px-2 text-sm"><option value="">{en ? "Choose" : "Choisir"}</option>{batchOptions.map((item) => <option key={item.id} value={item.id}>{item.catalogItem.code} · {item.catalogItem.name}</option>)}</select></label>
        {batchLoading ? <p role="status" className="text-meta text-dtsc-muted">{en ? "Loading items…" : "Chargement des articles…"}</p> : batchError ? <p role="alert" className="text-meta text-dtsc-danger">{batchError}</p> : !batchWarehouse ? <p className="text-meta text-dtsc-muted">{en ? "Choose the warehouse first." : "Choisissez d’abord le dépôt."}</p> : !batchOptions.length ? <p className="text-meta text-dtsc-muted">{en ? "No eligible item. Clear the search or enable batch tracking in stock rules. Sector-managed batches use their dedicated register." : "Aucun article éligible. Effacez la recherche ou activez le suivi des lots dans les règles de stock. Les lots sectoriels relèvent de leur registre dédié."}</p> : null}
        {batchPages > 1 ? <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-meta text-dtsc-muted"><span>{batchPage}/{batchPages}</span><div className="flex gap-2"><Button variant="outline" type="button" disabled={batchLoading || batchPage <= 1} onClick={() => { setBatchPage((v) => v - 1); setBatchItem(""); setBatchOptions([]); setBatchLoading(true); }}>{en ? "Previous" : "Précédent"}</Button><Button variant="outline" type="button" disabled={batchLoading || batchPage >= batchPages} onClick={() => { setBatchPage((v) => v + 1); setBatchItem(""); setBatchOptions([]); setBatchLoading(true); }}>{en ? "Next" : "Suivant"}</Button></div></div> : null}
      </div> : null}
      <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-meta font-medium text-dtsc-ink">{en ? "Batch number" : "Numéro de lot"} *<Input required name="lotNumber" maxLength={120} disabled={Boolean(editLot)} defaultValue={editLot?.lotNumber || ""} /></label>
      <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-meta font-medium text-dtsc-ink">{en ? "Manufactured on" : "Date de fabrication"}<Input className="min-w-0 w-full max-w-full" name="productionDate" type="date" defaultValue={dateInput(editLot?.productionDate || null)} /></label>
      <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-meta font-medium text-dtsc-ink">{en ? "Expiry date (required for expiry-tracked items)" : "Date de péremption (obligatoire si suivi activé)"}<Input className="min-w-0 w-full max-w-full" name="expiryDate" type="date" required={!editLot && Boolean(batchOptions.find((item) => item.id === batchItem)?.expiryTracking)} defaultValue={dateInput(editLot?.expiryDate || null)} /></label>
      {editLot ? <div className="grid gap-2 rounded-xl border border-dtsc-border p-3">
        <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-meta font-medium text-dtsc-ink">{en?"Batch quality status":"Statut qualité du lot"}<select name="status" value={nextStatus} disabled={recall} onChange={event=>setNextStatus(event.target.value)} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-page p-2"><option value="AVAILABLE" disabled={editLot.status!=="AVAILABLE"&&(!canAdminister||editLot.expired||editLot.qualityChangedByUserId===currentUserId)}>{en?"Available / release":"Disponible / libérer"}</option><option value="BLOCKED">{en?"Blocked":"Bloqué"}</option><option value="QUARANTINED">{en?"Quarantined":"En quarantaine"}</option></select></label>
        {canRecall?<label className="flex min-h-11 items-start gap-2 py-2 text-sm font-semibold text-dtsc-danger"><input className="mt-1" type="checkbox" checked={recall} onChange={event=>{setRecall(event.target.checked);setNextStatus(event.target.checked?"QUARANTINED":editLot.status);}} />{en?"Recall this batch in every warehouse (irreversible here)":"Rappeler ce lot dans tous les dépôts (irréversible ici)"}</label>:null}
        {recall?<p role="alert" className="text-meta text-dtsc-danger">{en?"The same item and batch number will be quarantined in all warehouses. No physical removal or credit note is generated.":"Le même article et numéro de lot seront mis en quarantaine dans tous les dépôts. Aucune sortie physique ni aucun avoir n’est généré."}</p>:null}
        {recall||nextStatus!==editLot.status?<label className="grid gap-1 text-meta font-semibold">{en?"Quality findings / mandatory reason":"Constat qualité / motif obligatoire"}<textarea required name="qualityReason" minLength={8} maxLength={1000} className="min-h-20 rounded-xl border border-dtsc-border bg-dtsc-page p-2 text-sm" /></label>:null}
        <p className="text-meta text-dtsc-muted">{en?"Release requires another inventory administrator; existing physical history locks batch dates.":"La libération requiert un autre administrateur du stock ; l’historique physique verrouille les dates."}</p>
      </div>:null}
      <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-meta font-medium text-dtsc-ink">{en ? "Traceability note" : "Observation de traçabilité"}<textarea name="notes" maxLength={1000} defaultValue={editLot?.notes || ""} className="min-h-20 rounded-xl border border-dtsc-border bg-dtsc-page p-3 text-sm" /></label>
      <div className="flex min-w-0 flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => { setLotDialog(false); setEditLot(null); }}>{en ? "Cancel" : "Annuler"}</Button><Button type="submit" disabled={busy || (!editLot && (!batchWarehouse || !batchItem || batchLoading || Boolean(batchError)))}>{busy ? en ? "Saving…" : "Enregistrement…" : en ? "Save batch" : "Enregistrer le lot"}</Button></div>
    </form></Dialog>
    <Dialog open={Boolean(traceLot)} onClose={()=>setTraceLot(null)} title={en?"Batch traceability":"Traçabilité du lot"} description={traceLot?`${traceLot.inventoryItem.catalogItem.name} · ${traceLot.lotNumber}`:""} presentation="editor" className="max-w-3xl"><div className="grid min-w-0 gap-3 p-2">
      {traceLot?.recallReference?<p className="rounded-xl bg-dtsc-danger-soft p-3 text-meta text-dtsc-danger">{traceLot.recallReference} · {traceLot.qualityReason}</p>:null}
      <p className="text-meta text-dtsc-muted">{en?"Physical movements of this item and batch number in authorized warehouses. Source references identify the original documents.":"Mouvements physiques de cet article et numéro de lot dans les dépôts autorisés. Les références sources identifient les pièces d’origine."}</p>
      {traceLoading?<p role="status" className="text-sm">{en?"Loading…":"Chargement…"}</p>:traceError?<p role="alert" className="text-sm text-dtsc-danger">{traceError}</p>:traceItems.length?traceItems.map(row=><article key={row.id} className="grid min-w-0 gap-1 rounded-xl border border-dtsc-border p-3"><div className="flex flex-wrap justify-between gap-2"><strong className="break-words text-sm">{row.warehouse.code} · {row.warehouse.name}</strong><span className={row.direction==="IN"?"font-semibold text-dtsc-success":"font-semibold text-dtsc-warning"}>{row.direction==="IN"?"+":"−"}{traceLot?lotQuantity(row.quantity,traceLot):row.quantity}</span></div><p className="break-words text-meta">{stockMovementLabel(row.movementType,locale)} · {formatDate(row.occurredAt,en)}</p>{row.sourceEntityId?<p className="break-all text-meta text-dtsc-muted">{stockMovementSourceLabel(row.sourceEntityType,locale)} · {row.sourceEntityId}</p>:null}</article>):<p className="text-sm text-dtsc-muted">{en?"No physical movements recorded.":"Aucun mouvement physique enregistré."}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-meta"><span>{traceTotal} {en?(traceTotal===1?"movement":"movements"):(traceTotal>1?"mouvements":"mouvement")} · {tracePage}/{tracePages}</span><div className="flex gap-2"><Button variant="outline" type="button" disabled={traceLoading||tracePage<=1} onClick={()=>setTracePage(page=>page-1)}>{en?"Previous":"Précédent"}</Button><Button variant="outline" type="button" disabled={traceLoading||tracePage>=tracePages} onClick={()=>setTracePage(page=>page+1)}>{en?"Next":"Suivant"}</Button></div></div>
    </div></Dialog>
  </section>;
}
