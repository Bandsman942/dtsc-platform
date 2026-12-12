"use client";
import {useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {ModuleSection} from "@/components/workspace/module-workspace";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Props={organizationId:string;locale:"fr"|"en"};
type Group={id:string;reference:string;kind:"HOUSEHOLD"|"COMMUNITY";status:"ACTIVE"|"INACTIVE";revision:number;_count:{memberships:number}};
type Candidate={id:string;party:{code:string}};
type Member={id:string;beneficiaryId:string;status:"ACTIVE"|"CLOSED";revision:number;endReason:string|null;beneficiary:{status:string;party:{code:string}}};
const reasons=[{id:"WITHDRAWN",fr:"Retrait",en:"Withdrawal"},{id:"MOVED",fr:"Changement de groupe",en:"Moved"},{id:"ENTRY_ERROR",fr:"Erreur de saisie",en:"Entry error"},{id:"OTHER",fr:"Autre",en:"Other"}];
export function NgoBeneficiaryGroupsPanel({organizationId,locale}:Props){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const [open,setOpen]=useState(false);
  return <ModuleSection title={tr("Ménages et communautés","Households and communities")} description={tr("Groupes opérationnels pseudonymisés, sans adresse, nom ni lien de parenté. Un rattachement ne prouve pas une prestation collective.","Pseudonymous operational groups, without addresses, names or kinship data. Membership does not prove collective service delivery.")}><Button type="button" variant="outline" onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Ouvrir les groupes","Open groups")}</Button>{open?<Groups organizationId={organizationId} locale={locale}/>:null}</ModuleSection>;
}
function Groups({organizationId,locale}:Props){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/business-parties`;
  const [page,setPage]=useState(1),[search,setSearch]=useState(""),[kind,setKind]=useState(""),[status,setStatus]=useState(""),[refreshKey,setRefresh]=useState(0),[busy,setBusy]=useState(false),[opened,setOpened]=useState<string|null>(null),[createKind,setCreateKind]=useState<"HOUSEHOLD"|"COMMUNITY"|null>(null),[target,setTarget]=useState<Group|null>(null);
  const guard=useRef(false),attempt=useRef<{kind:string;key:string}|null>(null);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"beneficiaries",view:"groups",page:String(page),search,kind,status}),[page,search,kind,status]);
  const result=useProfessionalCollection<Group>({endpoint,params,refreshKey});
  async function save(){
    if(guard.current||(!createKind&&!target))return;guard.current=true;setBusy(true);
    try{
      let payload:Record<string,unknown>;
      if(createKind){
        if(!attempt.current||attempt.current.kind!==createKind)attempt.current={kind:createKind,key:crypto.randomUUID()};
        payload={action:"CREATE_BENEFICIARY_GROUP",kind:createKind,registrationKey:attempt.current.key};
      }else if(target)payload={action:"SET_BENEFICIARY_GROUP_STATUS",groupId:target.id,revision:target.revision,status:target.status==="ACTIVE"?"INACTIVE":"ACTIVE"};
      else return;
      await professionalMutation(endpoint+"?ngoOperation=beneficiaries",payload,"PATCH");
      attempt.current=null;setCreateKind(null);setTarget(null);setRefresh(v=>v+1);toastSuccess(tr("Groupe actualisé.","Group updated."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to update."));setRefresh(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  return <div className="grid gap-3 pt-3">
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <div className="grid grid-cols-2 gap-2"><div className="rounded-xl border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">{tr("Ménages actifs","Active households")}</p><p className="font-semibold">{result.metrics.households??0}</p></div><div className="rounded-xl border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">{tr("Communautés actives","Active communities")}</p><p className="font-semibold">{result.metrics.communities??0}</p></div></div>
      <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher une référence","Search reference")}/>
      <div className="flex flex-wrap gap-2"><select aria-label={tr("Type","Type")} value={kind} onChange={e=>{setKind(e.target.value);setPage(1);}} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Tous types","All types")}</option><option value="HOUSEHOLD">{tr("Ménages","Households")}</option><option value="COMMUNITY">{tr("Communautés","Communities")}</option></select><select aria-label={tr("Statut","Status")} value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Tous","All")}</option><option value="ACTIVE">{tr("Actifs","Active")}</option><option value="INACTIVE">{tr("Inactifs","Inactive")}</option></select></div>
      {result.canWrite?<div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>{setTarget(null);setCreateKind("HOUSEHOLD");}}>{tr("Nouveau ménage","New household")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>{setTarget(null);setCreateKind("COMMUNITY");}}>{tr("Nouvelle communauté","New community")}</Button></div>:null}
      {result.items.map(group=><div key={group.id} className="grid gap-2 rounded-xl border border-dtsc-border p-3"><p className="font-semibold break-all">{group.reference}</p><p className="text-sm">{group.kind==="HOUSEHOLD"?tr("Ménage","Household"):tr("Communauté","Community")} · {group.status==="ACTIVE"?tr("Actif","Active"):tr("Inactif","Inactive")} · {group._count.memberships} {tr("rattachements actifs","active memberships")}</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>setOpened(v=>v===group.id?null:group.id)}>{tr("Membres","Members")}</Button>{result.canManage?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setCreateKind(null);setTarget(group);}}>{group.status==="ACTIVE"?tr("Désactiver","Deactivate"):tr("Réactiver","Reactivate")}</Button>:null}</div>{opened===group.id?<Memberships key={group.id+":"+group.revision} organizationId={organizationId} locale={locale} groupId={group.id}/>:null}</div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucun groupe.","No groups.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {createKind||target?<div className="grid gap-2 rounded-xl border border-dtsc-border p-3"><p className="text-sm">{createKind?tr("Une référence pseudonymisée sera créée.","A pseudonymous reference will be created."):tr("Confirmer le changement de statut du groupe.","Confirm the group status change.")}</p><div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void save()}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>{setCreateKind(null);setTarget(null);}}>{tr("Retour","Back")}</Button></div></div>:null}
    </>}
  </div>;
}
function Memberships({organizationId,locale,groupId}:Props&{groupId:string}){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/business-parties`;
  const [page,setPage]=useState(1),[search,setSearch]=useState(""),[refreshKey,setRefresh]=useState(0),[choosing,setChoosing]=useState(false),[busy,setBusy]=useState(false),[reason,setReason]=useState("");
  const [target,setTarget]=useState<{beneficiaryId:string;code:string;revision:number;status:"ACTIVE"|"CLOSED"}|null>(null);
  const guard=useRef(false);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"beneficiaries",view:"group-members",groupId,page:String(page),search}),[groupId,page,search]);
  const result=useProfessionalCollection<Member>({endpoint,params,refreshKey});
  async function save(){
    if(!target||guard.current||(target.status==="CLOSED"&&!reason))return;guard.current=true;setBusy(true);
    try{
      await professionalMutation(endpoint+"?ngoOperation=beneficiaries",{action:"SET_GROUP_MEMBERSHIP",groupId,beneficiaryId:target.beneficiaryId,revision:target.revision,status:target.status,reason:target.status==="CLOSED"?reason:null},"PATCH");
      setTarget(null);setChoosing(false);setRefresh(v=>v+1);toastSuccess(tr("Rattachement actualisé.","Membership updated."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to update."));setRefresh(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  return <div className="grid gap-2 rounded-xl border border-dtsc-border p-3">
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <p className="text-sm font-semibold">{result.metrics.active??0} {tr("rattachements actifs","active memberships")}</p>
      <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher BEN","Search BEN")}/>
      {result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setTarget(null);setChoosing(v=>!v);}}>{tr("Rattacher un dossier","Add record")}</Button>:null}
      {result.items.map(member=><div key={member.id} className="grid gap-1 rounded-xl border border-dtsc-border p-2"><p className="break-all font-medium">{member.beneficiary.party.code}</p><p className="text-xs">{member.status==="ACTIVE"?tr("Actif","Active"):tr("Clôturé","Closed")}{member.endReason?" · "+(reasons.find(r=>r.id===member.endReason)?.[locale]??""):""}</p>{result.canManage&&(member.status==="ACTIVE"||(result.canWrite&&member.beneficiary.status==="ACTIVE"))?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setReason("");setTarget({beneficiaryId:member.beneficiaryId,code:member.beneficiary.party.code,revision:member.revision,status:member.status==="ACTIVE"?"CLOSED":"ACTIVE"});}}>{member.status==="ACTIVE"?tr("Clôturer","Close"):tr("Réactiver","Reactivate")}</Button>:null}</div>)}
      {!result.items.length?<p className="text-xs text-dtsc-muted">{tr("Aucun rattachement.","No memberships.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {choosing&&result.canWrite?<CandidatePicker organizationId={organizationId} locale={locale} groupId={groupId} onPick={p=>{setChoosing(false);setTarget({beneficiaryId:p.id,code:p.party.code,revision:0,status:"ACTIVE"});}}/>:null}
      {target?<div className="grid gap-2"><p className="break-all text-sm">{target.code}</p>{target.status==="CLOSED"?<select aria-label={tr("Motif obligatoire","Required reason")} value={reason} onChange={e=>setReason(e.target.value)} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Sélectionner un motif","Select reason")}</option>{reasons.map(r=><option key={r.id} value={r.id}>{r[locale]}</option>)}</select>:null}<div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||(target.status==="CLOSED"&&!reason)} onClick={()=>void save()}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Retour","Back")}</Button></div></div>:null}
    </>}
  </div>;
}
function CandidatePicker({organizationId,locale,groupId,onPick}:Props&{groupId:string;onPick:(p:Candidate)=>void}){
  const [page,setPage]=useState(1),[search,setSearch]=useState("");
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"beneficiaries",view:"group-candidates",groupId,page:String(page),search}),[groupId,page,search]);
  const result=useProfessionalCollection<Candidate>({endpoint:`/api/enterprise/${organizationId}/business-parties`,params});
  return <div className="grid gap-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="en"?"Search eligible BEN":"Rechercher les BEN admissibles"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.map(p=><Button key={p.id} type="button" variant="outline" onClick={()=>onPick(p)}>{p.party.code}</Button>)}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></div>;
}
