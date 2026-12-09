"use client";
import {StudioSectionLabel} from "@/components/chat/assistant-studio-section-label";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {translate} from "@/lib/i18n";
import {artifactShareText,type ArtifactVersion,type ArtifactScope,type ArtifactShareTarget} from "@/lib/ai/assistant-artifact-contract";
export function AssistantArtifactSharePanel({scope,messageId,version,locale,disabled}:{scope:ArtifactScope;messageId:string;version:ArtifactVersion;locale:string;disabled:boolean}){
  const t=(key:string)=>translate(locale,"assistantArtifact."+key);
  const [targets,setTargets]=useState<ArtifactShareTarget[]|null>(null),[groupId,setGroupId]=useState(""),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState<"none"|"error"|"sent">("none");
  const lock=useRef(false);
  const clientId=useRef("");
  const group=targets?.find(g=>g.id===groupId);
  const preview=artifactShareText(version);
  async function load(){
    if(disabled||lock.current)return;
    lock.current=true;setBusy(true);setStatus("none");setConfirmed(false);setTargets(null);setGroupId("");
    try{
      const q=new URLSearchParams({operation:"artifact-share-targets",scope,messageId,revision:String(version.revision)});
      const response=await fetch("/api/chat/v2?"+q,{cache:"no-store"});
      if(!response.ok)throw Error("SHARE_TARGETS");
      const body=await response.json();setTargets(body.targets);
    }catch{setStatus("error");}finally{lock.current=false;setBusy(false);}
  }
  async function send(){
    if(disabled||lock.current||!confirmed||!group||status==="sent"||preview.length>4000)return;
    lock.current=true;setBusy(true);setStatus("none");
    if(!clientId.current)clientId.current=crypto.randomUUID();
    try{
      const response=await fetch("/api/collaborators/groups/"+encodeURIComponent(group.id)+"/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({content:"Artifact copy",messageType:"TEXT",clientMessageId:clientId.current,artifactShare:{scope,messageId,revision:version.revision,memberIds:group.members.map(m=>m.id),confirmed:true}})});
      if(!response.ok)throw Error("SHARE_FAILED");
      const body=await response.json();if(!body.ok||!body.message?.id)throw Error("SHARE_UNKNOWN");
      setStatus("sent");setConfirmed(false);
    }catch{setStatus("error");setConfirmed(false);}finally{lock.current=false;setBusy(false);}
  }
  return <details data-artifact-share className="min-w-0 rounded-xl border border-dtsc-border p-3">
    <summary className="min-h-11 cursor-pointer py-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2"><StudioSectionLabel kind="share">{t("shareTitle")}</StudioSectionLabel></summary>
    <p className="my-2 text-xs text-dtsc-muted">{t("shareHelp")}</p>
    <p className="text-sm font-medium">{t("shareVersion")} · {version.revision}</p>
    {preview.length>4000?<p className="text-xs">{t("shareLarge")}</p>:<>
      <pre className="my-2 max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-dtsc-page p-2 text-xs">{preview}</pre>
      <Button type="button" variant="outline" size="sm" disabled={disabled||busy} onClick={()=>void load()}>{t(busy&&!targets?"shareLoading":"shareFind")}</Button>
      {targets?.length?<label className="mt-2 grid min-w-0 gap-1 text-xs font-semibold">{t("shareGroup")}<select value={groupId} disabled={busy||disabled} className="min-h-11 min-w-0 max-w-full rounded-lg border border-dtsc-border bg-dtsc-page px-2" onChange={e=>{setGroupId(e.target.value);setConfirmed(false);setStatus("none");clientId.current="";}}><option value="">—</option>{targets.map(g=><option key={g.id} value={g.id}>{g.name} ({g.members.length})</option>)}</select></label>:targets?<p className="mt-2 text-xs">{t("shareNoGroups")}</p>:null}
      {group?<div className="mt-2 grid min-w-0 gap-2"><p className="text-xs font-semibold">{t("shareMembers")} ({group.members.length})</p><div className="max-h-32 overflow-y-auto text-xs [overflow-wrap:anywhere]">{group.members.map(m=><p key={m.id}>{m.name}</p>)}</div><label className="flex gap-2 text-xs"><input type="checkbox" checked={confirmed} disabled={busy||disabled||status==="sent"} onChange={e=>setConfirmed(e.target.checked)}/>{t("shareConfirm")}</label><Button type="button" disabled={disabled||busy||!confirmed||status==="sent"} onClick={()=>void send()}>{t(busy?"shareSending":"shareSend")}</Button></div>:null}
    </>}
    {status==="error"?<p role="alert" className="mt-2 text-xs text-rose-600 dark:text-rose-300">{t("shareError")}</p>:status==="sent"?<p role="status" className="mt-2 text-sm">{t("shareSent")}</p>:null}
  </details>;
}
