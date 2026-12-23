"use client";
import {NgoReturnRequestsPanel} from "@/components/enterprise/professional/ngo-return-requests-panel";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Props={organizationId:string;contractId:string;locale:"fr"|"en"};
type Line={id:string;reference:string|null;debit:string;currencyCode:string;transactionDate:string;bankStatement:{reference:string}};
type Link={id:string;revision:number;status:"LINKED"|"RELEASED";justification:string;bankLine:Line};
type Totals={reconciliationProof:{linkedLines:number;qualifiedLines:number;unqualifiedLines:number;complete:boolean;qualifiedCredits:string;qualifiedReturns:string;qualifiedNet:string|null};currency:string|null;anomalies:number;exceedsMatchedCredits:boolean;comparable:boolean;returned:string|null;matchedCredits:string|null;netAttributedCredits:string|null};
export function NgoBankReturnLinksPanel(props:Props){
 const [open,setOpen]=useState(false);const tr=(fr:string,en:string)=>props.locale==="fr"?fr:en;
 return <section className="grid gap-2 rounded-xl border border-dtsc-border p-3"><h4 className="font-semibold">{tr("Restitutions — preuves bancaires","Returns — bank evidence")}</h4><p className="text-xs text-dtsc-muted">{tr("Rattacher un débit déjà rapproché à sa convention, après vérification de sa destination et de son motif. Ne déclenche aucun remboursement, paiement ni écriture.","Attribute an already reconciled debit to its agreement after checking destination and reason. Does not initiate a refund, payment or accounting entry.")}</p><Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Consulter","View")}</Button>{open?<><NgoReturnRequestsPanel key={"requests-"+props.contractId} {...props}/><Returns key={props.contractId} {...props}/></>:null}</section>;
}
function Returns({organizationId,contractId,locale}:Props){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const endpoint=`/api/enterprise/${organizationId}/contracts`;
 const base={ngoOperation:"funding-tranches",contractId};
 const [page,setPage]=useState(1),[search,setSearch]=useState(""),[refresh,setRefresh]=useState(0),[choosing,setChoosing]=useState(false),[target,setTarget]=useState<{line:Line;revision:number;status:"LINKED"|"RELEASED"}|null>(null),[busy,setBusy]=useState(false);
 const guard=useRef(false);
 const params=useMemo(()=>new URLSearchParams({...base,view:"bank-returns",page:String(page),search}),[contractId,page,search]);
 const result=useProfessionalCollection<Link,Totals>({endpoint,params,refreshKey:refresh});
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!target||guard.current||!result.canManage||result.loading)return;
  guard.current=true;setBusy(true);
  try{await professionalMutation(endpoint+"?"+new URLSearchParams(base),{action:"SET_BANK_RETURN_LINK",bankStatementLineId:target.line.id,revision:target.revision,status:target.status,justification:String(new FormData(e.currentTarget).get("reason")??"")},"PATCH");setTarget(null);setChoosing(false);toastSuccess(tr("Preuve enregistrée.","Evidence saved."));}
  catch(error){toastError(error instanceof Error?error.message:tr("Échec de l’opération.","Operation failed."));}
  finally{guard.current=false;setBusy(false);setRefresh(v=>v+1);}
 }
 return <div className="grid gap-2">{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[[tr("Crédits rapprochés attribués","Attributed reconciled credits"),result.extra.matchedCredits],[tr("Débits de restitution attribués","Attributed return debits"),result.extra.returned],[tr("Crédits nets de restitutions attribuées","Credits net of attributed returns"),result.extra.netAttributedCredits]].map(([label,value])=><div key={label} className="rounded border border-dtsc-border p-2"><p className="text-xs text-dtsc-muted">{label}</p><p className="font-semibold break-all">{value??"—"} {result.extra.currency??""}</p></div>)}</div>
 {result.extra.reconciliationProof?<div className="grid gap-1 rounded-lg border border-dtsc-border p-2 text-xs"><p className="font-semibold">{tr("Contrôle du rapprochement canonique","Canonical reconciliation check")}</p><p>{tr("Lignes avec preuve exacte","Lines with exact proof")}: {result.extra.reconciliationProof.qualifiedLines}/{result.extra.reconciliationProof.linkedLines} · {tr("À vérifier","Needs review")}: {result.extra.reconciliationProof.unqualifiedLines}</p><p>{tr("Crédits qualifiés","Qualified credits")}: {result.extra.reconciliationProof.qualifiedCredits} · {tr("Restitutions qualifiées","Qualified returns")}: {result.extra.reconciliationProof.qualifiedReturns} {result.extra.currency}</p><p>{tr("Net des preuves exactes si exhaustif","Net of exact proofs if complete")}: {result.extra.reconciliationProof.qualifiedNet??"—"}</p><p className="text-dtsc-muted">{tr("Contrôle distinct des statuts déclarés : session terminée, couverture intégrale des lignes, mouvements et paiements, y compris les rapprochements fractionnés/groupés. Toute allocation incohérente de la session bloque la preuve. Aucun solde disponible ni certification comptable.","Separate from declared statuses: completed session, full coverage of lines, movements and payments, including split/grouped matches. Any inconsistent session allocation blocks qualification. No available balance or accounting certification.")}</p></div>:null}
 <p className="text-xs text-dtsc-muted">{tr("Ce net documentaire n’est pas un solde de trésorerie disponible. Aucune dette de restitution ni imputation comptable n’est créée.","This documentary net is not an available cash balance. No return liability or accounting allocation is created.")}</p>
 {!result.extra.comparable?<p role="alert" className="text-xs text-amber-700 dark:text-amber-400">{tr("Rapprochements ou plafond incohérents : vérifiez les sources. Les montants sont masqués.","Inconsistent reconciliation or ceiling: review sources. Amounts withheld.")}</p>:null}
 <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Référence bancaire","Bank reference")}/>
 {result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(v=>!v);setTarget(null);}}>{tr("Rattacher un débit rapproché","Attribute reconciled debit")}</Button>:null}
 {result.items.map(row=><div key={row.id} className="grid gap-1 rounded border border-dtsc-border p-2"><p className="break-words text-sm">{row.bankLine.bankStatement.reference} · {row.bankLine.reference??row.bankLine.id}</p><p className="text-xs">{row.bankLine.debit} {row.bankLine.currencyCode} · {row.bankLine.transactionDate.slice(0,10)} · {row.status}</p><p className="text-xs break-words">{row.justification}</p>{result.canManage&&(row.status==="LINKED"||result.canWrite)?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setTarget({line:row.bankLine,revision:row.revision,status:row.status==="LINKED"?"RELEASED":"LINKED"});}}>{row.status==="LINKED"?tr("Libérer","Release"):tr("Rétablir","Restore")}</Button>:null}</div>)}
 <ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
 {choosing&&result.canWrite?<Picker {...{organizationId,contractId,locale}} onPick={line=>{setTarget({line,revision:0,status:"LINKED"});setChoosing(false);}}/>:null}
 {target?<form onSubmit={save} key={target.line.id+":"+target.revision} className="grid gap-2 rounded border border-dtsc-border p-2"><p className="text-sm">{target.line.reference??target.line.id} · {target.line.debit} {target.line.currencyCode}</p><label className="grid gap-1 text-xs">{tr("Justification et référence de la décision de restitution","Reason and return decision reference")}<Input name="reason" required minLength={3} maxLength={2000}/></label><div className="flex gap-2"><Button type="submit" disabled={busy}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Annuler","Cancel")}</Button></div></form>:null}</>}</div>;
}
function Picker({organizationId,contractId,locale,onPick}:Props&{onPick:(line:Line)=>void}){
 const [page,setPage]=useState(1),[search,setSearch]=useState("");
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"funding-tranches",contractId,view:"bank-return-candidates",page:String(page),search}),[contractId,page,search]);
 const result=useProfessionalCollection<Line>({endpoint:`/api/enterprise/${organizationId}/contracts`,params,refreshKey:0});
 return <div className="grid gap-2 rounded border border-dtsc-border p-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="fr"?"Rechercher un débit":"Search debit"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>{result.items.map(line=><Button key={line.id} type="button" variant="outline" onClick={()=>onPick(line)}>{line.reference??line.id} · {line.debit} {line.currencyCode}</Button>)}{!result.items.length?<p className="text-xs">{locale==="fr"?"Aucun débit admissible.":"No eligible debit."}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></>}</div>;
}
