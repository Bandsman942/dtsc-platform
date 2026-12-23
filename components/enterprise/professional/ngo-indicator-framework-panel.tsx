"use client";
import {useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {professionalMutation} from "@/components/enterprise/professional/professional-erp-ui";
import {toastError,toastSuccess} from "@/lib/client-toast";
import type {NgoIndicatorBaseline} from "@/lib/enterprise/ngo/project-indicators";
export type IndicatorFramework={outputStatement:string|null;expectedOutcome:string|null;assumptions:string|null;baseline:NgoIndicatorBaseline|null};
type Props={endpoint:string;locale:"fr"|"en";row:{id:string;revision:number;periodStart:string;framework:IndicatorFramework};canManage:boolean;onSaved:()=>void};
export function NgoIndicatorFrameworkPanel({endpoint,locale,row,canManage,onSaved}:Props){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const frame=row.framework;
 const [open,setOpen]=useState(false),[editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[capture,setCapture]=useState(!!frame.baseline);
 const guard=useRef(false);
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(guard.current||!canManage)return;
  const form=new FormData(event.currentTarget);
  const baseline=capture?{periodStart:String(form.get("baselineStart")??""),periodEnd:String(form.get("baselineEnd")??"")}:null;
  if(baseline&&(!baseline.periodStart||!baseline.periodEnd||baseline.periodStart>baseline.periodEnd||baseline.periodEnd>=row.periodStart)){
   toastError(tr("La période initiale doit précéder celle de l’objectif.","The baseline period must precede the target period."));return;
  }
  guard.current=true;setBusy(true);
  try{
   await professionalMutation(endpoint+"?ngoOperation=indicators",{action:"SET_PROJECT_INDICATOR_FRAMEWORK",indicatorId:row.id,revision:row.revision,outputStatement:String(form.get("outputStatement")??""),expectedOutcome:String(form.get("expectedOutcome")??""),assumptions:String(form.get("assumptions")??""),baseline,reason:String(form.get("reason")??"")},"PATCH");
   setEditing(false);toastSuccess(tr("Cadre de résultats enregistré.","Results framework saved."));onSaved();
  }catch(error){toastError(error instanceof Error?error.message:tr("Enregistrement impossible.","Unable to save."));}
  finally{guard.current=false;setBusy(false);}
 }
 return <section className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-2">
  <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{tr("Cadre de résultats et référence initiale","Results framework and baseline")}</p><Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Consulter","View")}</Button></div>
  {open?<><p className="text-xs text-dtsc-muted">{tr("Le changement attendu est une hypothèse, pas un résultat mesuré. La référence initiale est calculée à partir des données vérifiées d’une période antérieure terminée. Sa valeur reste figée jusqu’à une recapture explicite. Ne pas additionner au réalisé; les durées peuvent différer. N’inscrivez aucune identité ni donnée sensible.","Expected change is a hypothesis, not a measured outcome. The baseline uses verified data from a completed prior period. Its value stays frozen until explicit recapture. Do not add to actuals; periods may differ in length. Do not enter identities or sensitive data.")}</p>
  {frame.outputStatement?<div className="grid gap-2 text-sm">{[[tr("Réalisation visée","Intended output"),frame.outputStatement],[tr("Changement attendu","Expected change"),frame.expectedOutcome],[tr("Hypothèses et conditions","Assumptions and conditions"),frame.assumptions]].map(([label,value])=><div key={label} className="min-w-0"><p className="text-xs text-dtsc-muted">{label}</p><p className="whitespace-pre-wrap break-words">{value}</p></div>)}</div>:<p className="text-sm text-dtsc-muted">{tr("Cadre non documenté.","Framework not documented.")}</p>}
  {frame.baseline?<div className="grid gap-1 rounded-lg bg-dtsc-page p-2 text-xs"><p className="font-semibold">{tr("Valeur initiale figée","Captured baseline")} : {frame.baseline.value.toLocaleString(locale)}</p><p>{frame.baseline.periodStart} — {frame.baseline.periodEnd}</p><p className="break-words">{tr("Capture UTC","Capture UTC")} : {frame.baseline.capturedAt}</p></div>:<p className="text-xs text-dtsc-muted">{tr("Aucune référence initiale renseignée.","No baseline recorded.")}</p>}
  {canManage&&!editing?<Button type="button" variant="outline" onClick={()=>setEditing(true)}>{tr("Documenter / actualiser","Document / update")}</Button>:null}
  {editing&&canManage?<form onSubmit={save} className="grid min-w-0 gap-2 border-t border-dtsc-border pt-2">
   <label className="grid min-w-0 gap-1 text-sm">{tr("Réalisation visée (obligatoire)","Intended output (required)")}<textarea name="outputStatement" required minLength={5} maxLength={500} rows={2} defaultValue={frame.outputStatement??""} className="rounded-xl border border-dtsc-border bg-dtsc-surface p-2"/></label>
   <label className="grid min-w-0 gap-1 text-sm">{tr("Changement attendu (obligatoire)","Expected change (required)")}<textarea name="expectedOutcome" required minLength={5} maxLength={500} rows={2} defaultValue={frame.expectedOutcome??""} className="rounded-xl border border-dtsc-border bg-dtsc-surface p-2"/></label>
   <label className="grid min-w-0 gap-1 text-sm">{tr("Hypothèses et conditions (obligatoire)","Assumptions and conditions (required)")}<textarea name="assumptions" required minLength={5} maxLength={1000} rows={3} defaultValue={frame.assumptions??""} className="rounded-xl border border-dtsc-border bg-dtsc-surface p-2"/></label>
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={capture} onChange={e=>setCapture(e.target.checked)}/>{tr("Capturer / recalculer une référence initiale","Capture / recalculate a baseline")}</label>
   {capture?<div className="grid gap-2 sm:grid-cols-2"><label className="grid min-w-0 gap-1 text-sm">{tr("Début initial","Baseline start")}<Input type="date" name="baselineStart" required defaultValue={frame.baseline?.periodStart}/></label><label className="grid min-w-0 gap-1 text-sm">{tr("Fin initiale","Baseline end")}<Input type="date" name="baselineEnd" required defaultValue={frame.baseline?.periodEnd}/></label></div>:null}
   <p className="text-xs text-amber-700 dark:text-amber-400">{capture?tr("La sauvegarde calcule une nouvelle capture à partir des sources actuelles, même pour les mêmes dates.","Saving creates a new capture using current sources, even for the same dates."):tr("La sauvegarde sans capture retire la référence initiale actuelle; l’audit conserve son historique.","Saving without capture removes the current baseline; audit retains its history.")}</p>
   <label className="grid min-w-0 gap-1 text-sm">{tr("Motif de la décision (obligatoire)","Decision reason (required)")}<Input name="reason" required minLength={5} maxLength={500}/></label>
   <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Enregistrer","Save")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setEditing(false)}>{tr("Retour","Back")}</Button></div>
  </form>:null}</>:null}
 </section>;
}
