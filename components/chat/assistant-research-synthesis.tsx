"use client";
import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {translate} from "@/lib/i18n";
import {toastSuccess} from "@/lib/client-toast";
import {confirmSensitiveAction} from "@/lib/client-confirmation";
import {ASSISTANT_RESEARCH_SYNTHESIS_ENDPOINT,parseResearchSynthesis,researchReportText,researchSynthesisText,type ResearchReport,type ResearchRun,type ResearchSynthesis} from "@/lib/ai/assistant-research-contract";
import type {ArtifactScope} from "@/lib/ai/assistant-artifact-contract";
export function AssistantResearchSynthesis({report,run,scope,messageId,locale,disabled,remaining,onAppend}:{report:ResearchReport;run:ResearchRun;scope:ArtifactScope;messageId:string;locale:string;disabled:boolean;remaining:number;onAppend:(text:string)=>void}){
  const t=(key:string)=>translate(locale,"assistantArtifact."+key);
  const [busy,setBusy]=useState(false),[result,setResult]=useState<ResearchSynthesis|null>(null),[error,setError]=useState(""),[added,setAdded]=useState(false);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  async function generate(){
    if(disabled||request.current)return;
    if(!(await confirmSensitiveAction({title:t("synthesisTitle"),description:t(scope==="personal"?"synthesisPersonalConfirm":"synthesisConfirm"),confirmLabel:t("synthesisGenerate"),tone:"warning"})).confirmed)return;
    if(request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");setResult(null);setAdded(false);
    try{
      const response=await fetch(ASSISTANT_RESEARCH_SYNTHESIS_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({scope,messageId,expected:{id:run.id,revision:run.revision},confirmed:true})});
      if(controller.signal.aborted)return;
      if(!response.ok){setError(t(response.status===429?"researchRateLimit":response.status===409?"researchConflict":"synthesisError"));return;}
      const body=await response.json();
      const parsed=parseResearchSynthesis(report,JSON.stringify(body.synthesis));
      if(body.revision!==run.revision||!parsed){setError(t("synthesisError"));return;}
      setResult(parsed);
    }catch{if(!controller.signal.aborted)setError(t("synthesisError"));}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  const text=result?researchSynthesisText(report,result,locale):null;
  const full=text?researchReportText(report,locale)+"\n\n"+text:null;
  return <details data-research-synthesis className="min-w-0 space-y-2 rounded-lg border border-dtsc-border p-2">
    <summary className="cursor-pointer font-semibold">{t("synthesisTitle")}</summary>
    <p className="text-xs text-dtsc-muted">{t("synthesisHelp")}</p>
    <Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void generate()}>{t(busy?"researchRunning":"synthesisGenerate")}</Button>
    {error?<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{error}</p>:null}
    {text?<><div className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-dtsc-border p-2 text-sm">{text}</div><Button type="button" variant="outline" disabled={disabled||busy||added||!full||full.length>remaining} onClick={()=>{if(full){onAppend(full);setAdded(true);toastSuccess(t("researchAdded"));}}}>{t(added?"researchAdded":"synthesisAppend")}</Button>{full&&full.length>remaining?<p className="text-xs text-dtsc-muted">{t("researchLimit")}</p>:null}</>:null}
  </details>;
}
