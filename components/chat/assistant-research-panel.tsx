"use client";
import { useEffect,useRef,useState,type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { translate } from "@/lib/i18n";
import { toastSuccess } from "@/lib/client-toast";
import type { ArtifactScope } from "@/lib/ai/assistant-artifact-contract";
import { ASSISTANT_RESEARCH_ENDPOINT,RESEARCH_MIN_QUERIES,RESEARCH_MAX_QUERIES,RESEARCH_QUERY_LIMIT,researchInputSchema,researchReportText,researchCoverage,type ResearchReport } from "@/lib/ai/assistant-research-contract";
export function AssistantResearchPanel({scope,messageId,locale,disabled,onAppend,remaining}:{scope:ArtifactScope;messageId:string;locale:string;disabled:boolean;onAppend:(report:string)=>void;remaining:number}){
  const t=(key:string)=>translate(locale,"assistantArtifact."+key);
  const [queries,setQueries]=useState<string[]>(["",""]),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[report,setReport]=useState<ResearchReport|null>(null),[added,setAdded]=useState(false);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  const planValid=researchInputSchema.safeParse({scope,messageId,queries,publicOnly:true}).success;
  function editPlan(next:string[]){setQueries(next);setConfirmed(false);setReport(null);setAdded(false);setError("");}
  async function run(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(disabled||request.current||!confirmed||!planValid)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");setReport(null);setAdded(false);
    try{
      const response=await fetch(ASSISTANT_RESEARCH_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scope,messageId,queries,publicOnly:true}),signal:controller.signal});
      const body=await response.json();if(controller.signal.aborted)return;
      if(!response.ok){setError(t(response.status===400?"researchRejected":response.status===429?"researchRateLimit":"researchError"));return;}
      setReport(body as ResearchReport);
    }catch{if(!controller.signal.aborted)setError(t("researchError"));}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  const reportText=report?researchReportText(report,locale):"";
  const coverage=report?researchCoverage(report):[];
  return <details data-assistant-research className="min-w-0 rounded-lg border border-dtsc-border p-3">
    <summary className="cursor-pointer font-semibold text-dtsc-ink">{t("researchTitle")}</summary>
    <p className="mt-2 text-xs text-dtsc-muted">{t("researchHelp")}</p>
    <form onSubmit={run} className="mt-3 grid min-w-0 gap-2">
      <p className="text-xs font-semibold">{t("researchPlan")} · {queries.length}/{RESEARCH_MAX_QUERIES}</p>
      {queries.map((query,index)=><div key={index} className="flex min-w-0 flex-wrap items-end gap-2"><label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold">{t("researchQuestion")} {index+1}<Input value={query} maxLength={RESEARCH_QUERY_LIMIT} required disabled={disabled||busy} onChange={e=>editPlan(queries.map((value,i)=>i===index?e.target.value:value))}/></label><Button type="button" variant="outline" size="sm" disabled={disabled||busy||queries.length<=RESEARCH_MIN_QUERIES} aria-label={t("researchRemove")+" "+(index+1)} onClick={()=>editPlan(queries.filter((_,i)=>i!==index))}>{t("researchRemove")}</Button></div>)}
      <Button type="button" variant="outline" size="sm" disabled={disabled||busy||queries.length>=RESEARCH_MAX_QUERIES} onClick={()=>editPlan([...queries,""])}>{t("researchAdd")}</Button>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} disabled={disabled||busy} onChange={e=>setConfirmed(e.target.checked)}/>{t("researchConsent")}</label>
      <Button type="submit" disabled={disabled||busy||!confirmed||!planValid}>{t(busy?"researchRunning":"researchRun")}</Button>
    </form>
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
      {report.status!=="unavailable"?<><Button type="button" variant="outline" disabled={disabled||added||reportText.length>remaining} onClick={()=>{onAppend(reportText);setAdded(true);toastSuccess(t("researchAdded"));}}>{t(added?"researchAdded":"researchAppend")}</Button>{reportText.length>remaining&&!added?<p className="text-xs text-dtsc-muted">{t("researchLimit")}</p>:null}</>:null}
    </section>:null}
  </details>;
}
