"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Mandate={id:string;reference:string;role:string;validFrom:string;validUntil:string;effectiveStatus:string;status:string;revision:number;revokeReason:string|null};
type Dates={firstDate:string;businessDate:string};
const roles=[{id:"PRESIDENT",fr:"Présidence",en:"President"},{id:"VICE_PRESIDENT",fr:"Vice-présidence",en:"Vice-president"},{id:"SECRETARY",fr:"Secrétariat",en:"Secretary"},{id:"TREASURER",fr:"Trésorerie",en:"Treasurer"},{id:"BOARD_MEMBER",fr:"Membre du conseil",en:"Board member"},{id:"OTHER",fr:"Autre mandat",en:"Other mandate"}];
const reasons=[{id:"RESIGNED",fr:"Démission",en:"Resignation"},{id:"REMOVED",fr:"Révocation",en:"Removal"},{id:"ENTRY_ERROR",fr:"Erreur de saisie",en:"Entry error"},{id:"OTHER",fr:"Autre motif",en:"Other reason"}];
export function NgoAssociationMandatesPanel({organizationId,affiliationId,locale}:{organizationId:string;affiliationId:string;locale:"fr"|"en"}){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/business-parties`,mutationEndpoint=endpoint+"?ngoOperation=association";
  const [page,setPage]=useState(1),[refreshKey,setRefresh]=useState(0),[creating,setCreating]=useState(false),[busy,setBusy]=useState(false),[reason,setReason]=useState(""),[target,setTarget]=useState<Mandate|null>(null);
  const guard=useRef(false),attempt=useRef<{fingerprint:string;key:string}|null>(null);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind:"MEMBER",view:"mandates",affiliationId,page:String(page)}),[affiliationId,page]);
  const result=useProfessionalCollection<Mandate,Dates>({endpoint,params,refreshKey});
  const state=(s:string)=>s==="CURRENT"?tr("En cours","Current"):s==="UPCOMING"?tr("À venir","Upcoming"):s==="EXPIRED"?tr("Échu","Expired"):tr("Révoqué / annulé","Revoked / voided");
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(guard.current)return;
    const form=new FormData(event.currentTarget),role=String(form.get("role")||""),validFrom=String(form.get("validFrom")||""),validUntil=String(form.get("validUntil")||"");
    const fingerprint=[role,validFrom,validUntil].join("|");
    if(!attempt.current||attempt.current.fingerprint!==fingerprint)attempt.current={fingerprint,key:crypto.randomUUID()};
    guard.current=true;setBusy(true);
    try{
      await professionalMutation(mutationEndpoint,{action:"CREATE_MANDATE",affiliationId,role,validFrom,validUntil,idempotencyKey:attempt.current.key},"PATCH");
      attempt.current=null;setCreating(false);setPage(1);setRefresh(v=>v+1);toastSuccess(tr("Mandat enregistré.","Mandate recorded."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to save."));}
    finally{guard.current=false;setBusy(false);}
  }
  async function revoke(){
    if(!target||!reason||guard.current)return;guard.current=true;setBusy(true);
    try{
      await professionalMutation(mutationEndpoint,{action:"REVOKE_MANDATE",mandateId:target.id,revision:target.revision,reason},"PATCH");
      setTarget(null);setRefresh(v=>v+1);toastSuccess(tr("Mandat révoqué.","Mandate revoked."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to update."));setRefresh(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  return <section className="grid gap-2 rounded-xl border border-dtsc-border p-3"><h4 className="font-semibold">{tr("Mandats statutaires","Statutory mandates")}</h4><p className="text-xs text-dtsc-muted">{tr("Registre déclaratif selon vos statuts. Aucun droit d’accès DTSC, salaire ou droit de vote automatique. Plusieurs titulaires sont possibles si les statuts le permettent.","Declarative register according to your bylaws. No automatic DTSC permissions, salary or voting rights. Multiple holders are possible if permitted by the bylaws.")}</p>
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      {result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setCreating(v=>!v);setTarget(null);}}>{tr("Enregistrer un mandat","Record mandate")}</Button>:null}
      {creating&&result.canWrite?<form onSubmit={save} className="grid gap-2"><label className="grid gap-1 text-sm">{tr("Fonction","Role")}<select name="role" required defaultValue="" className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Sélectionner","Select")}</option>{roles.map(r=><option key={r.id} value={r.id}>{r[locale]}</option>)}</select></label><div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm">{tr("Début","Start")}<Input type="date" name="validFrom" required min={result.extra.firstDate} defaultValue={result.extra.businessDate}/></label><label className="grid gap-1 text-sm">{tr("Fin inclusive","Inclusive end")}<Input type="date" name="validUntil" required min={result.extra.firstDate}/></label></div><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Enregistrer","Save")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setCreating(false)}>{tr("Retour","Back")}</Button></div></form>:null}
      {result.items.map(item=><div key={item.id} className="grid gap-1 rounded-xl border border-dtsc-border p-2"><p className="font-medium">{roles.find(r=>r.id===item.role)?.[locale]??item.role} · {state(item.effectiveStatus)}</p><p className="text-sm">{item.validFrom} — {item.validUntil}</p><p className="text-xs break-all text-dtsc-muted">{item.reference}</p>{item.revokeReason?<p className="text-xs">{reasons.find(r=>r.id===item.revokeReason)?.[locale]??item.revokeReason}</p>:null}{result.canManage&&item.status==="RECORDED"?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setTarget(item);setCreating(false);setReason("");}}>{tr("Révoquer / annuler","Revoke / void")}</Button>:null}</div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucun mandat.","No mandates.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {target?<div className="grid gap-2 rounded-xl border border-dtsc-border p-2"><label className="grid gap-1 text-sm">{tr("Motif obligatoire","Required reason")}<select value={reason} onChange={event=>setReason(event.target.value)} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Sélectionner","Select")}</option>{reasons.map(r=><option key={r.id} value={r.id}>{r[locale]}</option>)}</select></label><div className="flex gap-2"><Button type="button" disabled={busy||!reason} onClick={()=>void revoke()}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Retour","Back")}</Button></div></div>:null}
    </>}
  </section>;
}
