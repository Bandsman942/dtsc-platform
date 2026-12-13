"use client";
import {NgoGovernanceBodyPicker,type GovernanceBodyOption} from "@/components/enterprise/professional/ngo-governance-bodies-panel";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Mandate={id:string;reference:string;role:string;validFrom:string;validUntil:string;effectiveStatus:string;status:string;revision:number;revokeReason:string|null;governanceBody:GovernanceBodyOption|null};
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
    const governanceBodyId=String(form.get("governanceBodyId")||"")||null;
    const fingerprint=JSON.stringify([role,validFrom,validUntil,governanceBodyId]);
    if(!attempt.current||attempt.current.fingerprint!==fingerprint)attempt.current={fingerprint,key:crypto.randomUUID()};
    guard.current=true;setBusy(true);
    try{
      await professionalMutation(mutationEndpoint,{action:"CREATE_MANDATE",affiliationId,role,validFrom,validUntil,governanceBodyId,idempotencyKey:attempt.current.key},"PATCH");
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
      {creating&&result.canWrite?<form onSubmit={save} className="grid gap-2"><label className="grid gap-1 text-sm">{tr("Fonction","Role")}<select name="role" required defaultValue="" className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Sélectionner","Select")}</option>{roles.map(r=><option key={r.id} value={r.id}>{r[locale]}</option>)}</select></label><NgoGovernanceBodyPicker organizationId={organizationId} locale={locale}/><div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm">{tr("Début","Start")}<Input type="date" name="validFrom" required min={result.extra.firstDate} defaultValue={result.extra.businessDate}/></label><label className="grid gap-1 text-sm">{tr("Fin inclusive","Inclusive end")}<Input type="date" name="validUntil" required min={result.extra.firstDate}/></label></div><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Enregistrer","Save")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setCreating(false)}>{tr("Retour","Back")}</Button></div></form>:null}
      {result.items.map(item=><div key={item.id} className="grid gap-1 rounded-xl border border-dtsc-border p-2"><p className="font-medium">{roles.find(r=>r.id===item.role)?.[locale]??item.role} · {state(item.effectiveStatus)}</p><p className="text-sm">{item.validFrom} — {item.validUntil}</p><p className="break-words text-xs">{item.governanceBody?.name??tr("Sans organe associé","No linked body")}</p><p className="text-xs break-all text-dtsc-muted">{item.reference}</p>{item.revokeReason?<p className="text-xs">{reasons.find(r=>r.id===item.revokeReason)?.[locale]??item.revokeReason}</p>:null}{result.canManage&&item.status==="RECORDED"?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setTarget(item);setCreating(false);setReason("");}}>{tr("Révoquer / annuler","Revoke / void")}</Button>:null}</div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucun mandat.","No mandates.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {target?<div className="grid gap-2 rounded-xl border border-dtsc-border p-2"><label className="grid gap-1 text-sm">{tr("Motif obligatoire","Required reason")}<select value={reason} onChange={event=>setReason(event.target.value)} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Sélectionner","Select")}</option>{reasons.map(r=><option key={r.id} value={r.id}>{r[locale]}</option>)}</select></label><div className="flex gap-2"><Button type="button" disabled={busy||!reason} onClick={()=>void revoke()}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Retour","Back")}</Button></div></div>:null}
    </>}
  </section>;
}

type RegisterRow=Pick<Mandate,"id"|"reference"|"role"|"validFrom"|"validUntil"|"effectiveStatus"|"governanceBody">&{affiliation:{reference:string;status:string;party:{legalName:string;displayName:string|null}}};
export function NgoMandateRegisterPanel({organizationId,locale}:{organizationId:string;locale:"fr"|"en"}){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const [page,setPage]=useState(1),[search,setSearch]=useState(""),[role,setRole]=useState(""),[effectiveStatus,setEffectiveStatus]=useState(""),[refreshKey,setRefresh]=useState(0);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind:"MEMBER",view:"mandate-register",page:String(page),search,role,effectiveStatus}),[page,search,role,effectiveStatus]);
  const result=useProfessionalCollection<RegisterRow,{businessDate:string}>({endpoint:`/api/enterprise/${organizationId}/business-parties`,params,refreshKey});
  const statuses=[{id:"CURRENT",label:tr("En cours","Current"),count:result.metrics.current},{id:"UPCOMING",label:tr("À venir","Upcoming"),count:result.metrics.upcoming},{id:"EXPIRED",label:tr("Échus","Expired"),count:result.metrics.expired},{id:"REVOKED",label:tr("Révoqués","Revoked"),count:result.metrics.revoked}];
  return <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border border-dtsc-border p-3">
    <h4 className="font-semibold">{tr("Registre consolidé des mandats","Consolidated mandate register")}</h4>
    <p className="text-xs text-dtsc-muted">{tr("État déclaré à la date métier actuelle, sans certification juridique. Les modifications restent dans la fiche du membre.","Recorded status at the current business date, not legal certification. Changes remain in the member record.")}</p>
    <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher un titulaire ou une référence","Search holder or reference")}/>
    <div className="flex min-w-0 flex-wrap gap-2" data-responsive-actions>
      <select aria-label={tr("Fonction","Role")} value={role} onChange={e=>{setRole(e.target.value);setPage(1);}} className="min-h-11 min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Toutes les fonctions","All roles")}</option>{roles.map(r=><option key={r.id} value={r.id}>{r[locale]}</option>)}</select>
      <Button type="button" variant="outline" disabled={result.loading} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser","Refresh")}</Button>
    </div>
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <p className="text-xs text-dtsc-muted">{tr("Date métier","Business date")} : {result.extra.businessDate} · {tr("Compteurs selon la recherche et la fonction, toutes pages.","Counts across all pages for the search and role.")}</p>
      <div className="flex min-w-0 flex-wrap gap-2"><Button type="button" variant={!effectiveStatus?"default":"outline"} aria-pressed={!effectiveStatus} onClick={()=>{setEffectiveStatus("");setPage(1);}}>{tr("Tous","All")}</Button>{statuses.map(s=><Button key={s.id} type="button" aria-pressed={effectiveStatus===s.id} variant={effectiveStatus===s.id?"default":"outline"} onClick={()=>{setEffectiveStatus(s.id);setPage(1);}}>{s.label} · {s.count??0}</Button>)}</div>
      {result.items.map(row=><div key={row.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 rounded-xl border border-dtsc-border p-2"><p className="break-words font-medium">{row.affiliation.party.displayName||row.affiliation.party.legalName}</p><p className="text-sm">{roles.find(r=>r.id===row.role)?.[locale]??"—"} · {statuses.find(s=>s.id===row.effectiveStatus)?.label??"—"}</p><p className="text-xs text-dtsc-muted">{row.validFrom} — {row.validUntil}</p><p className="break-words text-xs">{row.governanceBody?.name??tr("Sans organe associé","No linked body")}</p><p className="break-words text-xs text-dtsc-muted">{row.reference}</p>{row.affiliation.status!=="ACTIVE"?<p className="text-xs">{tr("Affiliation inactive","Inactive affiliation")}</p>:null}</div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucun mandat dans ce périmètre.","No mandates in this scope.")}</p>:null}
      <ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
    </>}
  </section>;
}
