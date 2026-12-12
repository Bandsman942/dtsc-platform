"use client";
import {useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Props={organizationId:string;locale:"fr"|"en";affiliationId:string};
type Project={id:string;name:string;reference:string};
type Assignment={id:string;projectId:string;role:string;status:"ACTIVE"|"CLOSED";revision:number;endReason:string|null;project:Omit<Project,"id">&{status:string;archivedAt:string|null}};
const roles=[{id:"FIELD_SUPPORT",fr:"Appui terrain",en:"Field support"},{id:"TRAINING",fr:"Formation",en:"Training"},{id:"LOGISTICS",fr:"Logistique",en:"Logistics"},{id:"ADMIN_SUPPORT",fr:"Appui administratif",en:"Administrative support"},{id:"OTHER",fr:"Autre",en:"Other"}];
const reasons=[{id:"COMPLETED",fr:"Mission terminée",en:"Completed"},{id:"WITHDRAWN",fr:"Retrait",en:"Withdrawal"},{id:"PROJECT_CLOSED",fr:"Projet clôturé",en:"Project closed"},{id:"OTHER",fr:"Autre",en:"Other"}];
export function NgoVolunteerAssignmentsPanel({organizationId,locale,affiliationId}:Props){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/business-parties`;
  const [page,setPage]=useState(1),[search,setSearch]=useState(""),[refreshKey,setRefresh]=useState(0),[choosing,setChoosing]=useState(false),[busy,setBusy]=useState(false),[role,setRole]=useState("FIELD_SUPPORT"),[reason,setReason]=useState("");
  const [target,setTarget]=useState<{projectId:string;name:string;revision:number;status:"ACTIVE"|"CLOSED"}|null>(null);
  const guard=useRef(false);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind:"VOLUNTEER",view:"volunteer-assignments",affiliationId,page:String(page),search}),[affiliationId,page,search]);
  const result=useProfessionalCollection<Assignment>({endpoint,params,refreshKey});
  async function save(){
    if(!target||guard.current||(target.status==="CLOSED"&&!reason))return;guard.current=true;setBusy(true);
    try{
      await professionalMutation(endpoint+"?ngoOperation=association",{action:"SET_VOLUNTEER_ASSIGNMENT",affiliationId,projectId:target.projectId,revision:target.revision,role,status:target.status,reason:target.status==="CLOSED"?reason:null},"PATCH");
      setTarget(null);setChoosing(false);setRefresh(v=>v+1);toastSuccess(tr("Affectation actualisée.","Assignment updated."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to update."));setRefresh(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  return <section className="grid gap-2 rounded-xl border border-dtsc-border p-3"><h4 className="font-semibold">{tr("Affectations bénévoles aux projets","Volunteer project assignments")}</h4><p className="text-xs text-dtsc-muted">{tr("Mission bénévole distincte d’un emploi. Aucun salaire ni droit d’accès DTSC automatique.","Volunteer assignment separate from employment. No automatic salary or DTSC access.")}</p>
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <p className="text-sm font-semibold">{result.metrics.active??0} {tr("affectations actives","active assignments")}</p><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher un projet","Search projects")}/>
      {result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(v=>!v);setTarget(null);}}>{tr("Affecter à un projet","Assign to project")}</Button>:null}
      {result.items.map(item=><div key={item.id} className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="font-medium break-words">{item.project.reference} · {item.project.name}</p><p className="text-xs">{roles.find(r=>r.id===item.role)?.[locale]??item.role} · {item.status==="ACTIVE"?tr("Active","Active"):tr("Clôturée","Closed")}</p>{item.endReason?<p className="text-xs">{reasons.find(r=>r.id===item.endReason)?.[locale]}</p>:null}<div className="flex flex-wrap gap-2">{result.canManage&&item.status==="ACTIVE"?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setRole(item.role);setReason("");setTarget({projectId:item.projectId,name:item.project.name,revision:item.revision,status:"CLOSED"});}}>{tr("Clôturer","Close")}</Button>:null}{result.canWrite&&!item.project.archivedAt&&["PLANNED","ACTIVE","IN_PROGRESS","AT_RISK","BLOCKED"].includes(item.project.status)?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setRole(item.role);setReason("");setTarget({projectId:item.projectId,name:item.project.name,revision:item.revision,status:"ACTIVE"});}}>{item.status==="ACTIVE"?tr("Modifier la mission","Edit assignment"):tr("Réactiver","Reactivate")}</Button>:null}</div></div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucune affectation.","No assignments.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {choosing&&result.canWrite?<Picker organizationId={organizationId} affiliationId={affiliationId} locale={locale} onPick={p=>{setRole("FIELD_SUPPORT");setReason("");setChoosing(false);setTarget({projectId:p.id,name:p.name,revision:0,status:"ACTIVE"});}}/>:null}
      {target?<div className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="text-sm font-medium">{target.name}</p>{target.status==="ACTIVE"?<label className="grid gap-1 text-sm">{tr("Mission","Role")}<select value={role} onChange={e=>setRole(e.target.value)} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2">{roles.map(r=><option value={r.id} key={r.id}>{r[locale]}</option>)}</select></label>:<label className="grid gap-1 text-sm">{tr("Motif obligatoire","Required reason")}<select value={reason} onChange={e=>setReason(e.target.value)} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Sélectionner","Select")}</option>{reasons.map(r=><option value={r.id} key={r.id}>{r[locale]}</option>)}</select></label>}<div className="flex gap-2"><Button type="button" disabled={busy||(target.status==="CLOSED"&&!reason)} onClick={()=>void save()}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Retour","Back")}</Button></div></div>:null}
    </>}
  </section>;
}
function Picker({organizationId,locale,affiliationId,onPick}:Props&{onPick:(p:Project)=>void}){
  const [page,setPage]=useState(1),[search,setSearch]=useState("");
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind:"VOLUNTEER",view:"volunteer-projects",affiliationId,page:String(page),search}),[affiliationId,page,search]);
  const result=useProfessionalCollection<Project>({endpoint:`/api/enterprise/${organizationId}/business-parties`,params});
  return <div className="grid gap-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="en"?"Search eligible projects":"Rechercher les projets admissibles"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.map(p=><Button key={p.id} type="button" variant="outline" onClick={()=>onPick(p)}>{p.reference} · {p.name}</Button>)}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></div>;
}
