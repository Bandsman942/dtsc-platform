"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Props={organizationId:string;contractId:string;projectId:string;budgetLineId:string;locale:"fr"|"en"};
type Expense={id:string;reference:string;expenseDate:string;amount:string;currency:string};
type Attribution={id:string;amount:string;currencyCode:string;status:"LINKED"|"RELEASED";revision:number;justification:string;sourceChanged:boolean;expense:Expense};
type Totals={currency:string;allocatedAmount:string;attributedAmount:string;remainingAmount:string;eligibleFrom:string;eligibleTo:string};
export function NgoExpenseAttributionPanel({organizationId,contractId,projectId,budgetLineId,locale}:Props){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const endpoint=`/api/enterprise/${organizationId}/contracts`;
 const [page,setPage]=useState(1),[search,setSearch]=useState(""),[refresh,setRefresh]=useState(0),[choosing,setChoosing]=useState(false),[busy,setBusy]=useState(false);
 const [target,setTarget]=useState<{expense:Expense;revision:number;status:"LINKED"|"RELEASED"}|null>(null);
 const guard=useRef(false);
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"funding-tranches",contractId,projectId,budgetLineId,view:"expense-attributions",page:String(page),search}),[contractId,projectId,budgetLineId,page,search]);
 const result=useProfessionalCollection<Attribution,Totals>({endpoint,params,refreshKey:refresh});
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!target||guard.current||(target.status==="LINKED"?!result.canWrite:!result.canManage))return;
  guard.current=true;setBusy(true);const form=new FormData(e.currentTarget);
  try{await professionalMutation(endpoint+"?"+new URLSearchParams({ngoOperation:"funding-tranches",contractId}),{action:"SET_EXPENSE_ATTRIBUTION",projectId,budgetLineId,expenseId:target.expense.id,status:target.status,revision:target.revision,justification:String(form.get("justification")||"")},"PATCH");setTarget(null);setChoosing(false);setRefresh(v=>v+1);toastSuccess(tr("Imputation enregistrée.","Attribution saved."));}
  catch(e){toastError(e instanceof Error?e.message:tr("Imputation impossible.","Unable to save."));setRefresh(v=>v+1);}finally{guard.current=false;setBusy(false);}
 }
 return <section className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-2"><p className="text-xs text-dtsc-muted">{tr("Imputation analytique d’une dépense approuvée entière à une convention. Aucun paiement, posting ou certification de l’éligibilité du bailleur. Une imputation libérée reste réservée à la même convention.","Analytical attribution of a whole approved expense to one agreement. No payment, posting or donor eligibility certification. Released attribution stays reserved to the same agreement.")}</p>
 <Button type="button" variant="outline" disabled={busy||result.loading} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser","Refresh")}</Button>
 {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
 <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">{[[tr("Ventilé","Allocated"),result.extra.allocatedAmount],[tr("Imputé","Attributed"),result.extra.attributedAmount],[tr("Non imputé","Not attributed"),result.extra.remainingAmount]].map(([label,value])=><div key={label} className="rounded-lg border border-dtsc-border p-2"><p className="text-xs break-words text-dtsc-muted">{label}</p><p className="font-semibold break-words">{value} {result.extra.currency}</p></div>)}</div>
 <p className="text-xs text-dtsc-muted">{tr("Période admissible (convention et budget)","Eligible period (agreement and budget)")} : {result.extra.eligibleFrom} — {result.extra.eligibleTo}</p>
 <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Référence dépense","Expense reference")}/>
 {result.canWrite?<Button type="button" disabled={busy} variant="outline" onClick={()=>{setChoosing(v=>!v);setTarget(null);}}>{tr("Imputer une dépense","Attribute expense")}</Button>:null}
 {result.items.map(row=><div key={row.id} className="grid gap-1 rounded-lg border border-dtsc-border p-2"><p className="break-words font-medium">{row.expense.reference} · {row.amount} {row.currencyCode}</p><p className="text-xs">{row.expense.expenseDate.slice(0,10)} · {row.status==="LINKED"?tr("Imputée","Attributed"):tr("Libérée","Released")}</p>{row.sourceChanged?<p className="text-xs font-medium">{tr("Source modifiée : vérifier et libérer l’imputation.","Source changed: review and release attribution.")}</p>:null}<p className="break-words text-xs">{row.justification}</p>{(row.status==="LINKED"?result.canManage:result.canWrite&&!row.sourceChanged)?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setTarget({expense:row.expense,revision:row.revision,status:row.status==="LINKED"?"RELEASED":"LINKED"});}}>{row.status==="LINKED"?tr("Libérer","Release"):tr("Restaurer","Restore")}</Button>:null}</div>)}
 {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucune imputation.","No attribution.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
 {choosing&&result.canWrite?<Candidates {...{organizationId,contractId,projectId,budgetLineId,locale}} onPick={expense=>{setTarget({expense,revision:0,status:"LINKED"});setChoosing(false);}}/>:null}
 {target?<form key={target.expense.id+":"+target.revision} onSubmit={save} className="grid gap-2"><p className="break-words text-sm">{target.expense.reference} · {target.expense.amount} {target.expense.currency}</p><label className="grid gap-1 text-sm">{tr("Justification obligatoire","Required justification")}<Input name="justification" required minLength={3} maxLength={2000}/></label><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Retour","Back")}</Button></div></form>:null}
 </>}</section>;
}
function Candidates({organizationId,contractId,projectId,budgetLineId,locale,onPick}:Props&{onPick:(expense:Expense)=>void}){
 const [page,setPage]=useState(1),[search,setSearch]=useState("");
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"funding-tranches",contractId,projectId,budgetLineId,view:"expense-attribution-candidates",page:String(page),search}),[contractId,projectId,budgetLineId,page,search]);
 const result=useProfessionalCollection<Expense>({endpoint:`/api/enterprise/${organizationId}/contracts`,params});
 return <div className="grid gap-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="en"?"Find approved expense":"Rechercher une dépense approuvée"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.length?result.items.map(expense=><Button key={expense.id} type="button" variant="outline" onClick={()=>onPick(expense)}>{expense.reference} · {expense.amount} {expense.currency}</Button>):<p className="text-sm text-dtsc-muted">{locale==="en"?"No eligible expense.":"Aucune dépense admissible."}</p>}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></div>;
}
