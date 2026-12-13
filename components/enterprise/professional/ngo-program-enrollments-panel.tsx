"use client";
import {useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Project={id:string;reference:string;name:string;remainingCapacity?:number|null};
type Enrollment={id:string;programId:string;status:"ACTIVE"|"CLOSED";revision:number;closureReason:string|null;program:Omit<Project,"id">};
type Props={organizationId:string;beneficiaryId:string;locale:"fr"|"en"};
const reasons=[{id:"COMPLETED",fr:"Participation terminée",en:"Participation completed"},{id:"WITHDRAWN",fr:"Retrait",en:"Withdrawal"},{id:"PROGRAM_CLOSED",fr:"Programme clôturé",en:"Program closed"},{id:"OTHER",fr:"Autre motif",en:"Other reason"}];
export function NgoProgramEnrollmentsPanel({organizationId,beneficiaryId,locale}:Props){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/business-parties`;
  const [page,setPage]=useState(1),[search,setSearch]=useState(""),[refreshKey,setRefreshKey]=useState(0),[choosing,setChoosing]=useState(false),[busy,setBusy]=useState(false);
  const [target,setTarget]=useState<{programId:string;name:string;revision:number;status:"ACTIVE"|"CLOSED"}|null>(null);
  const [reason,setReason]=useState("");
  const guard=useRef(false);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"beneficiaries",view:"program-enrollments",beneficiaryId,page:String(page),search}),[beneficiaryId,page,search]);
  const result=useProfessionalCollection<Enrollment>({endpoint,params,refreshKey});
  async function save(){
    if(!target||guard.current)return;
    if(target.status==="CLOSED"&&!reason)return;
    guard.current=true;setBusy(true);
    try{
      await professionalMutation(endpoint+"?ngoOperation=beneficiaries",{action:"SET_PROGRAM_ENROLLMENT",beneficiaryId,programId:target.programId,revision:target.revision,status:target.status,closureReason:target.status==="CLOSED"?reason:null},"PATCH");
      setTarget(null);setChoosing(false);setPage(1);setRefreshKey(v=>v+1);toastSuccess(tr("Participation actualisée.","Participation updated."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to update."));setRefreshKey(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  return <section className="grid gap-3 rounded-xl border border-dtsc-border p-3"><h4 className="font-semibold">{tr("Inscriptions directes aux programmes","Direct program enrollments")}</h4><p className="text-xs text-dtsc-muted">{tr("Inscription administrative uniquement, pas une preuve de service rendu. Ne réserve aucune place dans les projets du programme.","Administrative enrollment only, not proof of service delivery. Does not reserve a place in program projects.")}</p>
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <div className="grid grid-cols-2 gap-2"><div><p className="text-xs text-dtsc-muted">{tr("Inscriptions actives","Active enrollments")}</p><p className="font-semibold">{result.metrics.active??0}</p></div><div><p className="text-xs text-dtsc-muted">{tr("Clôturées","Closed")}</p><p className="font-semibold">{result.metrics.closed??0}</p></div></div>
      <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher un programme","Search programs")}/>
      {result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(v=>!v);setTarget(null);}}>{tr("Inscrire à un programme","Enroll in program")}</Button>:null}
      {result.items.map(item=><div key={item.id} className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="break-words font-medium">{item.program.reference} · {item.program.name}</p><p className="text-sm">{item.status==="ACTIVE"?tr("Active","Active"):tr("Clôturée","Closed")}{item.closureReason?" · "+(reasons.find(r=>r.id===item.closureReason)?.[locale]??""):""}</p>{result.canManage&&(item.status==="ACTIVE"||result.canWrite)?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setReason("");setTarget({programId:item.programId,name:item.program.name,revision:item.revision,status:item.status==="ACTIVE"?"CLOSED":"ACTIVE"});}}>{item.status==="ACTIVE"?tr("Clôturer","Close"):tr("Réactiver","Reactivate")}</Button>:null}</div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucune inscription.","No enrollments.")}</p>:null}
      <ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {choosing&&result.canWrite?<ProjectPicker organizationId={organizationId} beneficiaryId={beneficiaryId} locale={locale} onPick={p=>{setTarget({programId:p.id,name:p.name,revision:0,status:"ACTIVE"});setChoosing(false);setReason("");}}/>:null}
      {target?<div className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="font-medium">{target.name} · {target.status==="ACTIVE"?tr("Confirmer l’inscription","Confirm enrollment"):tr("Confirmer la clôture","Confirm closure")}</p>{target.status==="CLOSED"?<label className="grid gap-1 text-sm">{tr("Motif obligatoire","Required reason")}<select className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2" value={reason} onChange={e=>setReason(e.target.value)}><option value="">{tr("Sélectionner","Select")}</option>{reasons.map(r=><option key={r.id} value={r.id}>{r[locale]}</option>)}</select></label>:null}<div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||(target.status==="CLOSED"&&!reason)} onClick={()=>void save()}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Retour","Back")}</Button></div></div>:null}
    </>}
  </section>;
}
function ProjectPicker({organizationId,beneficiaryId,locale,onPick}:Props&{onPick:(project:Project)=>void}){
  const [page,setPage]=useState(1),[search,setSearch]=useState("");
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"beneficiaries",view:"enrollment-programs",beneficiaryId,page:String(page),search}),[beneficiaryId,page,search]);
  const result=useProfessionalCollection<Project>({endpoint:`/api/enterprise/${organizationId}/business-parties`,params});
  return <div className="grid gap-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="en"?"Search eligible programs":"Rechercher les programmes admissibles"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.length?result.items.map(p=><Button key={p.id} type="button" variant="outline" disabled={p.remainingCapacity===0} onClick={()=>onPick(p)}>{p.reference} · {p.name}{p.remainingCapacity!=null?" · "+(p.remainingCapacity===0?(locale==="en"?"Full":"Complet"):p.remainingCapacity+" "+(locale==="en"?"places left":"places restantes")):""}</Button>):<p className="text-sm text-dtsc-muted">{locale==="en"?"No eligible programs.":"Aucun programme admissible."}</p>}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></div>;
}
