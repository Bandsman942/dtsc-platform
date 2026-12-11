"use client";
import { useCallback,useEffect,useRef,useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/workspace/status-badge";
import { CollaborationFormattedText } from "@/components/chat/collaboration-formatted-text";
import { statusLabel,type EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { enterpriseCoreT, type EnterpriseCoreKey } from "@/lib/enterprise-core-i18n";
type ReviewCopyKey = Extract<EnterpriseCoreKey, `meetings.review.${string}`> extends infer Key ? Key extends `meetings.review.${infer Suffix}` ? Suffix : never : never;
type Review={id:string;revision:number;status:string;decisionComment?:string|null;approverUserId?:string};
type Data={required:boolean;canSubmit:boolean;submitted?:boolean;eventStatus?:string|null;version:{id:string;versionNumber:number;content?:string;contentFormat?:string;attendeeUserIds?:unknown;absentUserIds?:unknown}|null;runs:{id:string;status:string}[];requiredCount?:number;reviews:Review[];ownerReviews?:Review[]};
type Action={action:"SUBMIT";versionId:string}|{action:"RETRY";versionId:string;runId:string}|{action:"APPROVE"|"REJECT";versionId:string;approvalId:string;revision:number;reason?:string};
export function MeetingMinutesReviewPanel({endpoint,locale,members,draftKey}:{endpoint:string;locale?:string|null;members:EnterpriseChoice[];draftKey:string}){
  const url=endpoint+(endpoint.includes("?")?"&":"?")+"minutesReview=1";
  const [data,setData]=useState<Data|null>(null);
  const [opened,setOpened]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [reason,setReason]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const flight=useRef<AbortController|null>(null);
  const t=(key:ReviewCopyKey)=>enterpriseCoreT(locale,`meetings.review.${key}`);
  const load=useCallback(async(action?:Action)=>{
    if(flight.current)return;
    const controller=new AbortController();flight.current=controller;
    setBusy(true);setMessage("");setConfirmed(false);
    try{
      if(action){
        const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(action),signal:controller.signal});
        if(!res.ok)throw Error("REVIEW");
        if(!controller.signal.aborted){setReason("");setMessage(enterpriseCoreT(locale,"meetings.review.saved"));}
      }
      const res=await fetch(url,{cache:"no-store",signal:controller.signal});
      if(!res.ok)throw Error("REVIEW");
      const result=await res.json();
      if(!controller.signal.aborted)setData(result);
    }catch{if(!controller.signal.aborted){setData(null);setMessage(enterpriseCoreT(locale,"meetings.review.error"));}}
    finally{if(flight.current===controller){flight.current=null;setBusy(false);}}
  },[url,locale]);
  useEffect(()=>{if(opened)void load();return()=>{flight.current?.abort();flight.current=null;};},[opened,load,draftKey]);
  const names=(ids:unknown)=>Array.isArray(ids)?ids.filter((id):id is string=>typeof id==="string").map(id=>members.find(m=>m.id===id)?.label||t("member")).join(", ")||"—":"—";
  const version=data?.version;
  return <section data-meeting-minutes-review className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-dtsc-border p-3">
    <h4 className="font-semibold">{t("title")}</h4><p className="text-xs text-dtsc-muted">{t("help")}</p>
    <Button type="button" variant="outline" className="w-fit" aria-expanded={opened} onClick={()=>{setOpened(!opened);setData(null);setMessage("");setConfirmed(false);setReason("");setBusy(false);}}>{t(opened?"close":"open")}</Button>
    {opened?<div className="grid min-w-0 gap-2">
      <Button type="button" variant="outline" size="sm" className="w-fit" disabled={busy} onClick={()=>void load()}>{t("refresh")}</Button>
      {busy?<p role="status" className="text-xs text-dtsc-muted">{t("loading")}</p>:null}{message?<p role="status" className="text-sm break-words">{message}</p>:null}
      {data&&!data.required?<p className="text-xs text-dtsc-muted">{t("empty")}</p>:null}
      {data?.required&&version?<div className="grid min-w-0 gap-2">
        <p className="font-semibold">{t("version")} {version.versionNumber}</p>
        {data.canSubmit?<><p className="text-xs text-dtsc-muted">{t("submitHelp")} ({data.requiredCount||0})</p>{data.submitted?<p className="text-sm">{t("submitted")} {data.eventStatus?statusLabel(locale,data.eventStatus):""}</p>:<Button type="button" disabled={busy} className="w-fit" onClick={()=>void load({action:"SUBMIT",versionId:version.id})}>{t("submit")}</Button>}
          {data.runs.map((run,index)=><div key={run.id} className="flex flex-wrap items-center gap-2 text-sm"><p>{t("circuit")} {index+1}: <StatusBadge>{statusLabel(locale,run.status)}</StatusBadge></p>{["BLOCKED","FAILED"].includes(run.status)?<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void load({action:"RETRY",versionId:version.id,runId:run.id})}>{t("retry")}</Button>:null}</div>)}
          {data.ownerReviews?.map(review=><div key={review.id} className="rounded-lg border border-dtsc-border p-2 text-sm"><p>{names([review.approverUserId])} · <StatusBadge>{statusLabel(locale,review.status)}</StatusBadge></p>{review.decisionComment?<p className="whitespace-pre-wrap break-words">{review.decisionComment}</p>:null}</div>)}<p className="text-xs text-dtsc-muted">{t("publishHelp")}</p></>:null}
        {typeof version.content==="string"?<div className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-3"><div className="max-h-80 overflow-auto break-words">{version.contentFormat==="FORMATTED"?<CollaborationFormattedText content={version.content}/>:<p className="whitespace-pre-wrap break-words">{version.content}</p>}</div><p className="text-sm break-words">{t("present")}: {names(version.attendeeUserIds)}</p><p className="text-sm break-words">{t("absent")}: {names(version.absentUserIds)}</p></div>:null}
        {data.reviews.some(review=>review.status==="PENDING")?<><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} disabled={busy}/>{t("confirm")}</label><label className="grid gap-1 text-sm">{t("reason")}<textarea maxLength={3000} value={reason} onChange={event=>setReason(event.target.value)} disabled={busy} className="min-h-20 w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page p-2"/></label></>:null}
        {data.reviews.map(review=><div key={review.id} className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-2"><StatusBadge>{statusLabel(locale,review.status)}</StatusBadge>{review.decisionComment?<p className="whitespace-pre-wrap break-words text-sm">{review.decisionComment}</p>:null}{review.status==="PENDING"?<div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||!confirmed} onClick={()=>void load({action:"APPROVE",versionId:version.id,approvalId:review.id,revision:review.revision,reason:reason.trim()||undefined})}>{t("approve")}</Button><Button type="button" variant="outline" disabled={busy||!confirmed||!reason.trim()} onClick={()=>void load({action:"REJECT",versionId:version.id,approvalId:review.id,revision:review.revision,reason:reason.trim()})}>{t("reject")}</Button></div>:null}</div>)}
      </div>:null}
    </div>:null}
  </section>;
}
