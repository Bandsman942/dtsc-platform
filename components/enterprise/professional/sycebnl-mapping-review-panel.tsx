"use client";
import {useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {getSycebnlPublishedReviewBaseline,getSycebnlPublishedEventCoverage,prepareSycebnlTemplateReview,buildReviewedSycebnlDraft} from "@/lib/enterprise/accounting/sycebnl-template-review";
import {Input} from "@/components/ui/input";
import {buildSycebnlAccountReviewCsv,buildSycebnlPostingEventReviewCsv,buildSycebnlSemanticReviewCsv,getSycebnlMappingReviewSummary} from "@/lib/enterprise/accounting/sycebnl-core-mapping-candidates";
export function SycebnlMappingReviewPanel({locale}:{locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [open,setOpen]=useState(false),[query,setQuery]=useState(""),[mode,setMode]=useState<"core"|"guide">("core");
 const [page,setPage]=useState(1);
 const [reviewDraft,setReviewDraft]=useState<ReturnType<typeof buildReviewedSycebnlDraft>|null>(null),[reviewError,setReviewError]=useState(""),[reviewBusy,setReviewBusy]=useState(false);
 const reviewSequence=useRef(0);
 const summary=useMemo(()=>getSycebnlMappingReviewSummary(),[]);
 const baseline=useMemo(()=>getSycebnlPublishedReviewBaseline(),[]);
 const publishedEvents=useMemo(()=>getSycebnlPublishedEventCoverage(),[]);
 const rows=mode==="core"?summary.core.map(row=>({code:row.code,semantic:row.key,label:locale==="fr"?row.labelFr:row.labelEn,page:row.referencePage,detail:row.type+" · "+row.normalBalance,context:row.scope==="CONTEXT_REQUIRED"})):summary.guide.map(row=>({code:row.accountCode,semantic:row.semantic,label:row.labelFr,page:row.referencePage,detail:tr("Guide p. ","Guide p. ")+row.guidePages.join(", "),context:row.requiresSubaccountReview}));
 const search=query.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 const filtered=rows.filter(row=>[row.code,row.semantic,row.label].some(value=>value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").includes(search)));
 const pageCount=Math.max(1,Math.ceil(filtered.length/20)),currentPage=Math.min(page,pageCount);
 async function inspectReview(file:File|undefined){
  const sequence=++reviewSequence.current;
  setReviewDraft(null);setReviewError("");setReviewBusy(false);
  if(!file)return;
  if(file.size>4*1024*1024||!file.name.toLowerCase().endsWith(".json")){setReviewError(tr("Sélectionnez un JSON de 4 Mio maximum.","Choose a JSON file of at most 4 MiB."));return;}
  setReviewBusy(true);
  try{
   const raw=JSON.parse(await file.text());
   const built=buildReviewedSycebnlDraft(raw);
   if(reviewSequence.current===sequence)setReviewDraft(built);
  }catch(error){
   if(reviewSequence.current===sequence){
    const code=error instanceof Error?error.message.match(/^SYCEBNL_[A-Z0-9_]+(?::[A-Za-z0-9_,.-]+){0,2}$/)?.[0]:null;
    setReviewError(tr("Dossier incomplet ou incohérent. Vérifiez les décisions, la version et les justificatifs.","Incomplete or inconsistent packet. Check decisions, version and evidence.")+(code?" ("+code.slice(0,240)+")":""));
   }
  }finally{if(reviewSequence.current===sequence)setReviewBusy(false);}
 }
 const download=(content:string,filename:string,mime="text/csv;charset=utf-8")=>{
  const url=URL.createObjectURL(new Blob([content],{type:mime}));
  const a=document.createElement("a");
  a.href=url;
  a.download=filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 return <section className="mb-4 grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{tr("Qualification des correspondances ERP","ERP mapping review")}</h3><Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Consulter","Browse")}</Button></div>
  <p className="text-xs text-dtsc-muted">{tr("Correspondances proposées, non approuvées. Les comptes génériques du moteur ne doivent pas être utilisés pour transformer les dons, cotisations ou distributions en ventes.","Proposed mappings, not approved. Generic engine accounts must not turn donations, dues or distributions into sales.")}</p>
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[[tr("Clés ERP documentées","Documented ERP keys"),summary.documentedKeyCount+"/"+summary.totalKeyCount],[tr("Cas du guide","Guide mappings"),summary.guide.length],[tr("Clés requises proposées","Required keys proposed"),summary.candidateRequiredCount+"/"+summary.requiredCount],[tr("Approuvées","Approved"),summary.approvedCount]].map(([label,value])=><div key={label} className="rounded-lg border border-dtsc-border p-2"><p className="break-words text-xs">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}</div>
  <div className="grid gap-2 rounded-lg border border-dtsc-border p-2">
   <p className="text-sm font-medium">{tr("Couverture du plan de base publié","Published starter coverage")} · {baseline.reference}</p>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[
    [tr("Lignes du référentiel incluses","Reference rows included"),baseline.coverage.publishedAccounts+"/"+baseline.coverage.referenceRows],
    [tr("Comptes directement imputables","Direct posting accounts"),baseline.coverage.publishedDirectPostingAccounts],
    [tr("Clés du plan publié","Published chart keys"),baseline.coverage.publishedMappings+"/"+baseline.coverage.semanticKeys],
    [tr("Correspondances états financiers","Statement mappings"),baseline.coverage.statementMappings]
   ].map(([label,value])=><div key={label} className="rounded border border-dtsc-border p-2"><p className="break-words text-xs">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}</div>
   <p className="text-xs text-amber-600 dark:text-amber-400">{tr("Couverture documentaire du plan de base, pas qualification du nouveau plan ni activation automatique des événements ERP. La classe 9 reste à traiter séparément.","Starter chart coverage, not qualification of the new chart or automatic ERP event activation. Class 9 must remain separate.")}</p>
  </div>
  <div className="grid gap-2 rounded-lg border border-dtsc-border p-2">
   <p className="text-sm font-medium">{tr("Couverture des dépendances du plan publié","Published chart dependency coverage")}</p>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[
    [tr("Clés déclarées toutes présentes","All declared keys present"),publishedEvents.filter(row=>row.status==="DECLARED_KEYS_MAPPED").length],
    [tr("Clés manquantes","Missing keys"),publishedEvents.filter(row=>row.status==="MISSING_MAPPINGS").length],
    [tr("Sans dépendances déclarées","No declared dependencies"),publishedEvents.filter(row=>row.status==="NO_DECLARED_KEYS").length]
   ].map(([label,value])=><div key={label} className="rounded border border-dtsc-border p-2"><p className="break-words text-xs">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}</div>
   <p className="text-xs text-dtsc-muted">{tr("Aucun événement automatique n’est qualifié par ce calcul. Les écritures sur pièces déjà autorisées restent distinctes.","This calculation qualifies no automatic event. Previously authorized documented entries remain separate.")}</p>
   {open?<details><summary className="text-xs">{tr("Détail des dépendances manquantes","Missing dependency details")}</summary><div className="max-h-64 overflow-y-auto grid gap-1">{publishedEvents.filter(row=>row.status!=="DECLARED_KEYS_MAPPED").map(row=><div key={row.event} className="rounded border border-dtsc-border p-2 text-xs"><p className="break-words font-medium">{row.event}</p><p className="break-words">{row.missingKeys.length?row.missingKeys.join(" · "):tr("Audit du moteur nécessaire","Builder audit required")}</p></div>)}</div></details>:null}
  </div>
  {open?<><div className="flex flex-wrap gap-2"><Button type="button" variant={mode==="core"?"default":"outline"} aria-pressed={mode==="core"} onClick={()=>{setMode("core");setPage(1);}}>{tr("ERP commun","Common ERP")}</Button><Button type="button" variant={mode==="guide"?"default":"outline"} aria-pressed={mode==="guide"} onClick={()=>{setMode("guide");setPage(1);}}>{tr("Guide OHADA","OHADA guide")}</Button></div>
  <Input aria-label={tr("Rechercher une correspondance","Search mappings")} value={query} maxLength={120} onChange={e=>{setQuery(e.target.value);setPage(1);}}/>
  {filtered.slice((currentPage-1)*20,currentPage*20).map(row=><div key={row.semantic+"|"+row.code} className="grid min-w-0 gap-1 rounded-lg border border-dtsc-border p-2 text-xs"><p className="break-words font-medium">{row.code} · {row.label}</p><p className="break-words text-dtsc-muted">{row.semantic} · JO p. {row.page} · {row.detail}</p>{row.context?<p className="text-amber-600 dark:text-amber-400">{tr("Contexte ou subdivision à valider","Context or subaccount to validate")}</p>:null}</div>)}
  {!filtered.length?<p className="text-xs">{tr("Aucun résultat","No results")}</p>:null}
  <div className="flex flex-wrap items-center justify-between gap-2"><Button type="button" variant="outline" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>{tr("Précédent","Previous")}</Button><span className="text-xs">{currentPage}/{pageCount} · {filtered.length}</span><Button type="button" variant="outline" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)}>{tr("Suivant","Next")}</Button></div>
  <details>
   <summary className="text-sm">{tr("Correspondances à déterminer selon le contexte","Mappings requiring a contextual decision")} ({summary.pendingPolicies.length})</summary>
   <div className="mt-2 grid gap-2">{summary.pendingPolicies.map(row=>(
    <div key={row.key} className="grid gap-1 rounded-lg border border-dtsc-border p-2 text-xs">
     <p className="font-medium">{tr(row.labelFr,row.labelEn)}</p>
     <p>{tr(row.fr,row.en)}</p>
     {row.requiredForPosting?<p className="text-amber-600 dark:text-amber-400">{tr("Clé requise pour la comptabilisation","Key required for posting")}</p>:null}
     {row.accounts.length>0?<ul className="grid gap-1 text-dtsc-muted">{row.accounts.map(account=>(
      <li key={account.code}>{account.code} · {account.labelFr} ({tr("JO p.","Official Gazette p.")} {account.pdfPage})</li>
     ))}</ul>:null}
    </div>
   ))}</div>
  </details>
  <details className="grid gap-2 rounded-lg border border-dtsc-border p-2"><summary className="text-sm font-medium">{tr("Dépendances des événements ERP","ERP event dependencies")} ({summary.eventReview.length})</summary><p className="text-xs text-dtsc-muted">{tr("Analyse des clés déclarées dans le registre canonique. Elle ne couvre pas toutes les branches d'exécution et ne qualifie aucun événement.","Analysis of keys declared by the canonical registry. It does not cover every runtime branch or qualify any event.")}</p><div className="max-h-80 overflow-y-auto grid gap-1">{summary.eventReview.map(row=><div key={row.event} className="rounded border border-dtsc-border p-2 text-xs"><p className="break-words font-medium">{row.event}</p><p className="break-words text-dtsc-muted">{row.requiredKeys.join(" · ")}</p><p className="break-words text-amber-600 dark:text-amber-400">{row.missingKeys.length?tr("Propositions manquantes : ","Missing proposals: ")+row.missingKeys.join(" · "):tr("Clés recensées proposées, revue nécessaire","Listed keys proposed, review required")}</p></div>)}</div><p className="text-sm font-medium">{tr("Événements sans clés déclarées dans le registre","Events without declared registry keys")} ({summary.eventsWithoutDeclaredKeys.length})</p><p className="break-words text-xs text-dtsc-muted">{summary.eventsWithoutDeclaredKeys.join(" · ")}</p><p className="text-xs text-amber-600 dark:text-amber-400">{tr("Non évalués : audit des builders requis.","Not assessed: builder audit required.")}</p><Button type="button" variant="outline" onClick={()=>download(buildSycebnlPostingEventReviewCsv(),"sycebnl-event-review-not-postable.csv")}>{tr("Exporter les dépendances (CSV)","Export dependencies (CSV)")}</Button></details>
  <Button type="button" variant="outline" onClick={()=>download(buildSycebnlSemanticReviewCsv(),"sycebnl-erp-mapping-review.csv")}>{tr("Exporter toutes les correspondances ERP (CSV)","Export all ERP mappings (CSV)")}</Button>
  <Button type="button" variant="outline" onClick={()=>download(buildSycebnlAccountReviewCsv(),"sycebnl-reference-review-not-postable.csv")}>{tr("Exporter la grille complète des comptes (CSV)","Export full account review worksheet (CSV)")}</Button>
  <Button type="button" variant="outline" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(prepareSycebnlTemplateReview(),null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="sycebnl-template-review-input.json";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>{tr("Exporter le dossier complet de qualification du plan (JSON)","Export complete chart qualification dossier (JSON)")}</Button>
  <p className="text-xs text-dtsc-muted">{tr("Le dossier reprend chaque compte, chaque clé, chaque événement et les correspondances du plan de base à titre de comparaison. Le générateur compare les références déclarées et contrôle la structure ; il ne vérifie pas indépendamment l’authenticité des pièces.","The dossier contains every account, key and event, and the starter chart mappings for comparison. The builder compares declared references and checks structure; it does not independently authenticate evidence.")}</p>
  <section className="grid gap-2 rounded-lg border border-dtsc-border p-3">
   <h4 className="font-medium text-sm">{tr("Contrôler un dossier de revue complété","Check a completed review packet")}</h4>
   <p className="text-xs text-dtsc-muted">{tr("Le fichier reste dans votre navigateur. Ce contrôle ne modifie aucun plan et ne constitue pas un visa comptable.","The file stays in your browser. This check changes no chart and is not accounting approval.")}</p>
   <label className="grid gap-1 text-sm">{tr("Dossier JSON complété (4 Mio maximum)","Completed JSON packet (4 MiB maximum)")}<Input type="file" accept=".json,application/json" disabled={reviewBusy} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";void inspectReview(file);}}/></label>
   {reviewBusy?<p role="status" className="text-xs">{tr("Contrôle en cours…","Checking…")}</p>:null}
   {reviewError?<p role="alert" className="break-words text-xs text-amber-600 dark:text-amber-400">{reviewError}</p>:null}
   {reviewDraft?<div className="grid gap-2 rounded border border-dtsc-border p-2">
    <p role="status" className="text-sm font-medium">{tr("Brouillon structurel — non publiable","Structural draft — not publishable")} · {reviewDraft.template.version}</p>
    <p className="text-xs">{tr("Comptes de grand livre","Ledger accounts")}: {reviewDraft.review.ledgerAccounts} · {tr("Comptes séparés","Separate accounts")}: {reviewDraft.review.separateAccounts.length}</p>
    <p className="text-xs">{tr("Correspondances sémantiques","Semantic mappings")}: {reviewDraft.template.semanticMappings.length} · {tr("Comptes directs sans rubrique simple","Direct accounts without a simple statement line")}: {reviewDraft.review.statementCoverage.unmappedDirectAccountCodes.length}</p>
    <p className="text-xs text-amber-600 dark:text-amber-400">{tr("Aucune qualification réglementaire, publication ou comptabilisation automatique.","No regulatory qualification, publication or automatic posting.")}</p>
    <Button type="button" variant="outline" onClick={()=>download(JSON.stringify(reviewDraft,null,2),"sycebnl-structural-draft-not-postable.json","application/json")}>{tr("Télécharger le brouillon non activable","Download non-activatable draft")}</Button>
   </div>:null}
  </section>
  <p className="text-xs text-dtsc-muted">{tr("CSV UTF-8, toutes les lignes candidates, indépendamment des filtres, sans données client. Traductions EN de travail. Aucun fichier importable comme plan actif.","UTF-8 CSV, all candidate rows regardless of filters, no customer data. Working English translations. Not an active chart import.")}</p></>:null}
 </section>;
}
