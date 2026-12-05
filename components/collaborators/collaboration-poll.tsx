"use client";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Dialog} from "@/components/ui/dialog";
import {Input} from "@/components/ui/input";
import {translate} from "@/lib/i18n";
import {collaborationPollSchema,parseCollaborationPoll,type PollResult} from "@/lib/collaboration-poll";
const tr=(locale:string|null|undefined,key:string)=>translate(locale==="en"?"en":"fr","assistantArtifact."+key);
export function CollaborationPollComposer({groupId,locale,onCreated,disabled}:{groupId:string;locale:string|null|undefined;onCreated:()=>void|Promise<void>;disabled:boolean}){
  const t=(key:string)=>tr(locale,key);
  const [open,setOpen]=useState(false),[question,setQuestion]=useState(""),[options,setOptions]=useState(["",""]),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const pending=useRef<{id:string;content:string}|null>(null),lock=useRef(false);
  const parsed=collaborationPollSchema.safeParse({question,options});
  async function create(){
    if(!parsed.success||lock.current||disabled)return;
    lock.current=true;setBusy(true);setError("");
    const content=JSON.stringify(parsed.data),clientMessageId=pending.current?.content===content?pending.current.id:crypto.randomUUID();
    pending.current={id:clientMessageId,content};
    try{
      const response=await fetch("/api/collaborators/groups/"+encodeURIComponent(groupId)+"/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messageType:"POLL",content,clientMessageId})});
      if(!response.ok){setError(t("pollError"));return;}
      pending.current=null;setOpen(false);setQuestion("");setOptions(["",""]);await onCreated();
    }catch{setError(t("pollError"));}
    finally{lock.current=false;setBusy(false);}
  }
  return <><Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={()=>setOpen(true)}>{t("pollCreate")}</Button>
    <Dialog open={open} title={t("pollCreate")} onClose={()=>{if(!busy)setOpen(false);}} className="max-w-lg">
      <div className="space-y-2"><p className="text-xs text-dtsc-muted">{t("pollHelp")}</p>
      <label className="grid gap-1 text-sm">{t("pollQuestion")}<Input value={question} maxLength={240} disabled={busy} onChange={e=>setQuestion(e.target.value)}/></label>
      {options.map((option,i)=><div key={i} className="flex items-end gap-2"><label className="grid min-w-0 flex-1 gap-1 text-sm">{t("formOption")} {i+1}<Input value={option} maxLength={100} disabled={busy} onChange={e=>setOptions(options.map((v,j)=>i===j?e.target.value:v))}/></label><Button type="button" variant="outline" size="sm" disabled={busy||options.length<=2} onClick={()=>setOptions(options.filter((_,j)=>j!==i))}>{t("widgetRemove")}</Button></div>)}
      <Button type="button" variant="outline" size="sm" disabled={busy||options.length>=8} onClick={()=>setOptions([...options,""])}>{t("formAddOption")}</Button>
      {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
      <Button type="button" disabled={disabled||busy||!parsed.success} onClick={()=>void create()}>{t("pollPublish")}</Button></div>
    </Dialog></>;
}
export function CollaborationPollCard({messageId,content,locale}:{messageId:string;content:string;locale:string|null|undefined}){
  const t=(key:string)=>tr(locale,key);
  const poll=parseCollaborationPoll(content);
  const [result,setResult]=useState<PollResult|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const lock=useRef(false);
  async function request(option?:number|null){
    if(lock.current)return;lock.current=true;setBusy(true);setError("");
    try{
      const response=await fetch("/api/collaborators/messages/"+encodeURIComponent(messageId)+"?operation=poll",option===undefined?{cache:"no-store"}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({option})});
      if(!response.ok){setError(t("pollError"));setResult(null);return;}
      setResult(await response.json() as PollResult);
    }catch{setError(t("pollError"));setResult(null);}
    finally{lock.current=false;setBusy(false);}
  }
  if(!poll)return <p>{t("pollError")}</p>;
  return <div data-collaboration-poll className="min-w-0 space-y-2 rounded-lg border border-dtsc-border bg-dtsc-surface p-2 text-dtsc-ink [overflow-wrap:anywhere]">
    <p className="font-semibold">{poll.question}</p>
    {poll.options.map((option,i)=><div key={i} className="space-y-1"><Button type="button" size="sm" variant="outline" disabled={busy} aria-pressed={result?.own===i} className="h-auto min-h-10 w-full justify-start whitespace-normal text-left" onClick={()=>void request(i)}>{result?.own===i?"✓ ":""}{option}</Button>{result?<><div className="h-1.5 overflow-hidden rounded-full bg-dtsc-soft"><div className="h-full rounded-full bg-cyan-600" style={{width:(result.total?(result.counts[i]??0)/result.total*100:0)+"%"}}/></div><p className="text-xs text-dtsc-muted">{result.counts[i]??0} · {result.total?Math.round((result.counts[i]??0)/result.total*100):0}%</p></>:null}</div>)}
    {result?<p className="text-xs text-dtsc-muted">{t("pollVotes")} : {result.total}</p>:null}
    <div className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void request()}>{t("pollRefresh")}</Button>{result?.own!=null?<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void request(null)}>{t("pollWithdraw")}</Button>:null}</div>
    {error?<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{error}</p>:null}
  </div>;
}
