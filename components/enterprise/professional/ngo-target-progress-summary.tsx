"use client";
import {useState} from "react";
import type {NgoTargetProgressSummary} from "@/lib/enterprise/ngo/project-indicators";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
export function NgoTargetProgressSummaryPanel({summary,locale}:{summary:NgoTargetProgressSummary|undefined;locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [page,setPage]=useState(1);
 if(!summary)return null;
 const complete=summary.rows.filter(row=>row.frameworkComplete).length,baseline=summary.rows.filter(row=>row.baseline!==null).length,ready=summary.rows.filter(row=>row.frameworkComplete&&row.baseline!==null).length;
 const size=10, count=summary.rows.length, effectivePage=Math.min(page,Math.max(1,Math.ceil(count/size)));
 return <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-dtsc-border p-3">
  <h4 className="font-semibold">{tr("Objectifs et réalisations","Targets and actuals")}</h4>
  <p className="text-xs text-dtsc-muted">{tr("Objectifs actifs dont la période entière est incluse dans le filtre du bilan. Les résultats sont recalculés selon les statuts actuels. Les cibles ou dossiers de périodes qui se chevauchent ne sont pas additionnés. Ce tableau ne mesure pas l’impact.","Active targets whose entire period is included in the summary filter. Actuals use current statuses. Targets or records in overlapping periods are not summed. This table does not measure impact.")}</p>
  {summary.status==="LIMIT_EXCEEDED"?<p role="alert" className="text-sm text-amber-600 dark:text-amber-400">{tr("Plus de 200 objectifs. Réduisez la période pour afficher un résultat complet.","More than 200 targets. Narrow the period for a complete result.")}</p>:count===0?<p className="text-sm text-dtsc-muted">{tr("Aucun objectif actif dans ce périmètre.","No active targets in this scope.")}</p>:<>
   <p className="text-xs text-dtsc-muted">{tr("Objectifs actifs","Active targets")} : {count}</p>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
    {[[tr("Cadre renseigné","Framework complete"),complete],[tr("Référence initiale","Baseline available"),baseline],[tr("Prêts pour revue documentaire","Ready for documentary review"),ready]].map(([label,value])=><div key={label} className="rounded-lg border border-dtsc-border p-2"><p className="text-xs break-words">{label}</p><p className="font-semibold tabular-nums">{value}/{count}</p></div>)}
   </div>
   {ready<count?<p role="status" className="text-xs text-amber-600 dark:text-amber-400">{tr("Des objectifs nécessitent encore un cadre de résultats ou une référence initiale. Ce contrôle ne valide pas l’impact.","Some targets still need a results framework or baseline. This check does not validate impact.")}</p>:null}
   {summary.rows.slice((effectivePage-1)*size,effectivePage*size).map(row=><article key={row.reference} className="grid min-w-0 gap-1 border-t border-dtsc-border py-2">
    <p className="break-words text-sm font-medium">{row.metric==="VERIFIED_INTERVENTIONS"?tr("Interventions vérifiées","Verified interventions"):tr("Dossiers distincts accompagnés","Distinct served records")}</p>
    <p className="break-words text-xs text-dtsc-muted">{tr("Projet","Project")} : {row.projectReference} · {row.reference}</p>
    <p className="text-xs">{row.periodStart} — {row.periodEnd}</p>
    <div className="flex flex-wrap justify-between gap-2 text-sm tabular-nums"><span>{tr("Réalisé / cible","Actual / target")} : {row.actual.toLocaleString(locale)} / {row.target.toLocaleString(locale)}</span><strong>{row.progressPercent.toLocaleString(locale,{maximumFractionDigits:2})} %</strong></div>
    {!row.frameworkComplete?<p className="text-xs text-amber-600 dark:text-amber-400">{tr("Cadre de résultats incomplet","Incomplete results framework")}</p>:null}
    {row.baseline?<p className="text-xs break-words text-dtsc-muted">{tr("Valeur initiale figée","Captured baseline")} : {row.baseline.value.toLocaleString(locale)} · {row.baseline.periodStart} — {row.baseline.periodEnd} · {tr("Capture UTC","Capture UTC")} {row.baseline.capturedAt}</p>:<p className="text-xs text-dtsc-muted">{tr("Référence initiale non renseignée","No baseline recorded")}</p>}
    <progress className="w-full" max={100} value={Math.min(100,row.progressPercent)} aria-label={tr("Progression de l’objectif","Target progress")}/>
   </article>)}
   <ProfessionalPager pagination={{page:effectivePage,pageSize:size,total:count,pageCount:Math.max(1,Math.ceil(count/size))}} onPageChange={setPage} locale={locale}/>
  </>}
 </section>;
}
