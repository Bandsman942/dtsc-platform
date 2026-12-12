"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {NgoExpenseAttributionPanel} from "@/components/enterprise/professional/ngo-expense-attribution-panel";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Line={id:string;name:string;code:string|null;plannedAmount:string;budget:{reference:string;title:string;status:string}};
type Position={currency:string;allAllocated:string;unallocatedPlan:string;remainingCommitments:string;approvedExpenses:string;budgetAvailable:string;exposure:string;allocationCoverageGap:string};
type Allocation={id:string;budgetLineId:string;amount:string;revision:number;justification:string;budgetLine:Omit<Line,"id">;position:Position|null;positionUnavailable:string|null};
type Totals={currency:string|null;projectAmount:string;allocatedAmount:string;filteredAllocatedAmount:string;unallocatedAmount:string};
type Props={organizationId:string;contractId:string;projectId:string;locale:"fr"|"en"};
export function NgoBudgetFundingAllocationsPanel({organizationId,contractId,projectId,locale}:Props){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/contracts`;
  const [page,setPage]=useState(1),[search,setSearch]=useState(""),[refresh,setRefresh]=useState(0),[choosing,setChoosing]=useState(false),[busy,setBusy]=useState(false);
  const [attributionLine,setAttributionLine]=useState<string|null>(null);
  const [editing,setEditing]=useState<{lineId:string;label:string;amount:string;justification:string;revision:number}|null>(null);
  const guard=useRef(false);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"funding-tranches",contractId,projectId,view:"budget-allocations",page:String(page),search}),[contractId,projectId,page,search]);
  const result=useProfessionalCollection<Allocation,Totals>({endpoint,params,refreshKey:refresh});
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!editing||guard.current)return;
    const form=new FormData(event.currentTarget);guard.current=true;setBusy(true);
    try{
      await professionalMutation(`${endpoint}?${new URLSearchParams({ngoOperation:"funding-tranches",contractId})}`,{action:"SET_BUDGET_ALLOCATION",projectId,budgetLineId:editing.lineId,amount:String(form.get("amount")||""),justification:String(form.get("justification")||""),revision:editing.revision},"PATCH");
      setEditing(null);setRefresh(v=>v+1);toastSuccess(tr("Ventilation budgétaire enregistrée.","Budget allocation saved."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Enregistrement impossible.","Unable to save."));setRefresh(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  const money=(v:string|undefined)=>v==null?"—":`${v} ${result.extra.currency??""}`;
  return <div className="grid gap-2 rounded-xl border border-dtsc-border p-3"><h4 className="font-semibold">{tr("Lignes budgétaires financées (prévision)","Funded budget lines (forecast)")}</h4><p className="text-xs text-dtsc-muted">{tr("Budgets actifs et lignes rattachées à ce projet, même devise. Aucun engagement ou décaissement. Une révision de budget ne transfère pas automatiquement les ventilations.","Active budgets and lines assigned to this project, same currency. No commitment or disbursement. Budget revisions do not automatically transfer allocations.")}</p>
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <div className="grid gap-2 sm:grid-cols-3">{[[tr("Enveloppe projet","Project envelope"),result.extra.projectAmount],[tr("Ventilé aux lignes","Allocated to lines"),result.extra.allocatedAmount],[tr("Reste à ventiler","Unallocated"),result.extra.unallocatedAmount]].map(([label,value])=><div key={label}><p className="text-xs text-dtsc-muted">{label}</p><p className="font-semibold">{money(value)}</p></div>)}</div>
      <Button type="button" variant="outline" disabled={busy||result.loading} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser les positions","Refresh positions")}</Button>
      <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher une ligne","Search budget lines")}/>
      <p className="text-xs text-dtsc-muted">{tr("Total ventilé des résultats (toutes pages)","Allocated total of results (all pages)")} : <strong>{money(result.extra.filteredAllocatedAmount)}</strong></p>
      {result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(v=>!v);setEditing(null);}}>{tr("Ventiler vers une ligne","Allocate to a line")}</Button>:null}
      {result.items.map(item=><div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dtsc-border p-2" key={item.id}><div><p className="font-medium">{item.budgetLine.budget.reference} · {item.budgetLine.name}</p><p className="text-sm">{money(item.amount)} / {money(item.budgetLine.plannedAmount)} · {item.budgetLine.budget.status}</p><p className="break-words text-xs text-dtsc-muted">{item.justification}</p><LinePosition position={item.position} reason={item.positionUnavailable} locale={locale}/><Button type="button" variant="outline" aria-expanded={attributionLine===item.budgetLineId} onClick={()=>setAttributionLine(v=>v===item.budgetLineId?null:item.budgetLineId)}>{tr("Imputation des dépenses","Expense attribution")}</Button>{attributionLine===item.budgetLineId?<NgoExpenseAttributionPanel key={item.budgetLineId+":"+item.revision} organizationId={organizationId} contractId={contractId} projectId={projectId} budgetLineId={item.budgetLineId} locale={locale}/>:null}</div>{(result.canWrite||(result.canManage&&Number(item.amount)>0))?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setEditing({lineId:item.budgetLineId,label:item.budgetLine.name,amount:result.canWrite?item.amount:"0",revision:item.revision,justification:result.canWrite?item.justification:""});}}>{result.canWrite?tr("Modifier / libérer","Edit / release"):tr("Libérer","Release")}</Button>:null}</div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucune ligne ventilée.","No allocated lines.")}</p>:null}
      <ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {choosing&&result.canWrite?<LinePicker organizationId={organizationId} contractId={contractId} projectId={projectId} locale={locale} onPick={line=>{setEditing({lineId:line.id,label:line.name,amount:"",revision:0,justification:""});setChoosing(false);}}/>:null}
      {editing&&(result.canWrite||result.canManage)?<form key={editing.lineId+":"+editing.revision} onSubmit={save} className="grid gap-2"><p className="font-medium">{editing.label}</p><label className="grid gap-1 text-sm">{tr("Montant (0 pour libérer)","Amount (0 to release)")}<Input name="amount" required readOnly={!result.canWrite} inputMode="decimal" pattern="(?:0|[1-9][0-9]*)(?:[.][0-9]{1,2})?" defaultValue={editing.amount}/></label><label className="grid gap-1 text-sm">{tr("Justification obligatoire","Required justification")}<textarea name="justification" required minLength={3} maxLength={2000} defaultValue={editing.justification} className="rounded-xl border border-dtsc-border bg-dtsc-surface p-2"/></label><div className="flex gap-2"><Button type="submit" disabled={busy}>{tr("Enregistrer","Save")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setEditing(null)}>{tr("Retour","Back")}</Button></div></form>:null}
    </>}
  </div>;
}
function LinePicker({organizationId,contractId,projectId,locale,onPick}:Props&{onPick:(line:Line)=>void}){
  const [search,setSearch]=useState(""),[page,setPage]=useState(1);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"funding-tranches",contractId,projectId,view:"allocation-budget-lines",search,page:String(page)}),[contractId,projectId,search,page]);
  const result=useProfessionalCollection<Line>({endpoint:`/api/enterprise/${organizationId}/contracts`,params});
  return <div className="grid gap-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="en"?"Find active budget lines":"Rechercher les lignes actives"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.length?result.items.map(line=><Button key={line.id} type="button" variant="outline" onClick={()=>onPick(line)}>{line.budget.reference} · {line.name}</Button>):<p className="text-sm text-dtsc-muted">{locale==="en"?"No eligible lines. Assign project to an active budget line first.":"Aucune ligne admissible. Rattachez d’abord le projet à une ligne d’un budget actif."}</p>}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></div>;
}

function LinePosition({position,reason,locale}:{position:Position|null;reason:string|null;locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const [open,setOpen]=useState(false);
 const reasons:Record<string,string>={ARCHIVED_BUDGET:tr("Budget archivé","Archived budget"),PROJECT_CHANGED:tr("Projet de la ligne modifié","Line project changed"),CURRENCY_MISMATCH:tr("Devises incompatibles","Currency mismatch")};
 return <div className="grid min-w-0 gap-2 pt-2"><Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{tr("Position budgétaire commune","Common budget position")}</Button>{open?<div className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-2">{position?<><p className="text-xs text-dtsc-muted">{tr("Tous financements et toutes dépenses de cette ligne. Les dépenses ne sont pas imputées à cette convention. Aucun solde de fonds ni trésorerie disponible.","All funding and expenses on this line. Expenses are not charged to this agreement. No fund balance or available cash.")}</p><div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">{[[tr("Ventilé, toutes conventions","Allocated, all agreements"),position.allAllocated],[tr("Plan non ventilé","Unallocated plan"),position.unallocatedPlan],[tr("Engagements restants","Remaining commitments"),position.remainingCommitments],[tr("Dépenses approuvées","Approved expenses"),position.approvedExpenses],[tr("Disponible budgétaire","Available budget"),position.budgetAvailable],[tr("Engagements + dépenses","Commitments + expenses"),position.exposure],[tr("Écart de couverture théorique","Theoretical coverage gap"),position.allocationCoverageGap]].map(([label,value])=><div key={label} className="min-w-0 rounded-lg border border-dtsc-border p-2"><p className="break-words text-xs text-dtsc-muted">{label}</p><p className="break-words font-semibold tabular-nums">{value} {position.currency}</p></div>)}</div></>:<p className="text-sm text-dtsc-muted">{reasons[reason??""]??tr("Position indisponible","Position unavailable")}</p>}</div>:null}</div>;
}
