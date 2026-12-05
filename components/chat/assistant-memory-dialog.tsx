"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Dialog} from "@/components/ui/dialog";
import {translate} from "@/lib/i18n";
import {confirmSensitiveAction} from "@/lib/client-confirmation";
import {ASSISTANT_MEMORY_ENDPOINT,ASSISTANT_SHARED_MEMORY_ENDPOINT,MEMORY_LIMIT,type MemoryNote,type MemoryScope} from "@/lib/ai/assistant-memory-contract";

type Props={scope:MemoryScope;locale:string;canInsert:boolean;onInsert:(text:string)=>void;onClose:()=>void};
export function AssistantMemoryDialog(props:Props){
  const [shared,setShared]=useState(false);
  return <MemoryEditor key={String(shared)} {...props} shared={shared} onSwitch={props.scope==="enterprise"?()=>setShared(value=>!value):undefined}/>;
}
function MemoryEditor({scope,locale,canInsert,onInsert,onClose,shared,onSwitch}:Props&{shared:boolean;onSwitch?:()=>void}){
  const t=useCallback((key:string)=>translate(locale,"assistantArtifact."+key),[locale]);
  const [note,setNote]=useState<MemoryNote|null>(null),[value,setValue]=useState(""),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
  const request=useRef<AbortController|null>(null);
  const [canEdit,setCanEdit]=useState(!shared);
  const endpoint=shared?ASSISTANT_SHARED_MEMORY_ENDPOINT:ASSISTANT_MEMORY_ENDPOINT;
  const dirty=loaded&&value!==(note?.content??"");
  const load=useCallback(async()=>{
    if(request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");setStatus("");
    try{
      const response=await fetch(endpoint+(shared?"":"&scope="+scope),{cache:"no-store",signal:controller.signal});
      if(!response.ok)throw Error("MEMORY_READ");
      const body=await response.json();if(controller.signal.aborted)return;
      setNote(body.note);setValue(body.note?.content??"");setCanEdit(!shared||body.canEdit===true);setLoaded(true);
    }catch{if(!controller.signal.aborted)setError(t("memoryUnavailable"));}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  },[scope,t,endpoint,shared]);
  useEffect(()=>{void load();return()=>{request.current?.abort();request.current=null;};},[load]);
  async function discard(){return !dirty||(await confirmSensitiveAction({title:t("memoryDirty"),description:t("memoryDiscard"),confirmLabel:t("close"),tone:"warning"})).confirmed;}
  async function mutate(action:"save"|"delete"){
    if(!loaded||!canEdit||request.current||(!note&&action==="delete"))return;
    if(action==="save"&&(!dirty||!value.trim()||value.length>MEMORY_LIMIT))return;
    if(action==="delete"&&!(await confirmSensitiveAction({title:t("memoryDelete"),description:t(shared?"sharedMemoryDeleteConfirm":"memoryDeleteConfirm"),confirmLabel:t("memoryDelete"),tone:"warning"})).confirmed)return;
    if(shared&&action==="save"&&!(await confirmSensitiveAction({title:t("sharedMemoryTitle"),description:t("sharedMemoryConfirm"),confirmLabel:t("memorySave"),tone:"warning"})).confirmed)return;
    if(request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");setStatus("");
    try{
      const expected=note?{id:note.id,revision:note.revision}:null;
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(shared?(action==="save"?{action,expected,content:value,confirmed:true}:{action,expected,confirmed:true}):(action==="save"?{scope,action,expected,content:value}:{scope,action,expected,confirmed:true})),signal:controller.signal});
      if(controller.signal.aborted)return;
      if(response.status===409){setError(t("memoryConflict"));return;}
      if(!response.ok)throw Error("MEMORY_WRITE");
      const body=await response.json();if(controller.signal.aborted)return;
      setNote(body.note);setValue(body.note?.content??"");setStatus(t(action==="delete"?"memoryDeleted":"memorySaved"));
    }catch{if(!controller.signal.aborted)setError(t("memoryUnavailable"));}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  return <Dialog open title={t(shared?"sharedMemoryTitle":"memoryTitle")} description={t(shared?"sharedMemoryDescription":scope==="personal"?"memoryPersonal":"memoryEnterprise")} onClose={()=>{if(!busy)void discard().then(ok=>{if(ok)onClose();});}} className="max-w-xl">
    <div data-assistant-memory className="min-w-0 space-y-3">
      {onSwitch?<Button type="button" variant="outline" disabled={busy} onClick={()=>void discard().then(ok=>{if(ok)onSwitch();})}>{t(shared?"sharedMemoryBack":"sharedMemoryOpen")}</Button>:null}
      <p className="text-xs text-dtsc-muted">{t(shared?"sharedMemoryHelp":"memoryHelp")}</p>
      {shared&&loaded&&!canEdit?<p className="text-xs text-dtsc-muted">{t("sharedMemoryReadOnly")}</p>:null}
      {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
      {status?<p role="status" className="text-sm">{status}</p>:null}
      {loaded?<><label className="grid gap-1 text-sm font-semibold">{t("memoryContent")}<textarea data-assistant-memory-content value={value} maxLength={MEMORY_LIMIT} rows={8} disabled={busy} readOnly={!canEdit} onChange={e=>setValue(e.target.value)} className="min-h-32 w-full min-w-0 resize-y rounded-lg border border-dtsc-border bg-dtsc-page p-3 text-sm font-normal text-dtsc-ink"/></label><p className="text-xs text-dtsc-muted">{value.length} / {MEMORY_LIMIT}{dirty?" · "+t("memoryDirty"):""}</p>
      <div data-responsive-actions className="flex flex-wrap gap-2"><Button type="button" disabled={busy||!canEdit||!dirty||!value.trim()} onClick={()=>void mutate("save")}>{t("memorySave")}</Button><Button type="button" variant="outline" disabled={busy||!canEdit||!note} onClick={()=>void mutate("delete")}>{t("memoryDelete")}</Button></div>
      <p className="text-xs text-dtsc-muted">{t("memoryInsertHelp")}</p><Button type="button" variant="outline" disabled={busy||!note||dirty||!canInsert} onClick={()=>{if(note&&!dirty&&canInsert)onInsert(note.content);}}>{t("memoryInsert")}</Button>{!canInsert?<p className="text-xs text-dtsc-muted">{t("memoryDraftBlocked")}</p>:null}
      </>:null}
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void discard().then(ok=>{if(ok)void load();})}>{t(busy?"loading":"reload")}</Button>
    </div>
  </Dialog>;
}
