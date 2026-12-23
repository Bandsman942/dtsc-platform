"use client";
import {useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {ProfessionalSearch} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import type {getSycebnlProjectLedgerReview} from "@/lib/enterprise/accounting/sycebnl-project-ledger-review";
type Review=Awaited<ReturnType<typeof getSycebnlProjectLedgerReview>>;
const cell=(value:unknown)=>{const raw=String(value??"");return '"'+(/^[\s]*[=+\-@]|^[\t\r\n]/.test(raw)?"'"+raw:raw).replace(/"/g,'""')+'"';};
const money=(value:string)=>/^-?\d+\.\d{6}$/.test(value)?'"'+value+'"':cell(value);
export function SycebnlProjectLedgerReviewPanel({endpoint,reviewId,locale}:{endpoint:string;reviewId:string;locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [data,setData]=useState<Review|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[page,setPage]=useState(1),[search,setSearch]=useState(""),[scope,setScope]=useState("");
 const guard=useRef(false);
 const scopeLabel=(value:string)=>value==="PROJECT"?tr("Projet renseigné","Linked project"):value==="UNASSIGNED"?tr("Sans projet","No project"):tr("Projet introuvable dans l’entreprise","Project unresolved in organization");
 const filtered=useMemo(()=>data?.rows.filter(row=>(!scope||row.scope===scope)&&[row.projectReference,row.sourceCode,row.targetCode,row.targetLabelFr,row.currency].some(v=>v?.toLowerCase().includes(search.trim().toLowerCase())))??[],[data,scope,search]);
 const pages=Math.max(1,Math.ceil(filtered.length/20)),current=Math.min(page,pages);
 async function load(){
  if(guard.current)return;guard.current=true;setBusy(true);setError("");setData(null);setPage(1);
  try{
   const response=await fetch(endpoint+"?"+new URLSearchParams({sycebnlMigrationReviews:"1",reviewId,projectLedger:"1"}),{cache:"no-store"});
   if(!response.ok){const body=await response.json().catch(()=>null);throw Error(body?.error==="SYCEBNL_LEDGER_REVIEW_LIMIT"?tr("Périmètre trop volumineux : aucune troncature.","Scope too large: no truncated result."):tr("Revue indisponible : vérifiez le dossier et les permissions.","Review unavailable: check the dossier and permissions."));}
   const body=await response.json() as Review;if(body.kind!=="PROJECT_LEDGER_WORKING_REVIEW"||body.reviewId!==reviewId)throw Error(tr("Réponse inattendue.","Unexpected response."));setData(body);
  }catch(e){setError(e instanceof Error?e.message:tr("Revue indisponible.","Review unavailable."));}
  finally{guard.current=false;setBusy(false);}
 }
 function download(){
  if(!data)return;
  const headers=["period_start","period_end","source_fingerprint","scope","project_reference_current","source_account","proposed_account","currency","opening","debit","credit","closing","period_lines","regulatory","postable"];
  const lines=data.rows.map(row=>[...[data.dateFrom,data.dateTo,data.sourceFingerprint,row.scope,row.projectReference,row.sourceCode,row.targetCode,row.currency].map(cell),...[row.opening,row.debit,row.credit,row.closing].map(money),cell(row.periodLines),cell(false),cell(false)].join(";"));
  const url=URL.createObjectURL(new Blob(["\uFEFF"+headers.map(cell).join(";")+"\r\n"+lines.join("\r\n")+"\r\n"],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="sycebnl-project-ledger-working-review.csv";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-2">
  <h4 className="font-semibold">{tr("Ventilation comptable historique par projet","Historical accounting breakdown by project")}</h4>
  <p className="text-xs text-dtsc-muted">{tr("Revue analytique des dimensions réellement enregistrées sur les lignes comptables, avec les reclassements proposés du dossier. Les références de projets sont actuelles. Les lignes non rattachées ou non résolues restent séparées; aucun fonds ni solde n’est ventilé artificiellement. Un projet n’a pas nécessairement un grand livre équilibré. Ce n’est pas un état réglementaire de projet.","Analytical review of actual journal-line dimensions using the dossier’s proposed reclassifications. Project references are current. Unassigned or unresolved lines stay separate; no artificial allocation of funds or balances. A project does not necessarily have a balanced ledger. This is not a statutory project statement.")}</p>
  <Button type="button" variant="outline" disabled={busy} onClick={()=>void load()}>{busy?tr("Chargement…","Loading…"):data?tr("Actualiser la revue","Refresh review"):tr("Analyser les projets","Review projects")}</Button>
  {error?<p role="alert" className="text-xs text-amber-700 dark:text-amber-400">{error}</p>:null}
  {data?<><p className="text-xs">{data.dateFrom} — {data.dateTo} · {data.rows.length} {tr("positions","positions")}</p>
  <p className="text-xs text-amber-700 dark:text-amber-400">{tr("Positions sans proposition","Positions without proposal")}: {data.missingMappingRows} · {tr("Projet non résolu","Unresolved project")}: {data.unresolvedProjectRows}</p>
  {data.reconciliations.map(row=><div key={row.currency} className="rounded-lg border border-dtsc-border p-2 text-xs"><p className="font-medium">{row.currency} · {tr("Totaux rapprochés avec le grand livre","Totals reconciled with ledger")}</p><p className="break-all tabular-nums">O {row.opening} · D {row.debit} · C {row.credit} · S {row.closing}</p></div>)}
  <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Projet, compte ou devise","Project, account or currency")}/>
  <select aria-label={tr("Rattachement","Assignment")} value={scope} onChange={e=>{setScope(e.target.value);setPage(1);}} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface p-2"><option value="">{tr("Tous les rattachements","All assignments")}</option>{["PROJECT","UNASSIGNED","UNRESOLVED"].map(v=><option key={v} value={v}>{scopeLabel(v)}</option>)}</select>
  {filtered.slice((current-1)*20,current*20).map((row,index)=><div key={current+":"+index} className="grid min-w-0 gap-1 rounded-lg border border-dtsc-border p-2 text-xs"><p className="break-words font-medium">{row.projectReference??scopeLabel(row.scope)} · {row.currency}</p><p className="break-words">{tr("Compte source","Source account")} {row.sourceCode} → {row.targetCode?row.targetCode+" · "+row.targetLabelFr:tr("Sans proposition","No proposal")}</p><p className="break-all tabular-nums">O {row.opening} · D {row.debit} · C {row.credit} · S {row.closing}</p></div>)}
  {!filtered.length?<p className="text-xs text-dtsc-muted">{tr("Aucune position dans ce filtre.","No positions in this filter.")}</p>:null}
  <ProfessionalPager pagination={{page:current,pageSize:20,total:filtered.length,pageCount:pages}} onPageChange={setPage} locale={locale}/><Button type="button" variant="outline" onClick={download}>{tr("Exporter toute la revue CSV","Export full review CSV")}</Button></>:null}
 </section>;
}
