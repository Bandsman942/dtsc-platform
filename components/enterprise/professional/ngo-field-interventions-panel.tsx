"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Intervention={id:string;reference:string;kind:string;occurredOn:string;status:string;revision:number;canVerify:boolean;canVoid:boolean;voidReason:string|null};
type Dates={businessDate:string;firstDate:string};
const kinds=[{id:"AWARENESS",fr:"Sensibilisation",en:"Awareness"},{id:"TRAINING",fr:"Formation",en:"Training"},{id:"ACCOMPANIMENT",fr:"Accompagnement",en:"Accompaniment"},{id:"REFERRAL",fr:"Orientation",en:"Referral"},{id:"FOLLOW_UP",fr:"Suivi",en:"Follow-up"}];
const reasons=[{id:"ENTRY_ERROR",fr:"Erreur de saisie",en:"Entry error"},{id:"DUPLICATE",fr:"Doublon",en:"Duplicate"},{id:"NOT_DELIVERED",fr:"Prestation non réalisée",en:"Not delivered"},{id:"OTHER",fr:"Autre motif",en:"Other reason"}];
export function NgoFieldInterventionsPanel({organizationId,enrollmentId,locale}:{organizationId:string;enrollmentId:string;locale:"fr"|"en"}){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/business-parties`,mutationEndpoint=endpoint+"?ngoOperation=beneficiaries";
  const [page,setPage]=useState(1),[status,setStatus]=useState(""),[refreshKey,setRefresh]=useState(0),[busy,setBusy]=useState(false),[creating,setCreating]=useState(false),[reason,setReason]=useState("");
  const [review,setReview]=useState<{item:Intervention;decision:"VERIFY"|"VOID"}|null>(null);
  const guard=useRef(false),attempt=useRef<{fingerprint:string;key:string}|null>(null);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"beneficiaries",view:"field-interventions",enrollmentId,page:String(page),interventionStatus:status}),[enrollmentId,page,status]);
  const result=useProfessionalCollection<Intervention,Dates>({endpoint,params,refreshKey});
  const label=(s:string)=>s==="VERIFIED"?tr("Vérifiée","Verified"):s==="VOIDED"?tr("Annulée","Voided"):tr("Déclarée","Reported");
  async function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(guard.current)return;
    const form=new FormData(event.currentTarget),kind=String(form.get("kind")||""),occurredOn=String(form.get("occurredOn")||"");
    const fingerprint=kind+"|"+occurredOn;
    if(!attempt.current||attempt.current.fingerprint!==fingerprint)attempt.current={fingerprint,key:crypto.randomUUID()};
    guard.current=true;setBusy(true);
    try{
      await professionalMutation(mutationEndpoint,{action:"REPORT_FIELD_INTERVENTION",enrollmentId,kind,occurredOn,idempotencyKey:attempt.current.key},"PATCH");
      attempt.current=null;setCreating(false);setPage(1);setStatus("");setRefresh(v=>v+1);toastSuccess(tr("Intervention déclarée.","Intervention reported."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to save."));}
    finally{guard.current=false;setBusy(false);}
  }
  async function decide(){
    if(!review||guard.current||(review.decision==="VOID"&&!reason))return;guard.current=true;setBusy(true);
    try{
      await professionalMutation(mutationEndpoint,{action:"REVIEW_FIELD_INTERVENTION",interventionId:review.item.id,revision:review.item.revision,decision:review.decision,reason:review.decision==="VOID"?reason:null},"PATCH");
      setReview(null);setRefresh(v=>v+1);toastSuccess(tr("Décision enregistrée.","Decision saved."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to update."));setRefresh(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  return <section className="grid gap-3 rounded-xl border border-dtsc-border p-3">
    <h5 className="font-semibold">{tr("Interventions individuelles","Individual interventions")}</h5>
    <p className="text-xs text-dtsc-muted">{tr("Déclaration opérationnelle vérifiée par un autre responsable. Aucun diagnostic, donnée clinique, distribution de stock ou dépense. La vérification interne ne constitue pas une mesure d’impact.","Operational declaration reviewed by another manager. No diagnosis, clinical data, stock distribution or expense. Internal verification does not measure impact.")}</p>
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <div className="grid grid-cols-3 gap-2">{[["REPORTED",result.metrics.reported??0],["VERIFIED",result.metrics.verified??0],["VOIDED",result.metrics.voided??0]].map(([s,count])=><div key={s}><p className="text-xs text-dtsc-muted">{label(String(s))}</p><p className="font-semibold tabular-nums">{count}</p></div>)}</div>
      <div className="flex flex-wrap gap-2"><select aria-label={tr("Statut","Status")} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2" value={status} onChange={event=>{setStatus(event.target.value);setPage(1);}}><option value="">{tr("Tous","All")}</option>{["REPORTED","VERIFIED","VOIDED"].map(s=><option key={s} value={s}>{label(s)}</option>)}</select>{result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setCreating(v=>!v);setReview(null);}}>{tr("Déclarer une intervention","Report intervention")}</Button>:null}</div>
      {creating&&result.canWrite?<form className="grid gap-2" onSubmit={create}><label className="grid gap-1 text-sm">{tr("Type obligatoire","Required type")}<select name="kind" required defaultValue="" className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Sélectionner","Select")}</option>{kinds.map(k=><option value={k.id} key={k.id}>{k[locale]}</option>)}</select></label><label className="grid gap-1 text-sm">{tr("Date de réalisation","Delivery date")}<Input type="date" name="occurredOn" required min={result.extra.firstDate} max={result.extra.businessDate} defaultValue={result.extra.businessDate}/></label><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Enregistrer","Save")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setCreating(false)}>{tr("Retour","Back")}</Button></div></form>:null}
      {result.items.map(item=><div key={item.id} className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="font-medium">{kinds.find(k=>k.id===item.kind)?.[locale]??item.kind} · {item.occurredOn}</p><p className="text-xs break-all text-dtsc-muted">{item.reference}</p><p className="text-sm">{label(item.status)}{item.voidReason?" · "+(reasons.find(r=>r.id===item.voidReason)?.[locale]??""):""}</p><div className="flex flex-wrap gap-2">{item.canVerify?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setReview({item,decision:"VERIFY"});setCreating(false);setReason("");}}>{tr("Vérifier","Verify")}</Button>:null}{item.canVoid?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setReview({item,decision:"VOID"});setCreating(false);setReason("");}}>{tr("Annuler","Void")}</Button>:null}</div></div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucune intervention.","No interventions.")}</p>:null}
      <ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {review?<div className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="text-sm">{review.decision==="VERIFY"?tr("Confirmez la réalisation après vérification indépendante.","Confirm delivery after independent review."):tr("Confirmez l’annulation. L’historique est conservé.","Confirm voiding. History is retained.")}</p>{review.decision==="VOID"?<label className="grid gap-1 text-sm">{tr("Motif obligatoire","Required reason")}<select value={reason} onChange={event=>setReason(event.target.value)} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Sélectionner","Select")}</option>{reasons.map(r=><option key={r.id} value={r.id}>{r[locale]}</option>)}</select></label>:null}<div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||(review.decision==="VOID"&&!reason)} onClick={()=>void decide()}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setReview(null)}>{tr("Retour","Back")}</Button></div></div>:null}
    </>}
  </section>;
}
