"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ImageIcon, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { collaborationExperienceT } from "@/lib/collaboration-experience-i18n";

export function isInlineCollaborationImage(mimeType:string){return ["image/jpeg","image/png","image/webp"].includes(mimeType.toLowerCase());}
type ImageAttachment={id:string;originalName:string;mimeType:string;sizeBytes:number;status:string};
export function CollaborationImageAttachment({attachment,locale}:{attachment:ImageAttachment;locale?:string|null}){
  const t=(key:Parameters<typeof collaborationExperienceT>[1])=>collaborationExperienceT(locale,key);
  const root=useRef<HTMLDivElement>(null),controllerRef=useRef<AbortController|null>(null);
  const [url,setUrl]=useState("");
  const [state,setState]=useState<"idle"|"loading"|"ready"|"error">("idle");
  const [open,setOpen]=useState(false);
  const load=useCallback(async()=>{
    controllerRef.current?.abort();
    const controller=new AbortController();controllerRef.current=controller;
    setState("loading");setUrl("");
    try{
      const response=await fetch("/api/collaborators/attachments/"+encodeURIComponent(attachment.id),{cache:"no-store",signal:controller.signal});
      const body=await response.json();
      if(controller.signal.aborted)return;
      if(!response.ok||typeof body?.url!=="string"||body.mimeType!==attachment.mimeType||!isInlineCollaborationImage(body.mimeType))throw Error("IMAGE_UNAVAILABLE");
      const signed=new URL(body.url);
      if(signed.protocol!=="https:"&&!(signed.protocol==="http:"&&["localhost","127.0.0.1"].includes(signed.hostname)))throw Error("IMAGE_UNAVAILABLE");
      setUrl(signed.href);setState("ready");
    }catch{if(!controller.signal.aborted)setState("error");}
  },[attachment.id,attachment.mimeType]);
  useEffect(()=>{
    const node=root.current;
    if(!node)return;
    if(typeof IntersectionObserver==="undefined"){void load();return()=>controllerRef.current?.abort();}
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();void load();}},{rootMargin:"160px"});
    observer.observe(node);
    return()=>{observer.disconnect();controllerRef.current?.abort();};
  },[load]);
  const failed=()=>{setUrl("");setState("error");};
  return <div ref={root} data-collaboration-image-attachment className="w-72 min-w-0 max-w-full rounded-xl">
    {state==="ready"&&url?<button type="button" aria-label={t("messageImageOpen")+": "+attachment.originalName} onClick={()=>setOpen(true)} className="block w-full min-w-0 max-w-full rounded-xl focus-visible:outline focus-visible:outline-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- private signed URLs must bypass shared Next image caching */}
      <img src={url} alt={attachment.originalName} decoding="async" referrerPolicy="no-referrer" onError={failed} className="block max-h-80 w-full max-w-full rounded-xl object-contain"/>
    </button>:<div role="status" className="flex min-h-24 min-w-0 flex-wrap items-center gap-2 rounded-xl border border-current/20 p-3 text-xs"><ImageIcon aria-hidden="true" className="h-5 w-5 shrink-0"/><span className="min-w-0 flex-1 break-words">{attachment.originalName}<span className="block opacity-80">{t(state==="error"?"messageImageUnavailable":"messageImageLoading")}</span></span>{state==="error"?<Button type="button" variant="outline" size="sm" onClick={()=>void load()}><RefreshCw className="h-4 w-4"/>{t("messageImageRetry")}</Button>:null}</div>}
    <Dialog open={open} title={t("messageImageTitle")} description={attachment.originalName} className="max-w-5xl" onClose={()=>setOpen(false)}>
      {state==="ready"&&url?<div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- direct signed URL is intentionally not optimized */}
        <img src={url} alt={attachment.originalName} referrerPolicy="no-referrer" onError={failed} className="mx-auto max-h-[65dvh] max-w-full object-contain"/>
        <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="break-words text-sm font-semibold text-cyan-700 dark:text-cyan-300 underline">{t("messageImageOriginal")}</a>
      </div>:<div role="status" className="space-y-2 text-sm"><p>{t(state==="error"?"messageImageUnavailable":"messageImageLoading")}</p>{state==="error"?<Button type="button" onClick={()=>void load()}>{t("messageImageRetry")}</Button>:null}</div>}
    </Dialog>
  </div>;
}
