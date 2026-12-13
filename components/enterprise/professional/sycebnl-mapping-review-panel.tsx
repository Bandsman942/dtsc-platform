"use client";
import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {buildSycebnlAccountReviewCsv,getSycebnlMappingReviewSummary} from "@/lib/enterprise/accounting/sycebnl-core-mapping-candidates";
export function SycebnlMappingReviewPanel({locale}:{locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [open,setOpen]=useState(false),[query,setQuery]=useState(""),[mode,setMode]=useState<"core"|"guide">("core");
 const [page,setPage]=useState(1);
 const summary=useMemo(()=>getSycebnlMappingReviewSummary(),[]);
 const rows=mode==="core"?summary.core.map(row=>({code:row.code,semantic:row.key,label:locale==="fr"?row.labelFr:row.labelEn,page:row.referencePage,detail:row.type+" · "+row.normalBalance,context:row.scope==="CONTEXT_REQUIRED"})):summary.guide.map(row=>({code:row.accountCode,semantic:row.semantic,label:row.labelFr,page:row.referencePage,detail:tr("Guide p. ","Guide p. ")+row.guidePages.join(", "),context:row.requiresSubaccountReview}));
 const search=query.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 const filtered=rows.filter(row=>[row.code,row.semantic,row.label].some(value=>value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").includes(search)));
 const pageCount=Math.max(1,Math.ceil(filtered.length/20)),currentPage=Math.min(page,pageCount);
 const download=()=>{
  const url=URL.createObjectURL(new Blob([buildSycebnlAccountReviewCsv()],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="sycebnl-reference-review-not-postable.csv";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 return <section className="mb-4 grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{tr("Qualification des correspondances ERP","ERP mapping review")}</h3><Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Consulter","Browse")}</Button></div>
  <p className="text-xs text-dtsc-muted">{tr("Correspondances proposées, non approuvées. Les comptes génériques du moteur ne doivent pas être utilisés pour transformer les dons, cotisations ou distributions en ventes.","Proposed mappings, not approved. Generic engine accounts must not turn donations, dues or distributions into sales.")}</p>
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[[tr("ERP commun","Common ERP"),summary.core.length],[tr("Cas du guide","Guide mappings"),summary.guide.length],[tr("Clés requises proposées","Required keys proposed"),summary.candidateRequiredCount+"/"+summary.requiredCount],[tr("Approuvées","Approved"),summary.approvedCount]].map(([label,value])=><div key={label} className="rounded-lg border border-dtsc-border p-2"><p className="break-words text-xs">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}</div>
  {open?<><div className="flex flex-wrap gap-2"><Button type="button" variant={mode==="core"?"default":"outline"} aria-pressed={mode==="core"} onClick={()=>{setMode("core");setPage(1);}}>{tr("ERP commun","Common ERP")}</Button><Button type="button" variant={mode==="guide"?"default":"outline"} aria-pressed={mode==="guide"} onClick={()=>{setMode("guide");setPage(1);}}>{tr("Guide OHADA","OHADA guide")}</Button></div>
  <Input aria-label={tr("Rechercher une correspondance","Search mappings")} value={query} maxLength={120} onChange={e=>{setQuery(e.target.value);setPage(1);}}/>
  {filtered.slice((currentPage-1)*20,currentPage*20).map(row=><div key={row.semantic+"|"+row.code} className="grid min-w-0 gap-1 rounded-lg border border-dtsc-border p-2 text-xs"><p className="break-words font-medium">{row.code} · {row.label}</p><p className="break-words text-dtsc-muted">{row.semantic} · JO p. {row.page} · {row.detail}</p>{row.context?<p className="text-amber-600 dark:text-amber-400">{tr("Contexte ou subdivision à valider","Context or subaccount to validate")}</p>:null}</div>)}
  {!filtered.length?<p className="text-xs">{tr("Aucun résultat","No results")}</p>:null}
  <div className="flex flex-wrap items-center justify-between gap-2"><Button type="button" variant="outline" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>{tr("Précédent","Previous")}</Button><span className="text-xs">{currentPage}/{pageCount} · {filtered.length}</span><Button type="button" variant="outline" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)}>{tr("Suivant","Next")}</Button></div>
  <details><summary className="text-sm">{tr("Clés obligatoires sans proposition","Required keys without proposal")} ({summary.missingRequiredKeys.length})</summary><p className="break-words text-xs text-dtsc-muted">{summary.missingRequiredKeys.join(" · ")}</p></details>
  <Button type="button" variant="outline" onClick={download}>{tr("Exporter la grille complète de revue (CSV)","Export full review worksheet (CSV)")}</Button>
  <p className="text-xs text-dtsc-muted">{tr("CSV UTF-8, toutes les lignes candidates, indépendamment des filtres, sans données client. Traductions EN de travail. Aucun fichier importable comme plan actif.","UTF-8 CSV, all candidate rows regardless of filters, no customer data. Working English translations. Not an active chart import.")}</p></>:null}
 </section>;
}
