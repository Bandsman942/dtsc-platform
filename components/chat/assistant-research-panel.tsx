"use client";
import {StudioSectionLabel} from "@/components/chat/assistant-studio-section-label";
import { useEffect,useRef,useState,type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { translate } from "@/lib/i18n";
import { AssistantResearchSynthesis } from "@/components/chat/assistant-research-synthesis";
import { AssistantResearchReview } from "@/components/chat/assistant-research-review";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastSuccess } from "@/lib/client-toast";
import type { ArtifactScope } from "@/lib/ai/assistant-artifact-contract";
import { ASSISTANT_RESEARCH_RUN_ENDPOINT,researchReport,type ResearchRun,RESEARCH_MIN_QUERIES,RESEARCH_MAX_QUERIES,RESEARCH_QUERY_LIMIT,researchInputSchema,researchReportText,researchCoverage } from "@/lib/ai/assistant-research-contract";
export function AssistantResearchPanel({scope,messageId,locale,disabled,onAppend,remaining}:{scope:ArtifactScope;messageId:string;locale:string;disabled:boolean;onAppend:(report:string)=>void;remaining:number}){
  const t=(key:string)=>translate(locale,"assistantArtifact."+key);
  const [queries,setQueries]=useState<string[]>(["",""]),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[checkpoint,setCheckpoint]=useState<ResearchRun|null>(null),[loaded,setLoaded]=useState(false),[added,setAdded]=useState(false);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  const planValid=researchInputSchema.safeParse({scope,messageId,queries,publicOnly:true}).success;
  function editPlan(next:string[]){setQueries(next);setConfirmed(false);setAdded(false);setError("");}
  async function exchange(body?:unknown){
    if(request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");
    try{
      const url=ASSISTANT_RESEARCH_RUN_ENDPOINT+"&"+new URLSearchParams({scope,messageId});
      const response=await fetch(url,{...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{cache:"no-store"}),signal:controller.signal});
      const data=await response.json();if(controller.signal.aborted)return;
      if(!response.ok){setError(t(response.status===409?"researchConflict":response.status===400?"researchRejected":response.status===429?"researchRateLimit":"researchError"));return;}
      setCheckpoint(data.run as ResearchRun|null);setLoaded(true);setAdded(false);
    }catch{if(!controller.signal.aborted)setError(t("researchError"));}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  async function run(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(disabled||request.current||!confirmed||!planValid||!loaded||checkpoint)return;
    await exchange({action:"create",scope,messageId,queries,publicOnly:true});
  }
  async function removeRun(){
    if(disabled||busy||!checkpoint)return;
    if(!(await confirmSensitiveAction({title:t("researchDelete"),description:t("researchDeleteWarning"),confirmLabel:t("researchDelete"),tone:"warning"})).confirmed)return;
    await exchange({action:"delete",scope,messageId,expected:{id:checkpoint.id,revision:checkpoint.revision},confirmed:true});
  }
  const report=checkpoint&&checkpoint.results.every(step=>step!==null)?researchReport(checkpoint.results.filter((step):step is NonNullable<typeof step>=>step!==null)):null;
  const leaseActive=Boolean(checkpoint?.leaseUntil&&new Date(checkpoint.leaseUntil).getTime()>Date.now());
  const reportText=report?researchReportText(report,locale):"";
  const coverage=report?researchCoverage(report):[];
  return <details data-assistant-research className="min-w-0 rounded-lg border border-dtsc-border p-3">
    <summary className="min-h-11 cursor-pointer py-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2"><StudioSectionLabel kind="publicResearch">{t("researchTitle")}</StudioSectionLabel></summary>
    <p className="mt-2 text-xs text-dtsc-muted">{t("researchHelp")}</p>
    <div className="mt-2 flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={busy||disabled} onClick={()=>void exchange()}>{t(loaded?"researchReload":"researchLoad")}</Button></div>
    {loaded&&!checkpoint?<form onSubmit={run} className="mt-3 grid min-w-0 gap-2">
      <p className="text-xs font-semibold">{t("researchPlan")} · {queries.length}/{RESEARCH_MAX_QUERIES}</p>
      {queries.map((query,index)=><div key={index} className="flex min-w-0 flex-wrap items-end gap-2"><label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold">{t("researchQuestion")} {index+1}<Input value={query} maxLength={RESEARCH_QUERY_LIMIT} required disabled={disabled||busy} onChange={e=>editPlan(queries.map((value,i)=>i===index?e.target.value:value))}/></label><Button type="button" variant="outline" size="sm" disabled={disabled||busy||queries.length<=RESEARCH_MIN_QUERIES} aria-label={t("researchRemove")+" "+(index+1)} onClick={()=>editPlan(queries.filter((_,i)=>i!==index))}>{t("researchRemove")}</Button></div>)}
      <Button type="button" variant="outline" size="sm" disabled={disabled||busy||queries.length>=RESEARCH_MAX_QUERIES} onClick={()=>editPlan([...queries,""])}>{t("researchAdd")}</Button>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} disabled={disabled||busy} onChange={e=>setConfirmed(e.target.checked)}/>{t("researchConsent")}</label>
      <Button type="submit" disabled={disabled||busy||!confirmed||!planValid}>{t(busy?"researchRunning":"researchRun")}</Button>
    </form>:null}
    {checkpoint?<section data-research-checkpoint className="mt-3 space-y-2">
      <p role="status" className="font-semibold">{t("researchProgress")} · {checkpoint.results.filter(step=>step!==null).length}/{checkpoint.queries.length}</p>
      {leaseActive?<p className="text-xs text-dtsc-muted">{t("researchLease")}</p>:null}
      {checkpoint.queries.map((query,index)=><div key={index} className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-dtsc-border p-2"><div className="min-w-0 flex-1 break-words"><p>{index+1}. {query}</p><p className="text-xs text-dtsc-muted">{t(checkpoint.results[index]?.status==="success"?"researchFound":checkpoint.results[index]?"researchStepFailed":"researchPending")}</p></div>{checkpoint.results[index]?.status!=="success"?<Button type="button" size="sm" variant="outline" disabled={disabled||busy||leaseActive} onClick={()=>void exchange({action:"step",scope,messageId,index,expected:{id:checkpoint.id,revision:checkpoint.revision},publicOnly:true})}>{t(checkpoint.results[index]?"researchRetryStep":"researchExecuteStep")}</Button>:null}</div>)}
      <Button type="button" variant="outline" size="sm" disabled={disabled||busy||leaseActive} onClick={()=>void removeRun()}>{t("researchDelete")}</Button>
    </section>:null}
    {busy?<p role="status" className="mt-2 text-sm">{t("researchRunning")}</p>:null}
    {error?<p role="alert" className="mt-2 text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
    {report?<section className="mt-3 min-w-0 space-y-2">
      <p role="status" className="font-semibold">{t(report.status==="completed"?"researchComplete":report.status==="partial"?"researchPartial":"researchUnavailable")}</p>
      <p className="text-xs text-dtsc-muted">{t("researchCaveat")}</p>
      {report.steps.map((step,index)=><div key={index} className="min-w-0 space-y-1 rounded-lg border border-dtsc-border p-2 [overflow-wrap:anywhere]">
        <p className="font-semibold">{index+1}. {step.query}</p><p className="text-xs text-dtsc-muted">{t("researchChecked")} {new Date(step.checkedAt).toLocaleString(locale==="en"?"en":"fr")}</p>
        <p className="text-xs">{t(step.status==="success"?(step.hits.length?"researchFound":"researchEmpty"):"researchStepFailed")}{step.hits.length?" ("+step.hits.length+")":""}</p>
        {step.hits.map(hit=><div key={hit.url} className="min-w-0 border-t border-dtsc-border pt-2 text-sm"><a href={hit.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="font-semibold underline">{hit.title}</a><p className="text-xs text-dtsc-muted">{hit.url}</p><p>{hit.description}</p>{hit.age?<p className="text-xs text-dtsc-muted">{hit.age}</p>:null}</div>)}
      </div>)}
      {coverage.length?<div data-research-coverage className="min-w-0 rounded-lg border border-dtsc-border p-2"><p className="font-semibold">{t("researchCoverage")} · {coverage.length}</p><p className="text-xs text-dtsc-muted">{t("researchCoverageHelp")}</p><ul className="mt-2 space-y-2">{coverage.map(item=><li key={item.hit.url} className="min-w-0 [overflow-wrap:anywhere]"><p className="text-sm font-medium">[S{item.reference}] {item.hit.title}</p><p className="text-xs break-all">{item.hit.url}</p><p className="text-xs">{t("researchAngles")} {item.steps.join(", ")}{item.differentExcerpts?" · "+t("researchDifferent"):""}</p></li>)}</ul></div>:null}
      {coverage.length&&checkpoint?<AssistantResearchSynthesis key={checkpoint.id+":"+checkpoint.revision} report={report} run={checkpoint} scope={scope} messageId={messageId} locale={locale} disabled={disabled||busy||leaseActive} remaining={remaining} onAppend={onAppend}/>:null}
      {coverage.length&&checkpoint?<AssistantResearchReview key={checkpoint.id+":"+checkpoint.revision} report={report} locale={locale} disabled={disabled||busy} remaining={remaining} onAppend={onAppend}/>:null}
      {report.status!=="unavailable"?<><Button type="button" variant="outline" disabled={disabled||added||reportText.length>remaining} onClick={()=>{onAppend(reportText);setAdded(true);toastSuccess(t("researchAdded"));}}>{t(added?"researchAdded":"researchAppend")}</Button>{reportText.length>remaining&&!added?<p className="text-xs text-dtsc-muted">{t("researchLimit")}</p>:null}</>:null}
    </section>:null}
  </details>;
}
