"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Props={organizationId:string;contractId:string;locale:"fr"|"en"};
type Decision="APPROVE"|"REJECT"|"WITHDRAW"|"CANCEL"|"LINK_EVIDENCE"|"REOPEN";
type Row={id:string;reference:string;amount:string;currencyCode:string;status:string;revision:number;justification:string;lastDecisionReason:string|null;createdAt:string;approvedAt:string|null;evidenceValid:boolean|null;evidenceReference:string|null;canApprove:boolean;canReject:boolean;canWithdraw:boolean;canCancel:boolean;canLink:boolean;canReopen:boolean};
type Totals={currency:string|null;comparable:boolean;reserved:string|null;remaining:string|null};
type Evidence={id:string;bankLine:{reference:string|null;transactionDate:string;debit:string;currencyCode:string;bankStatement:{reference:string}}};
export function NgoReturnRequestsPanel({organizationId,contractId,locale}:Props){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const endpoint=`/api/enterprise/${organizationId}/contracts`,base={ngoOperation:"funding-tranches",contractId};
 const [open,setOpen]=useState(false);
 return <section className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3"><h4 className="font-semibold">{tr("Demandes et autorisations de restitution","Return requests and authorizations")}</h4><p className="text-xs text-dtsc-muted">{tr("Décision indépendante, puis rapprochement documentaire d’un débit bancaire existant. Aucun ordre de paiement ni solde de fonds disponible n’est créé.","Independent decision followed by documentary matching of an existing bank debit. No payment order or available fund balance is created.")}</p><Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Ouvrir le registre","Open register")}</Button>{open?<Register key={contractId} endpoint={endpoint} base={base} locale={locale}/>:null}</section>;
}
function Register({endpoint,base,locale}:{endpoint:string;base:{ngoOperation:string;contractId:string};locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [page,setPage]=useState(1),[search,setSearch]=useState(""),[status,setStatus]=useState(""),[refresh,setRefresh]=useState(0),[busy,setBusy]=useState(false),[creating,setCreating]=useState(false);
 const [target,setTarget]=useState<{row:Row;decision:Decision;evidence:Evidence|null}|null>(null);
 const guard=useRef(false),requestKey=useRef("");
 const params=useMemo(()=>new URLSearchParams({...base,view:"return-requests",page:String(page),search,requestStatus:status}),[base.contractId,page,search,status]);
 const result=useProfessionalCollection<Row,Totals>({endpoint,params,refreshKey:refresh});
 const statusLabel=(v:string)=>( {PENDING:tr("À décider","Awaiting decision"),APPROVED:tr("Autorisée — preuve attendue","Authorized — awaiting evidence"),REJECTED:tr("Refusée","Rejected"),WITHDRAWN:tr("Retirée","Withdrawn"),CANCELLED:tr("Annulée","Cancelled"),EVIDENCE_LINKED:tr("Preuve rattachée","Evidence linked")} as Record<string,string>)[v]??tr("Statut inconnu","Unknown status");
 const decisionLabel=(v:Decision)=>({APPROVE:tr("Autoriser","Authorize"),REJECT:tr("Refuser","Reject"),WITHDRAW:tr("Retirer","Withdraw"),CANCEL:tr("Annuler l’autorisation","Cancel authorization"),LINK_EVIDENCE:tr("Rattacher la preuve","Link evidence"),REOPEN:tr("Rouvrir pour correction","Reopen for correction")}[v]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(guard.current||result.loading||!result.canManage)return;
  const data=new FormData(event.currentTarget);
  if(target?.decision==="LINK_EVIDENCE"&&!target.evidence)return;
  guard.current=true;setBusy(true);
  try{
   const body=target?{action:"DECIDE_NGO_RETURN",id:target.row.id,revision:target.row.revision,decision:target.decision,reason:String(data.get("reason")??""),bankReturnLinkId:target.evidence?.id??null}:{action:"REQUEST_NGO_RETURN",amount:String(data.get("amount")??""),justification:String(data.get("reason")??""),idempotencyKey:requestKey.current};
   await professionalMutation(endpoint+"?"+new URLSearchParams(base),body,"PATCH");
   setCreating(false);setTarget(null);setPage(1);toastSuccess(tr("Décision enregistrée.","Decision saved."));
  }catch(e){toastError(e instanceof Error?e.message:tr("Opération impossible.","Operation failed."));}
  finally{guard.current=false;setBusy(false);setRefresh(v=>v+1);}
 }
 return <div className="grid min-w-0 gap-2">{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
 <div className="grid grid-cols-2 gap-2">{[[tr("Demandes en attente de décision ou de preuve","Pending or approved requests"),result.extra.reserved],[tr("Plafond documentaire restant","Remaining documentary ceiling"),result.extra.remaining]].map(([label,value])=><div key={label} className="rounded-lg border border-dtsc-border p-2"><p className="text-xs text-dtsc-muted">{label}</p><p className="font-semibold break-all tabular-nums">{value??"—"} {result.extra.currency??""}</p></div>)}</div>
 <p className="text-xs text-dtsc-muted">{tr("Plafond prudent = crédits rapprochés attribués moins restitutions attribuées et demandes ouvertes. Un débit déjà attribué mais pas encore lié à sa demande peut réduire temporairement le plafond. Ce n’est pas une disponibilité de trésorerie.","Conservative ceiling = attributed reconciled credits minus attributed returns and open requests. A debit already attributed but not yet linked to its request can temporarily reduce the ceiling. This is not available cash.")}</p>
 {!result.extra.comparable?<p role="alert" className="text-xs text-amber-700 dark:text-amber-400">{tr("Sources incohérentes : régularisation nécessaire.","Inconsistent sources: correction required.")}</p>:null}
 <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Référence de demande","Request reference")}/>
 <select aria-label={tr("Statut","Status")} value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface p-2"><option value="">{tr("Tous les statuts","All statuses")}</option>{["PENDING","APPROVED","EVIDENCE_LINKED","REJECTED","WITHDRAWN","CANCELLED"].map(v=><option key={v} value={v}>{statusLabel(v)}</option>)}</select>
 {result.canWrite?<Button type="button" disabled={busy} onClick={()=>{requestKey.current=crypto.randomUUID();setCreating(true);setTarget(null);}}>{tr("Nouvelle demande","New request")}</Button>:null}
 {result.items.map(row=><article key={row.id} className="grid min-w-0 gap-1 rounded-lg border border-dtsc-border p-2"><p className="break-words font-medium text-sm">{row.reference} · {row.amount} {row.currencyCode}</p><p className="text-xs">{statusLabel(row.status)} · {row.createdAt.slice(0,10)}</p><p className="text-xs break-words">{row.justification}</p>{row.lastDecisionReason?<p className="text-xs break-words text-dtsc-muted">{tr("Dernière décision","Last decision")}: {row.lastDecisionReason}</p>:null}{row.evidenceValid!==null?<p role={row.evidenceValid?"status":"alert"} className={row.evidenceValid?"text-xs text-emerald-700 dark:text-emerald-400":"text-xs text-amber-700 dark:text-amber-400"}>{row.evidenceValid?tr("Preuve concordante","Consistent evidence"):tr("Preuve devenue incohérente — rouvrez la demande","Evidence is no longer consistent — reopen request")} · {row.evidenceReference}</p>:null}<div className="flex flex-wrap gap-2">{([["APPROVE",row.canApprove],["REJECT",row.canReject],["WITHDRAW",row.canWithdraw],["CANCEL",row.canCancel],["LINK_EVIDENCE",row.canLink],["REOPEN",row.canReopen]] as [Decision,boolean][]).filter(([,allowed])=>allowed).map(([decision])=><Button key={decision} type="button" variant="outline" disabled={busy} onClick={()=>{setCreating(false);setTarget({row,decision,evidence:null});}}>{decisionLabel(decision)}</Button>)}</div></article>)}
 {!result.items.length?<p className="text-xs text-dtsc-muted">{tr("Aucune demande.","No requests.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
 {(creating||target)&&result.canManage?<form onSubmit={submit} key={target?target.row.id+":"+target.decision:"new"} className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3"><p className="font-semibold text-sm">{target?decisionLabel(target.decision):tr("Demander une restitution","Request a return")}</p>{creating?<label className="grid gap-1 text-sm">{tr("Montant (obligatoire)","Amount (required)")} · {result.extra.currency}<Input name="amount" type="number" min="0.000001" step="0.000001" required/></label>:null}
 {target?.decision==="LINK_EVIDENCE"?<>{target.evidence?<p className="text-xs">{target.evidence.bankLine.reference??target.evidence.bankLine.bankStatement.reference} · {target.evidence.bankLine.debit} {target.evidence.bankLine.currencyCode}</p>:<EvidencePicker endpoint={endpoint} base={base} requestId={target.row.id} locale={locale} refresh={refresh} onPick={e=>setTarget(current=>current?{...current,evidence:e}:null)}/>}</>:null}
 <label className="grid gap-1 text-sm">{tr("Motif et référence justificative (obligatoire)","Reason and evidence reference (required)")}<Input name="reason" required minLength={5} maxLength={1000}/></label><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy||target?.decision==="LINK_EVIDENCE"&&!target.evidence}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>{setCreating(false);setTarget(null);}}>{tr("Retour","Back")}</Button></div></form>:null}</>}</div>;
}
function EvidencePicker({endpoint,base,requestId,locale,refresh,onPick}:{endpoint:string;base:{ngoOperation:string;contractId:string};requestId:string;locale:"fr"|"en";refresh:number;onPick:(e:Evidence)=>void}){
 const [page,setPage]=useState(1),[search,setSearch]=useState("");
 const params=useMemo(()=>new URLSearchParams({...base,view:"return-request-evidence",requestId,page:String(page),search}),[base.contractId,requestId,page,search]);
 const result=useProfessionalCollection<Evidence>({endpoint,params,refreshKey:refresh});
 return <div className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="fr"?"Référence du débit attribué":"Attributed debit reference"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>{result.items.map(row=><Button key={row.id} type="button" variant="outline" onClick={()=>onPick(row)}>{row.bankLine.reference??row.bankLine.bankStatement.reference} · {row.bankLine.debit} {row.bankLine.currencyCode}</Button>)}{!result.items.length?<p className="text-xs text-dtsc-muted">{locale==="fr"?"Aucun débit attribué concordant. Attribuez d’abord le débit rapproché dans le registre des preuves ci-dessous.":"No matching attributed debit. First attribute the reconciled debit in the evidence register below."}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></>}</div>;
}
