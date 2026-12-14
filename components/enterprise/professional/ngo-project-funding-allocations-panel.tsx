"use client";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProfessionalError, ProfessionalLoading, ProfessionalSearch, professionalMutation, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { ProfessionalPager } from "@/components/enterprise/professional/professional-pager";
import { NgoBudgetFundingAllocationsPanel } from "@/components/enterprise/professional/ngo-budget-funding-allocations-panel";
import { toastError, toastSuccess } from "@/lib/client-toast";
type Project = { id:string; name:string; reference:string; status:string; currency?:string|null };
type Allocation = { id:string; projectId:string; amount:string; revision:number; justification:string; project: Omit<Project,"id"> & {archivedAt:string|null} };
type Totals = { currency:string|null; contractualAmount:string|null; allocatedAmount:string; filteredAllocatedAmount:string; unallocatedAmount:string|null; restrictionType:string|null };
export function NgoProjectFundingAllocationsPanel({organizationId,contractId,locale,refreshKey}:{organizationId:string;contractId:string;locale:"fr"|"en";refreshKey:number}) {
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/contracts`;
  const [page,setPage]=useState(1),[search,setSearch]=useState(""),[refresh,setRefresh]=useState(0);
  const [editing,setEditing]=useState<{projectId:string;label:string;revision:number;amount:string;justification:string}|null>(null);
  const [choosing,setChoosing]=useState(false),[projectSearch,setProjectSearch]=useState(""),[projectPage,setProjectPage]=useState(1),[busy,setBusy]=useState(false);
  const guard=useRef(false);
  const [budgetProject,setBudgetProject]=useState<string|null>(null);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"funding-tranches",contractId,view:"allocations",search,page:String(page)}),[contractId,search,page]);
  const result=useProfessionalCollection<Allocation,Totals>({endpoint,params,refreshKey:refresh+refreshKey});
  const money=(amount:string|null|undefined)=>amount==null?"—":`${amount} ${result.extra.currency??""}`;
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(!editing||guard.current)return;
    const form=new FormData(event.currentTarget);
    guard.current=true;setBusy(true);
    try {
      await professionalMutation(`${endpoint}?${new URLSearchParams({ngoOperation:"funding-tranches",contractId})}`,{action:"SET_PROJECT_ALLOCATION",projectId:editing.projectId,revision:editing.revision,amount:String(form.get("amount")||""),justification:String(form.get("justification")||"")},"PATCH");
      setEditing(null);setChoosing(false);setPage(1);setSearch("");setRefresh(v=>v+1);toastSuccess(tr("Ventilation enregistrée.","Allocation saved."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Enregistrement impossible.","Unable to save."));setRefresh(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  return <section className="grid min-w-0 gap-3 rounded-xl border border-dtsc-border p-3">
    <h3 className="font-semibold">{tr("Ventilation prévisionnelle par projet","Planned project allocations")}</h3>
    <p className="text-xs text-dtsc-muted">{tr("Enveloppe contractuelle seulement : ni budget engagé, ni fonds disponibles, ni contrôle automatique d’éligibilité. La justification documente le respect des restrictions du bailleur.","Contract envelope only: not a budget commitment, available funds or automated eligibility check. Justification documents compliance with donor restrictions.")}</p>
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <div className="grid gap-2 sm:grid-cols-2"><div><p className="text-xs text-dtsc-muted">{tr("Ventilé","Allocated")}</p><p className="font-semibold tabular-nums">{money(result.extra.allocatedAmount)}</p></div><div><p className="text-xs text-dtsc-muted">{tr("À ventiler","Unallocated")}</p><p className="font-semibold tabular-nums">{money(result.extra.unallocatedAmount)}</p></div></div>
      <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher un projet","Search projects")}/>
      <p className="text-xs text-dtsc-muted">{tr("Total ventilé des résultats (toutes pages)","Allocated total of results (all pages)")} : <strong>{money(result.extra.filteredAllocatedAmount)}</strong></p>
      {result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(v=>!v);setEditing(null);}}>{tr("Ventiler vers un projet","Allocate to project")}</Button>:null}
      {result.items.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dtsc-border p-2"><div className="min-w-0"><p className="break-words font-medium">{item.project.reference} · {item.project.name}</p><p className="text-sm">{money(item.amount)} · {Number(item.amount)===0?tr("Libéré","Released"):tr("Prévisionnel","Planned")}</p><p className="break-words text-xs text-dtsc-muted">{item.justification}</p></div>{(result.canWrite||(result.canManage&&Number(item.amount)>0))?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setEditing({projectId:item.projectId,label:item.project.name,revision:item.revision,amount:result.canWrite?item.amount:"0",justification:result.canWrite?item.justification:""});}}>{result.canWrite?tr("Modifier / libérer","Edit / release"):tr("Libérer","Release")}</Button>:null}<Button type="button" variant="outline" onClick={()=>setBudgetProject(current=>current===item.projectId?null:item.projectId)}>{tr("Lignes budgétaires","Budget lines")}</Button>{budgetProject===item.projectId?<div className="w-full"><NgoBudgetFundingAllocationsPanel key={item.projectId+":"+item.revision} organizationId={organizationId} contractId={contractId} projectId={item.projectId} locale={locale}/></div>:null}</div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucune ventilation.","No allocations.")}</p>:null}
      <ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {choosing&&result.canWrite?<ProjectPicker organizationId={organizationId} contractId={contractId} locale={locale} search={projectSearch} onSearch={v=>{setProjectSearch(v);setProjectPage(1);}} page={projectPage} onPage={setProjectPage} onPick={p=>{const existing=result.items.find(x=>x.projectId===p.id);setEditing({projectId:p.id,label:p.name,revision:existing?.revision??0,amount:existing?.amount??"",justification:existing?.justification??""});setChoosing(false);}}/>:null}
      {editing&&(result.canWrite||result.canManage)?<form key={editing.projectId+":"+editing.revision} className="grid gap-2" onSubmit={save}><p className="font-semibold">{editing.label}</p><label className="grid gap-1 text-sm">{tr("Montant prévisionnel (0 pour libérer)","Planned amount (0 to release)")}<Input name="amount" inputMode="decimal" required readOnly={!result.canWrite} defaultValue={editing.amount} pattern="(?:0|[1-9][0-9]*)(?:[.][0-9]{1,2})?"/></label><label className="grid gap-1 text-sm">{tr("Justification obligatoire","Required justification")}<textarea name="justification" required minLength={3} maxLength={2000} defaultValue={editing.justification} className="rounded-xl border border-dtsc-border bg-dtsc-surface p-2"/></label><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Enregistrer","Save")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setEditing(null)}>{tr("Retour","Back")}</Button></div></form>:null}
    </>}
  </section>;
}
function ProjectPicker({organizationId,contractId,locale,search,onSearch,page,onPage,onPick}:{organizationId:string;contractId:string;locale:"fr"|"en";search:string;onSearch:(v:string)=>void;page:number;onPage:(v:number)=>void;onPick:(p:Project)=>void}) {
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"funding-tranches",contractId,view:"allocation-projects",search,page:String(page)}),[contractId,search,page]);
  const result=useProfessionalCollection<Project>({endpoint:`/api/enterprise/${organizationId}/contracts`,params});
  return <div className="grid gap-2"><ProfessionalSearch value={search} onChange={onSearch} placeholder={locale==="en"?"Search eligible projects":"Rechercher les projets admissibles"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.map(p=><Button key={p.id} type="button" variant="outline" onClick={()=>onPick(p)}>{p.reference} · {p.name}</Button>)}<ProfessionalPager pagination={result.pagination} onPageChange={onPage} locale={locale}/></div>;
}
