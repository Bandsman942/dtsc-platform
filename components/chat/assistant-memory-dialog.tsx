"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Dialog} from "@/components/ui/dialog";
import {translate} from "@/lib/i18n";
import {confirmSensitiveAction} from "@/lib/client-confirmation";
import {ASSISTANT_MEMORY_ENDPOINT,MEMORY_LIMIT,type MemoryNote,type MemoryScope} from "@/lib/ai/assistant-memory-contract";

export function AssistantMemoryDialog({scope,locale,canInsert,onInsert,onClose}:{scope:MemoryScope;locale:string;canInsert:boolean;onInsert:(text:string)=>void;onClose:()=>void}){
  const t=useCallback((key:string)=>translate(locale,"assistantArtifact."+key),[locale]);
  const [note,setNote]=useState<MemoryNote|null>(null),[value,setValue]=useState(""),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
  const request=useRef<AbortController|null>(null);
  const dirty=loaded&&value!==(note?.content??"");
  const load=useCallback(async()=>{
    if(request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");setStatus("");
    try{
      const response=await fetch(ASSISTANT_MEMORY_ENDPOINT+"&scope="+scope,{cache:"no-store",signal:controller.signal});
      if(!response.ok)throw Error("MEMORY_READ");
      const body=await response.json();if(controller.signal.aborted)return;
      setNote(body.note);setValue(body.note?.content??"");setLoaded(true);
    }catch{if(!controller.signal.aborted)setError(t("memoryUnavailable"));}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  },[scope,t]);
  useEffect(()=>{void load();return()=>{request.current?.abort();request.current=null;};},[load]);
  async function discard(){return !dirty||(await confirmSensitiveAction({title:t("memoryDirty"),description:t("memoryDiscard"),confirmLabel:t("close"),tone:"warning"})).confirmed;}
  async function mutate(action:"save"|"delete"){
    if(!loaded||request.current||(!note&&action==="delete"))return;
    if(action==="save"&&(!dirty||!value.trim()||value.length>MEMORY_LIMIT))return;
    if(action==="delete"&&!(await confirmSensitiveAction({title:t("memoryDelete"),description:t("memoryDeleteConfirm"),confirmLabel:t("memoryDelete"),tone:"warning"})).confirmed)return;
    if(request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");setStatus("");
    try{
      const expected=note?{id:note.id,revision:note.revision}:null;
      const response=await fetch(ASSISTANT_MEMORY_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(action==="save"?{scope,action,expected,content:value}:{scope,action,expected,confirmed:true}),signal:controller.signal});
      if(controller.signal.aborted)return;
      if(response.status===409){setError(t("memoryConflict"));return;}
      if(!response.ok)throw Error("MEMORY_WRITE");
      const body=await response.json();if(controller.signal.aborted)return;
      setNote(body.note);setValue(body.note?.content??"");setStatus(t(action==="delete"?"memoryDeleted":"memorySaved"));
    }catch{if(!controller.signal.aborted)setError(t("memoryUnavailable"));}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  return <Dialog open title={t("memoryTitle")} description={t(scope==="personal"?"memoryPersonal":"memoryEnterprise")} onClose={()=>{if(!busy)void discard().then(ok=>{if(ok)onClose();});}} className="max-w-xl">
    <div data-assistant-memory className="min-w-0 space-y-3">
      <p className="text-xs text-dtsc-muted">{t("memoryHelp")}</p>
      {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
      {status?<p role="status" className="text-sm">{status}</p>:null}
      {loaded?<><label className="grid gap-1 text-sm font-semibold">{t("memoryContent")}<textarea data-assistant-memory-content value={value} maxLength={MEMORY_LIMIT} rows={8} disabled={busy} onChange={e=>setValue(e.target.value)} className="min-h-32 w-full min-w-0 resize-y rounded-lg border border-dtsc-border bg-dtsc-page p-3 text-sm font-normal text-dtsc-ink"/></label><p className="text-xs text-dtsc-muted">{value.length} / {MEMORY_LIMIT}{dirty?" · "+t("memoryDirty"):""}</p>
      <div data-responsive-actions className="flex flex-wrap gap-2"><Button type="button" disabled={busy||!dirty||!value.trim()} onClick={()=>void mutate("save")}>{t("memorySave")}</Button><Button type="button" variant="outline" disabled={busy||!note} onClick={()=>void mutate("delete")}>{t("memoryDelete")}</Button></div>
      <p className="text-xs text-dtsc-muted">{t("memoryInsertHelp")}</p><Button type="button" variant="outline" disabled={busy||!note||dirty||!canInsert} onClick={()=>{if(note&&!dirty&&canInsert)onInsert(note.content);}}>{t("memoryInsert")}</Button>{!canInsert?<p className="text-xs text-dtsc-muted">{t("memoryDraftBlocked")}</p>:null}
      </>:null}
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void discard().then(ok=>{if(ok)void load();})}>{t(busy?"loading":"reload")}</Button>
    </div>
  </Dialog>;
}
