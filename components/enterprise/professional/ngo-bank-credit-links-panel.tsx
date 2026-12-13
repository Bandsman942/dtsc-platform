"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Props={organizationId:string;contractId:string;locale:"fr"|"en"};
type Line={id:string;reference:string|null;credit:string;currencyCode:string;transactionDate:string;reconciliationStatus:string;bankStatement:{reference:string;status:string;financialAccount:{code:string;name:string}}};
type Candidate=Line&{attributionRevision:number;previouslyReleased:boolean};
type Link={id:string;status:"LINKED"|"RELEASED";revision:number;justification:string;bankLine:Line};
type Totals={currency:string|null;bankAnomalyCount:number;linkedAmount:string|null;filteredLinkedAmount:string|null;matchedAmount:string|null;unattributedContractAmount:string|null};
export function NgoBankCreditLinksPanel(props:Props){
 const {organizationId,contractId,locale}=props;const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const [open,setOpen]=useState(false);
 return <section className="grid gap-2 rounded-xl border border-dtsc-border p-3"><h4 className="font-semibold">{tr("Crédits du relevé bancaire attribués","Attributed bank statement credits")}</h4><p className="text-xs text-dtsc-muted">{tr("Rattachements de crédits importés à la convention. Ce registre ne crée ni encaissement, ni rapprochement, ni écriture, ni solde de fonds disponible.","Attribution of imported credits to the agreement. This register creates no receipt, reconciliation, accounting entry or available fund balance.")}</p><Button type="button" variant="outline" onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Ouvrir les crédits bancaires","Open bank credits")}</Button>{open?<Credits key={organizationId+":"+contractId} {...props}/>:null}</section>;
}
function Credits({organizationId,contractId,locale}:Props){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const endpoint=`/api/enterprise/${organizationId}/contracts`,mutationEndpoint=endpoint+"?"+new URLSearchParams({ngoOperation:"funding-tranches",contractId});
 const [page,setPage]=useState(1),[search,setSearch]=useState(""),[refreshKey,setRefresh]=useState(0),[busy,setBusy]=useState(false),[choosing,setChoosing]=useState(false),[target,setTarget]=useState<{line:Line;revision:number;status:"LINKED"|"RELEASED"}|null>(null);
 const guard=useRef(false);
 const [linkStatus,setLinkStatus]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState(""),[period,setPeriod]=useState({from:"",to:""});
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"funding-tranches",contractId,view:"bank-credits",page:String(page),search,linkStatus,...(period.from&&period.to?period:{})}),[contractId,page,search,linkStatus,period]);
 function applyPeriod(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!from||!to||from>to){toastError(tr("Période invalide.","Invalid period."));return;}setPeriod({from,to});setPage(1);}
 const result=useProfessionalCollection<Link,Totals>({endpoint,params,refreshKey});
 const money=(amount:string|null|undefined)=>amount==null?"—":amount+" "+(result.extra.currency??"");
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!target||guard.current)return;guard.current=true;setBusy(true);
  const form=new FormData(event.currentTarget);
  try{await professionalMutation(mutationEndpoint,{action:"SET_BANK_CREDIT_LINK",bankStatementLineId:target.line.id,revision:target.revision,status:target.status,justification:String(form.get("justification")||"")},"PATCH");setTarget(null);setChoosing(false);setRefresh(v=>v+1);toastSuccess(tr("Rattachement enregistré.","Attribution saved."));}
  catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to update."));setRefresh(v=>v+1);}
  finally{guard.current=false;setBusy(false);}
 }
 return <div className="grid gap-3">
 {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
 <div className="grid gap-2 sm:grid-cols-3">{[[tr("Crédits attribués","Attributed credits"),result.extra.linkedAmount],[tr("Signalés rapprochés","Marked reconciled"),result.extra.matchedAmount],[tr("Reste contractuel à attribuer","Contract amount not attributed"),result.extra.unattributedContractAmount]].map(([label,value])=><div key={label} className="rounded-xl border border-dtsc-border p-2"><p className="text-xs text-dtsc-muted">{label}</p><p className="font-semibold break-words">{money(value)}</p></div>)}</div>
 {result.extra.bankAnomalyCount>0?<p role="alert" className="text-sm text-amber-600 dark:text-amber-400">{tr("Crédits incohérents : totaux suspendus. Libérez les rattachements concernés après vérification.","Inconsistent credits: totals suspended. Review and release affected attributions.")} ({result.extra.bankAnomalyCount})</p>:null}
 <p className="text-xs text-dtsc-muted">{tr("Contrôlez l’origine et l’absence de doublon d’import avant de rattacher. Une ligne entière est attribuée à une seule convention; une libération conserve son historique dans l’audit. Un crédit libéré peut être réattribué explicitement à une autre convention autorisée.","Check origin and duplicate imports before attribution. A full line is attributed to one agreement; release keeps its audit history. A released credit may be explicitly reassigned to another authorized agreement.")}</p>
 <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher une référence bancaire","Search bank reference")}/>
 <select aria-label={tr("Statut de l’attribution","Attribution status")} value={linkStatus} onChange={e=>{setLinkStatus(e.target.value);setPage(1);}} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Tous les statuts","All statuses")}</option><option value="LINKED">{tr("Attribués","Attributed")}</option><option value="RELEASED">{tr("Libérés","Released")}</option></select>
 <form onSubmit={applyPeriod} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2"><div className="grid min-w-0 gap-2 sm:grid-cols-2"><label className="grid min-w-0 gap-1 text-sm">{tr("Date bancaire de début","Bank date from")}<Input type="date" required value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label><label className="grid min-w-0 gap-1 text-sm">{tr("Date bancaire de fin","Bank date to")}<Input type="date" required value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label></div><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Appliquer","Apply")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>{setFrom("");setTo("");setPeriod({from:"",to:""});setPage(1);}}>{tr("Toutes les dates","All dates")}</Button></div></form>
 <p className="text-xs text-dtsc-muted">{period.from?period.from+" — "+period.to:tr("Toutes les dates","All dates")} · {tr("Total attribué des résultats (toutes pages)","Attributed total of results (all pages)")} : <strong>{money(result.extra.filteredLinkedAmount)}</strong></p>
 {result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(v=>!v);setTarget(null);}}>{tr("Rattacher un crédit importé","Attribute imported credit")}</Button>:null}
 {result.items.map(row=><div key={row.id} className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="font-medium break-words">{row.bankLine.bankStatement.reference} · {row.bankLine.reference??row.bankLine.id}</p><p className="text-sm">{row.bankLine.credit} {row.bankLine.currencyCode} · {row.bankLine.transactionDate.slice(0,10)} · {row.status==="LINKED"?tr("Attribué","Attributed"):tr("Libéré","Released")}</p><p className="text-xs text-dtsc-muted">{row.bankLine.bankStatement.financialAccount.name} · {row.bankLine.reconciliationStatus==="MATCHED"&&row.bankLine.bankStatement.status==="RECONCILED"?tr("Signalé rapproché","Marked reconciled"):tr("Rapprochement non confirmé","Reconciliation not confirmed")}</p><p className="break-words text-xs">{row.justification}</p>{(row.status==="LINKED"?result.canManage:result.canWrite)?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setTarget({line:row.bankLine,revision:row.revision,status:row.status==="LINKED"?"RELEASED":"LINKED"});}}>{row.status==="LINKED"?tr("Libérer","Release"):tr("Réattribuer","Restore")}</Button>:null}</div>)}
 {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucun crédit attribué.","No attributed credits.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
 {choosing&&result.canWrite?<Picker organizationId={organizationId} contractId={contractId} locale={locale} onPick={line=>{setTarget({line,revision:line.attributionRevision,status:"LINKED"});setChoosing(false);}}/>:null}
 {target?<form key={target.line.id+":"+target.revision} onSubmit={save} className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="text-sm font-medium">{target.line.reference??target.line.id} · {target.line.credit} {target.line.currencyCode}</p><label className="grid gap-1 text-sm">{tr("Justification obligatoire","Required justification")}<Input name="justification" required minLength={3} maxLength={2000}/></label><div className="flex gap-2"><Button type="submit" disabled={busy}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Retour","Back")}</Button></div></form>:null}
 </>}
 </div>;
}
function Picker({organizationId,contractId,locale,onPick}:Props&{onPick:(line:Candidate)=>void}){
 const [page,setPage]=useState(1),[search,setSearch]=useState("");
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"funding-tranches",contractId,view:"bank-credit-candidates",page:String(page),search}),[contractId,page,search]);
 const result=useProfessionalCollection<Candidate>({endpoint:`/api/enterprise/${organizationId}/contracts`,params});
 return <div className="grid gap-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="en"?"Search imported credits":"Rechercher les crédits importés"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.length?result.items.map(line=><Button key={line.id} type="button" variant="outline" onClick={()=>onPick(line)}>{line.bankStatement.reference} · {line.reference??line.id} · {line.credit} {line.currencyCode}{line.previouslyReleased?(locale==="en"?" · Previously released":" · Déjà libéré"):""}</Button>):<p className="text-xs text-dtsc-muted">{locale==="en"?"No eligible bank credit. Import the statement first.":"Aucun crédit admissible. Importez d’abord le relevé bancaire."}</p>}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></div>;
}
