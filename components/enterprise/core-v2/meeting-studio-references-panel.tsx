"use client";
import { useCallback,useEffect,useRef,useState } from "react";
import { Button } from "@/components/ui/button";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";

type Version={id:string;title:string;revision:number;createdAt:string};
type Data={links:Version[];candidates:Version[];truncated:boolean;canLink:boolean};

export function MeetingStudioReferencesPanel({endpoint,locale}:{endpoint:string;locale?:string|null}){
  const url=endpoint+(endpoint.includes("?")?"&":"?")+"studio=1";
  const [expanded,setExpanded]=useState(false);
  const [data,setData]=useState<Data|null>(null);
  const [selected,setSelected]=useState("");
  const [preview,setPreview]=useState<(Version&{content:string})|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const flight=useRef<AbortController|null>(null);
  const load=useCallback(async(action?:"LINK"|"UNLINK"|"PREVIEW",id?:string)=>{
    if(flight.current)return;
    const controller=new AbortController();flight.current=controller;
    setBusy(true);setError(false);setPreview(null);
    try{
      if(action==="PREVIEW"){
        const res=await fetch(url+"&artifactVersionId="+encodeURIComponent(id||""),{cache:"no-store",signal:controller.signal});
        const body=await res.json();
        if(!res.ok||!body.preview)throw Error("STUDIO");
        if(!controller.signal.aborted)setPreview(body.preview);
        return;
      }
      if(action){
        const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,artifactVersionId:id}),signal:controller.signal});
        if(!res.ok)throw Error("STUDIO");
      }
      const response=await fetch(url,{cache:"no-store",signal:controller.signal});
      const body=await response.json();
      if(!response.ok||!Array.isArray(body.links)||!Array.isArray(body.candidates))throw Error("STUDIO");
      if(!controller.signal.aborted){setData(body);setSelected("");}
    }catch{if(!controller.signal.aborted){setError(true);setData(null);setSelected("");}}
    finally{if(flight.current===controller){flight.current=null;setBusy(false);}}
  },[url]);
  useEffect(()=>()=>{flight.current?.abort();flight.current=null;},[url]);
  const t=(key:"title"|"help"|"open"|"close"|"refresh"|"choose"|"link"|"unlink"|"preview"|"empty"|"partial"|"error"|"loading")=>enterpriseCoreT(locale,`meetings.studio.${key}`);
  const linked=new Set(data?.links.map(v=>v.id)||[]);
  const candidates=data?.candidates.filter(v=>!linked.has(v.id))||[];
  return <section data-meeting-studio-references className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-dtsc-border p-3">
    <h4 className="font-semibold">{t("title")}</h4><p className="text-xs text-dtsc-muted">{t("help")}</p>
    <Button type="button" variant="outline" className="w-fit" aria-expanded={expanded} onClick={()=>{if(expanded){flight.current?.abort();flight.current=null;setBusy(false);setData(null);setPreview(null);setSelected("");setError(false);setExpanded(false);}else{setExpanded(true);void load();}}}>{t(expanded?"close":"open")}</Button>
    {expanded?<div className="grid min-w-0 gap-2">
      {busy?<p role="status" className="text-xs text-dtsc-muted">{t("loading")}</p>:null}
      {error?<p role="alert" className="text-sm text-red-700 dark:text-red-300">{t("error")}</p>:null}
      <Button type="button" size="sm" variant="outline" disabled={busy} className="w-fit" onClick={()=>void load()}>{t("refresh")}</Button>
      {data?.canLink?<div className="grid min-w-0 gap-2"><label className="grid min-w-0 gap-1 text-sm">{t("choose")}<select value={selected} onChange={event=>setSelected(event.target.value)} disabled={busy} className="min-h-11 w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2"><option value="">{t("choose")}</option>{candidates.map(v=><option key={v.id} value={v.id}>{v.title} · v{v.revision}</option>)}</select></label><Button type="button" size="sm" disabled={busy||!selected} className="w-fit" onClick={()=>void load("LINK",selected)}>{t("link")}</Button>{data.truncated?<p className="text-xs text-dtsc-muted">{t("partial")}</p>:null}</div>:null}
      {data&&!data.links.length?<p className="text-xs text-dtsc-muted">{t("empty")}</p>:null}
      {data?.links.map(v=><div key={v.id} className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-2"><p className="break-words text-sm font-semibold">{v.title} · v{v.revision}</p><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void load("PREVIEW",v.id)}>{t("preview")}</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void load("UNLINK",v.id)}>{t("unlink")}</Button></div>{preview?.id===v.id?<pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-dtsc-page p-3 text-xs">{preview.content}</pre>:null}</div>)}
    </div>:null}
  </section>;
}
