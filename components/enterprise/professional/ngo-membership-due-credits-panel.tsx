"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Line={id:string;reference:string|null;credit:string;currencyCode:string;transactionDate:string;bankStatement:{reference:string}};
type Link={id:string;status:"LINKED"|"RELEASED";revision:number;justification:string;bankLine:Line};
type Totals={qualifiedAmount:string|null;remainingToVerify:string|null;reconciliationReviewRequired:boolean;currency:string;plannedAmount:string;linkedAmount:string|null;matchedAmount:string|null;unattributedAmount:string|null;filteredLinkedAmount:string|null;anomalyCount:number;overAttributed:boolean};
export function NgoMembershipDueCreditsPanel({organizationId,dueId,locale}:{organizationId:string;dueId:string;locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const endpoint=`/api/enterprise/${organizationId}/business-parties`;
 const [page,setPage]=useState(1),[search,setSearch]=useState(""),[refresh,setRefresh]=useState(0),[choosing,setChoosing]=useState(false),[busy,setBusy]=useState(false);
 const [target,setTarget]=useState<{line:Line;revision:number;status:"LINKED"|"RELEASED"}|null>(null);
 const guard=useRef(false);
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind:"MEMBER",view:"due-credits",dueId,page:String(page),search}),[dueId,page,search]);
 const result=useProfessionalCollection<Link,Totals>({endpoint,params,refreshKey:refresh});
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!target||guard.current||!result.canManage||(target.status==="LINKED"&&!result.canWrite))return;
  const form=new FormData(e.currentTarget);guard.current=true;setBusy(true);
  try{await professionalMutation(endpoint+"?ngoOperation=association",{action:"SET_MEMBERSHIP_DUE_CREDIT",dueId,bankStatementLineId:target.line.id,revision:target.revision,status:target.status,justification:String(form.get("justification")||"")},"PATCH");setTarget(null);setChoosing(false);setRefresh(v=>v+1);toastSuccess(tr("Attribution enregistrée.","Attribution saved."));}
  catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to save."));setRefresh(v=>v+1);}finally{guard.current=false;setBusy(false);}
 }
 return <div className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-2">
 <p className="text-xs text-dtsc-muted">{tr("Crédits du relevé importé, attribution d'une ligne entière. Pas de reçu, nouvelle opération de caisse ou écriture. Une ligne libérée reste réservée à cette cotisation dans cette version.","Imported statement credits, whole-line attribution. No receipt, new cash operation or journal entry. A released line remains reserved to this due in this version.")}</p>
 {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
 <div className="grid min-w-0 grid-cols-2 gap-2">{[[tr("Planifié","Planned"),result.extra.plannedAmount],[tr("Attribué","Attributed"),result.extra.linkedAmount],[tr("Signalé rapproché","Marked reconciled"),result.extra.matchedAmount],[tr("Non attribué","Not attributed"),result.extra.unattributedAmount],[tr("Crédits vérifiés par rapprochement","Credits verified by reconciliation"),result.extra.qualifiedAmount],[tr("Reste à vérifier","Remaining to verify"),result.extra.remainingToVerify]].map(([label,value])=><div key={label} className="min-w-0 rounded-xl border border-dtsc-border p-2"><p className="break-words text-xs text-dtsc-muted">{label}</p><p className="break-words font-semibold tabular-nums">{value??"—"} {result.extra.currency}</p></div>)}</div>
 {result.extra.reconciliationReviewRequired?<p role="status" className="text-xs text-amber-600 dark:text-amber-400">{tr("Un marquage bancaire seul ne prouve pas un paiement. Vérifier les rapprochements complets.","A bank status alone is not proof of payment. Review completed reconciliations.")}</p>:null}
 {result.extra.anomalyCount>0||result.extra.overAttributed?<p role="alert" className="text-sm text-amber-600 dark:text-amber-400">{tr("Attributions incohérentes : totaux suspendus. Vérifiez les lignes puis libérez celles qui sont incorrectes.","Inconsistent attributions: totals suspended. Review and release incorrect lines.")}</p>:null}
 <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Référence bancaire","Bank reference")}/>
 <p className="text-xs text-dtsc-muted">{tr("Total attribué filtré (toutes pages)","Filtered attributed total (all pages)")} : {result.extra.filteredLinkedAmount==null?"—":result.extra.filteredLinkedAmount+" "+result.extra.currency}</p>
 {result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(v=>!v);setTarget(null);}}>{tr("Attribuer un crédit importé","Attribute imported credit")}</Button>:null}
 {result.items.map(row=><div key={row.id} className="grid gap-1 rounded-xl border border-dtsc-border p-2"><p className="break-words text-sm font-medium">{row.bankLine.bankStatement.reference} · {row.bankLine.reference??row.bankLine.id}</p><p className="text-sm">{row.bankLine.credit} {row.bankLine.currencyCode} · {row.status==="LINKED"?tr("Attribué","Attributed"):tr("Libéré","Released")}</p><p className="text-xs break-words">{row.justification}</p>{(row.status==="LINKED"?result.canManage:result.canWrite)?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setTarget({line:row.bankLine,revision:row.revision,status:row.status==="LINKED"?"RELEASED":"LINKED"});}}>{row.status==="LINKED"?tr("Libérer","Release"):tr("Restaurer","Restore")}</Button>:null}</div>)}
 {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucune attribution.","No attribution.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
 {choosing&&result.canWrite?<Candidates endpoint={endpoint} dueId={dueId} locale={locale} onPick={line=>{setTarget({line,revision:0,status:"LINKED"});setChoosing(false);}}/>:null}
 {target?<form key={target.line.id+":"+target.revision} onSubmit={save} className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="break-words text-sm">{target.line.reference??target.line.id} · {target.line.credit} {target.line.currencyCode}</p><label className="grid gap-1 text-sm">{tr("Justification obligatoire","Required justification")}<Input name="justification" required minLength={3} maxLength={2000}/></label><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Retour","Back")}</Button></div></form>:null}
 </>}
 </div>;
}
function Candidates({endpoint,dueId,locale,onPick}:{endpoint:string;dueId:string;locale:"fr"|"en";onPick:(line:Line)=>void}){
 const [search,setSearch]=useState(""),[page,setPage]=useState(1);
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind:"MEMBER",view:"due-credit-candidates",dueId,page:String(page),search}),[dueId,page,search]);
 const result=useProfessionalCollection<Line>({endpoint,params});
 return <div className="grid gap-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="en"?"Search eligible credits":"Rechercher les crédits admissibles"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.length?result.items.map(line=><Button key={line.id} type="button" variant="outline" onClick={()=>onPick(line)}>{line.reference??line.id} · {line.credit} {line.currencyCode}</Button>):<p className="text-sm text-dtsc-muted">{locale==="en"?"No eligible credit.":"Aucun crédit admissible."}</p>}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></div>;
}
