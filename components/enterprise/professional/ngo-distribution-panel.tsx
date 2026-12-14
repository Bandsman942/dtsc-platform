"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Props={organizationId:string;enrollmentId:string;locale:"fr"|"en"};
type Item={inventoryItem:{catalogItem:{name:string;code:string;unitOfMeasure:{name:string}}};warehouse:{code:string;name:string};stockLot:{lotNumber:string}|null};
type Candidate=Item&{id:string;physicalFree:string;storageLocation:{code:string}|null;stockLot:({lotNumber:string;expiryDate:string|null})|null};
type Distribution=Item&{id:string;reference:string;quantity:string;status:"REQUESTED"|"DISTRIBUTED"|"REJECTED";revision:number;canDecide:boolean;canDistribute:boolean;decisionReason:string|null;stockMovementId:string|null};
export function NgoDistributionPanel({organizationId,enrollmentId,locale}:Props){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr,endpoint=`/api/enterprise/${organizationId}/business-parties`;
 const [page,setPage]=useState(1),[search,setSearch]=useState(""),[refresh,setRefresh]=useState(0),[choosing,setChoosing]=useState(false),[busy,setBusy]=useState(false);
 const [candidate,setCandidate]=useState<{item:Candidate;key:string}|null>(null),[decision,setDecision]=useState<{row:Distribution;action:"DISTRIBUTE"|"REJECT"}|null>(null);
 const guard=useRef(false);
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"beneficiaries",view:"distributions",enrollmentId,page:String(page),search}),[enrollmentId,page,search]);
 const result=useProfessionalCollection<Distribution>({endpoint,params,refreshKey:refresh});
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(guard.current||(!candidate&&!decision))return;guard.current=true;setBusy(true);
  const form=new FormData(event.currentTarget);
  const body=candidate?{action:"REQUEST_DISTRIBUTION",enrollmentId,balanceId:candidate.item.id,idempotencyKey:candidate.key,quantity:String(form.get("quantity")||"")}:{action:"DECIDE_DISTRIBUTION",distributionId:decision!.row.id,revision:decision!.row.revision,decision:decision!.action,reason:String(form.get("reason")||"")};
  try{await professionalMutation(endpoint+"?ngoOperation=beneficiaries",body,"PATCH");setCandidate(null);setDecision(null);setChoosing(false);setRefresh(v=>v+1);toastSuccess(tr("Opération enregistrée.","Operation saved."));}catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to save."));setRefresh(v=>v+1);}finally{guard.current=false;setBusy(false);}
 }
 const labels={REQUESTED:tr("Demandée","Requested"),DISTRIBUTED:tr("Distribuée","Distributed"),REJECTED:tr("Rejetée","Rejected")};
 return <section className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-2"><p className="font-semibold">{tr("Distributions gratuites","Free distributions")}</p><p className="text-xs text-dtsc-muted">{tr("Une demande ne réserve pas le stock. Un second gestionnaire confirme la remise physique. Stock valorisé ou posting automatique : sortie bloquée en attendant le traitement comptable ONG.","A request does not reserve stock. A second manager confirms physical delivery. Valued stock or automatic posting: issue blocked pending NGO accounting treatment.")}</p>
 <Button type="button" variant="outline" disabled={busy||result.loading} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser","Refresh")}</Button>
 {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
 <div className="grid grid-cols-3 gap-2">{[[tr("Demandées","Requested"),result.metrics.requested],[tr("Distribuées","Distributed"),result.metrics.distributed],[tr("Rejetées","Rejected"),result.metrics.rejected]].map(([label,value])=><div key={label} className="rounded border border-dtsc-border p-2"><p className="text-xs break-words">{label}</p><p className="font-semibold">{value??0}</p></div>)}</div>
 <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Référence distribution","Distribution reference")}/>
 {result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(v=>!v);setCandidate(null);setDecision(null);}}>{tr("Demander une distribution","Request distribution")}</Button>:null}
 {result.items.map(row=><div key={row.id} className="grid gap-1 rounded-lg border border-dtsc-border p-2"><p className="break-words font-medium">{row.inventoryItem.catalogItem.name} · {row.quantity} {row.inventoryItem.catalogItem.unitOfMeasure.name}</p><p className="text-xs break-words">{row.reference} · {row.warehouse.code} {row.stockLot?" · "+row.stockLot.lotNumber:""} · {labels[row.status]}</p>{row.decisionReason?<p className="break-words text-xs">{row.decisionReason}</p>:null}{row.stockMovementId?<p className="text-xs">{tr("Sortie de stock enregistrée","Stock issue recorded")}</p>:null}<div className="flex flex-wrap gap-2">{row.canDistribute?<Button type="button" disabled={busy} onClick={()=>{setChoosing(false);setCandidate(null);setDecision({row,action:"DISTRIBUTE"});}}>{tr("Confirmer la distribution","Confirm distribution")}</Button>:null}{row.canDecide?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setCandidate(null);setDecision({row,action:"REJECT"});}}>{tr("Rejeter","Reject")}</Button>:null}</div></div>)}
 {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucune distribution.","No distributions.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
 {choosing&&result.canWrite?<StockPicker {...{organizationId,enrollmentId,locale}} onPick={item=>{setCandidate({item,key:crypto.randomUUID()});setChoosing(false);}}/>:null}
 {candidate||decision?<form key={candidate?.key??decision!.row.id+":"+decision!.row.revision} onSubmit={save} className="grid gap-2">{candidate?<><p className="text-sm">{candidate.item.inventoryItem.catalogItem.name} · {tr("Quantité physique hors réserves enregistrées","Physical quantity less recorded reservations")} : {candidate.item.physicalFree}</p><label className="grid gap-1 text-sm">{tr("Quantité demandée","Requested quantity")}<Input name="quantity" inputMode="decimal" required pattern="(?:0|[1-9][0-9]*)(?:[.][0-9]{1,6})?"/></label></>:<><p className="text-sm">{labels[decision!.action==="DISTRIBUTE"?"DISTRIBUTED":"REJECTED"]} · {decision!.row.reference}</p><label className="grid gap-1 text-sm">{tr("Motif obligatoire","Required reason")}<Input name="reason" required minLength={3} maxLength={500}/></label></>}<div className="flex gap-2"><Button type="submit" disabled={busy}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>{setCandidate(null);setDecision(null);}}>{tr("Retour","Back")}</Button></div></form>:null}
 </>}</section>;
}
function StockPicker({organizationId,enrollmentId,locale,onPick}:Props&{onPick:(item:Candidate)=>void}){
 const [page,setPage]=useState(1),[search,setSearch]=useState("");
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"beneficiaries",view:"distribution-stock",enrollmentId,page:String(page),search}),[enrollmentId,page,search]);
 const result=useProfessionalCollection<Candidate>({endpoint:`/api/enterprise/${organizationId}/business-parties`,params});
 return <div className="grid gap-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="en"?"Search stock items":"Rechercher un article en stock"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.map(row=><Button key={row.id} type="button" variant="outline" disabled={Number(row.physicalFree)<=0} onClick={()=>onPick(row)} className="h-auto whitespace-normal break-words">{row.inventoryItem.catalogItem.name} · {row.warehouse.code} {row.storageLocation?.code??""} {row.stockLot?.lotNumber??""} {row.stockLot?.expiryDate?.slice(0,10)??""} · {row.physicalFree} {row.inventoryItem.catalogItem.unitOfMeasure.name}</Button>)}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></div>;
}
