"use client";
import {NgoTargetProgressSummaryPanel} from "@/components/enterprise/professional/ngo-target-progress-summary";
import type {NgoTargetProgressSummary} from "@/lib/enterprise/ngo/project-indicators";
import {NgoFundingPortfolioSummaryPanel} from "@/components/enterprise/professional/ngo-funding-portfolio-summary";
import type {NgoFundingPortfolioSummary} from "@/lib/enterprise/ngo/funding-portfolio-summary";
import {NgoBudgetExecutionSummaryPanel} from "@/components/enterprise/professional/ngo-budget-execution-summary";
import type {NgoBudgetExecutionSummary} from "@/lib/enterprise/ngo/budget-execution-summary";
import {ngoFieldIssueLabel} from "@/lib/enterprise/ngo/field-feedback-policy";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ModuleSection} from "@/components/workspace/module-workspace";
import {ProfessionalError,ProfessionalLoading,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type OutputKind={kind:string;reported:number;verified:number;voided:number};
type Indicator={id:string;reference:string;metric:string;periodStart:string;periodEnd:string;target:number;actual:number;progressPercent:number;status:"ACTIVE"|"ARCHIVED";revision:number};
export function NgoProjectIndicatorsPanel({organizationId,projectId,locale}:{organizationId:string;projectId:string;locale:"fr"|"en"}){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/projects/${projectId}/overview`;
  const [open,setOpen]=useState(false);
  return <ModuleSection title={tr("Suivi-évaluation — indicateurs de réalisation","Monitoring and evaluation — output indicators")} description={tr("Objectifs périodiques et résultats calculés à partir des interventions vérifiées. Pas de mesure d’impact automatique.","Periodic targets and actuals computed from verified interventions. No automatic impact measurement.")}><Button type="button" variant="outline" onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Ouvrir les indicateurs","Open indicators")}</Button>{open?<Indicators endpoint={endpoint} locale={locale}/>:null}</ModuleSection>;
}
function Indicators({endpoint,locale}:{endpoint:string;locale:"fr"|"en"}){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const [page,setPage]=useState(1),[status,setStatus]=useState("ACTIVE"),[refreshKey,setRefresh]=useState(0),[busy,setBusy]=useState(false),[editing,setEditing]=useState<Indicator|null|false>(false);
  const guard=useRef(false);
  const [start,setStart]=useState(""),[end,setEnd]=useState("");
  const [summaryPeriod,setSummaryPeriod]=useState({start:"",end:""});
  const [exporting,setExporting]=useState(false);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"indicators",status,page:String(page),...(summaryPeriod.start&&summaryPeriod.end?{summaryStart:summaryPeriod.start,summaryEnd:summaryPeriod.end}:{})}),[status,page,summaryPeriod]);
  const result=useProfessionalCollection<Indicator,{summaryPeriod:{periodStart:string|null;periodEnd:string|null};byKind:OutputKind[];targetProgress:NgoTargetProgressSummary;budgetExecution:NgoBudgetExecutionSummary|null;fundingPortfolio:NgoFundingPortfolioSummary|null;fieldFeedback:{scope:"CURRENT_STATUS_ALL_HISTORY";open:number;resolved:number;closed:number;other:number;rows:{kind:string;open:number;resolved:number;closed:number;other:number}[]};distributions:{confirmed:number;inconsistent:number;distinctProfiles:number}|null}>({endpoint,params,refreshKey});
  const kindLabels:Record<string,string>={AWARENESS:tr("Sensibilisation","Awareness"),TRAINING:tr("Formation","Training"),ACCOMPANIMENT:tr("Accompagnement","Accompaniment"),REFERRAL:tr("Orientation","Referral"),FOLLOW_UP:tr("Suivi","Follow-up")};
  async function exportOutput(){
    if(exporting)return;setExporting(true);
    try{const query=new URLSearchParams(params);query.set("format","csv");query.set("locale",locale);
      const response=await fetch(endpoint+"?"+query,{cache:"no-store"});
      if(!response.ok||!response.headers.get("content-type")?.includes("text/csv"))throw new Error(tr("Export indisponible.","Export unavailable."));
      const url=URL.createObjectURL(await response.blob());try{const link=document.createElement("a");link.href=url;link.download="dtsc-project-output.csv";document.body.appendChild(link);link.click();link.remove();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
    }catch(error){toastError(error instanceof Error?error.message:tr("Export impossible.","Unable to export."));}finally{setExporting(false);}
  }
  function filterSummary(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!start||!end||start>end){toastError(tr("Choisissez une période valide.","Choose a valid date range."));return;}
    setSummaryPeriod({start,end});
  }
  const metricLabel=(metric:string)=>metric==="VERIFIED_INTERVENTIONS"?tr("Interventions vérifiées","Verified interventions"):tr("Dossiers distincts accompagnés","Distinct records with verified service");
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(guard.current)return;
    const form=new FormData(event.currentTarget),row=editing||null;
    guard.current=true;setBusy(true);
    try{
      await professionalMutation(endpoint+"?ngoOperation=indicators",{action:"SET_PROJECT_INDICATOR",indicatorId:row?.id??null,revision:row?.revision??0,metric:row?.metric??String(form.get("metric")||""),periodStart:row?.periodStart??String(form.get("periodStart")||""),periodEnd:row?.periodEnd??String(form.get("periodEnd")||""),target:Number(form.get("target")),status:String(form.get("status")||"ACTIVE")},"PATCH");
      setEditing(false);setPage(1);setRefresh(v=>v+1);toastSuccess(tr("Objectif enregistré.","Target saved."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Enregistrement impossible.","Unable to save."));setRefresh(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 pt-2">
    <form onSubmit={filterSummary} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-dtsc-border p-3">
      <p className="font-semibold">{tr("Bilan des réalisations du projet","Project output summary")}</p>
      <p className="text-xs text-dtsc-muted">{tr("Période du bilan et du tableau des objectifs inclus, indépendante du filtre du registre des objectifs ci-dessous.","Summary and included target table period, independent of the target register filter below.")}</p>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2"><label className="grid min-w-0 gap-1 text-sm">{tr("Début","Start")}<Input type="date" required value={start} max={end||undefined} onChange={e=>setStart(e.target.value)}/></label><label className="grid min-w-0 gap-1 text-sm">{tr("Fin","End")}<Input type="date" required value={end} min={start||undefined} onChange={e=>setEnd(e.target.value)}/></label></div>
      <div className="flex flex-wrap gap-2" data-responsive-actions><Button type="submit" disabled={result.loading}>{tr("Appliquer","Apply")}</Button><Button type="button" variant="outline" disabled={result.loading} onClick={()=>{setStart("");setEnd("");setSummaryPeriod({start:"",end:""});}}>{tr("Tout l’historique","All history")}</Button></div>
    </form>
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2" aria-live="polite">
        <p className="text-xs text-dtsc-muted">{result.extra.summaryPeriod?.periodStart?result.extra.summaryPeriod.periodStart+" — "+result.extra.summaryPeriod.periodEnd:tr("Tout l’historique du projet","Entire project history")}</p>
        <div className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4">{[[tr("À vérifier","Awaiting verification"),result.metrics.reported],[tr("Vérifiées","Verified"),result.metrics.verified],[tr("Annulées","Voided"),result.metrics.voided],[tr("Dossiers distincts accompagnés","Distinct served records"),result.metrics.distinctServedProfiles]].map(([label,value])=><div key={label} className="min-w-0 rounded-xl border border-dtsc-border p-3"><p className="break-words text-xs text-dtsc-muted">{label}</p><p className="break-words font-semibold tabular-nums">{typeof value==="number"?value.toLocaleString(locale==="fr"?"fr-FR":"en-US"):"—"}</p></div>)}</div>
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{tr("Répartition par type d’intervention","Breakdown by intervention type")}</p><Button type="button" variant="outline" disabled={exporting||result.loading} onClick={()=>void exportOutput()}>{exporting?tr("Export…","Exporting…"):tr("Exporter le bilan CSV","Export summary CSV")}</Button></div>
        {(result.extra.byKind??[]).map(row=><div key={row.kind} className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-2"><p className="break-words font-medium">{kindLabels[row.kind]??"—"}</p><div className="grid min-w-0 grid-cols-3 gap-2">{[[tr("À vérifier","Pending"),row.reported],[tr("Vérifiées","Verified"),row.verified],[tr("Annulées","Voided"),row.voided]].map(([label,count])=><div key={label} className="min-w-0"><p className="break-words text-xs text-dtsc-muted">{label}</p><p className="tabular-nums font-semibold">{count}</p></div>)}</div></div>)}
        {result.extra.distributions?<section className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3"><p className="font-semibold">{tr("Distributions gratuites","Free distributions")}</p><div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">{[[tr("Remises concordantes","Consistent deliveries"),result.extra.distributions.confirmed],[tr("Dossiers distincts servis","Distinct recipient records"),result.extra.distributions.distinctProfiles],[tr("À vérifier","Needs review"),result.extra.distributions.inconsistent]].map(([label,value])=><div key={label} className="min-w-0 rounded-lg border border-dtsc-border p-2"><p className="break-words text-xs text-dtsc-muted">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}</div>{result.extra.distributions.inconsistent>0?<p role="alert" className="text-xs text-amber-600 dark:text-amber-400">{tr("Des distributions ne concordent pas avec le mouvement de stock. Elles sont exclues des remises concordantes.","Some deliveries do not match the stock movement. They are excluded from consistent deliveries.")}</p>:null}<p className="text-xs text-dtsc-muted">{tr("Date de confirmation dans le fuseau de l’organisation. Dossiers dédupliqués par identifiant, sans cumul avec les interventions. Pas de mesure d’impact ni de valorisation.","Confirmation date in the organization timezone. Records deduplicated by ID, not added to interventions. No impact measurement or valuation.")}</p></section>:null}
        <NgoTargetProgressSummaryPanel key={summaryPeriod.start+":"+summaryPeriod.end} summary={result.extra.targetProgress} locale={locale}/><NgoBudgetExecutionSummaryPanel summary={result.extra.budgetExecution} locale={locale}/><NgoFundingPortfolioSummaryPanel summary={result.extra.fundingPortfolio} locale={locale}/>
        {result.extra.fieldFeedback?<section className="grid gap-2 rounded-lg border border-dtsc-border p-2"><p className="font-semibold text-sm">{tr("Redevabilité — retours terrain","Accountability — field feedback")}</p><p className="text-xs text-dtsc-muted">{tr("Statuts actuels, tout l’historique, indépendants de la période sélectionnée. Aucun détail nominatif.","Current statuses, all history, independent of selected period. No identifying details.")}</p>{result.extra.fieldFeedback.rows.map(row=><div key={row.kind} className="grid gap-1 border-b border-dtsc-border py-1 text-xs"><p className="font-medium">{ngoFieldIssueLabel(row.kind,locale)}</p><p className="tabular-nums">{tr("Ouverts","Open")} {row.open} · {tr("Résolus","Resolved")} {row.resolved} · {tr("Clôturés","Closed")} {row.closed} · {tr("Autres","Other")} {row.other}</p></div>)}</section>:null}
        <p className="text-xs text-dtsc-muted">{tr("Interventions selon leur statut actuel et leur date de réalisation. Les dossiers distincts ne représentent pas des identités uniques vérifiées ni une mesure d’impact.","Interventions by current status and occurrence date. Distinct records do not represent verified unique identities or an impact measure.")}</p>
      </div>
      <p className="text-xs text-dtsc-muted">{tr("Les résultats sont recalculés, y compris après annulation. Les périodes sont inclusives. Les dossiers sont dédupliqués par identifiant dans la période, pas par identité réelle. Ne pas additionner les périodes qui se chevauchent.","Actuals are recalculated, including after voiding. Dates are inclusive. Records are deduplicated by ID within a period, not real identity. Do not sum overlapping periods.")}</p>
      <div className="flex flex-wrap gap-2"><select aria-label={tr("Statut","Status")} value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="ACTIVE">{tr("Actifs","Active")}</option><option value="ARCHIVED">{tr("Archivés","Archived")}</option><option value="">{tr("Tous","All")}</option></select>{result.canWrite?<Button type="button" disabled={busy} onClick={()=>setEditing(null)}>{tr("Nouvel objectif","New target")}</Button>:null}</div>
      {result.items.map(row=><div key={row.id} className="grid gap-2 rounded-xl border border-dtsc-border p-3"><p className="font-semibold">{metricLabel(row.metric)}</p><p className="text-xs text-dtsc-muted">{row.periodStart} — {row.periodEnd} · {row.status==="ACTIVE"?tr("Actif","Active"):tr("Archivé","Archived")}</p><div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{tr("Réalisé / objectif","Actual / target")} : {row.actual} / {row.target}</span><strong>{row.progressPercent.toLocaleString(locale==="fr"?"fr-FR":"en-US")}%</strong></div><progress className="w-full" max={100} value={Math.min(100,row.progressPercent)} aria-label={tr("Progression","Progress")}/>{result.canManage?<Button type="button" variant="outline" disabled={busy} onClick={()=>setEditing(row)}>{tr("Modifier l’objectif / archiver","Edit target / archive")}</Button>:null}</div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucun objectif.","No targets.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {editing!==false&&result.canManage?<form key={editing?.id??"new"} onSubmit={submit} className="grid gap-2 rounded-xl border border-dtsc-border p-3">{editing?<p className="text-sm">{metricLabel(editing.metric)} · {editing.periodStart} — {editing.periodEnd}</p>:<><label className="grid gap-1 text-sm">{tr("Indicateur","Indicator")}<select name="metric" required className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="VERIFIED_INTERVENTIONS">{metricLabel("VERIFIED_INTERVENTIONS")}</option><option value="DISTINCT_SERVED_PROFILES">{metricLabel("DISTINCT_SERVED_PROFILES")}</option></select></label><div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm">{tr("Début","Start")}<Input name="periodStart" type="date" required/></label><label className="grid gap-1 text-sm">{tr("Fin","End")}<Input name="periodEnd" type="date" required/></label></div></>}<label className="grid gap-1 text-sm">{tr("Objectif entier positif","Positive whole-number target")}<Input name="target" type="number" min={1} max={1000000000} step={1} required defaultValue={editing?.target}/></label>{editing?<label className="grid gap-1 text-sm">{tr("Statut","Status")}<select name="status" defaultValue={editing.status} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="ACTIVE">{tr("Actif","Active")}</option><option value="ARCHIVED">{tr("Archivé","Archived")}</option></select></label>:null}<div className="flex gap-2"><Button type="submit" disabled={busy}>{tr("Enregistrer","Save")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setEditing(false)}>{tr("Retour","Back")}</Button></div></form>:null}
    </>}
  </div>;
}
