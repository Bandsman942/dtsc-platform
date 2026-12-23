"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";

export function MeetingMinutesExportActions({ organizationId, meetingId, groupId, version, locale }: { organizationId:string; meetingId:string; groupId?:string; version:number; locale?:string|null }) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  async function download(format:"pdf"|"docx"){
    if(busy)return;
    setBusy(true);setError(false);
    try{
      const query=new URLSearchParams({export:format,version:String(version),locale:locale==="en"?"en":"fr"});
      if(groupId)query.set("groupId",groupId);
      const response=await fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings/${encodeURIComponent(meetingId)}/coordination?${query}`,{cache:"no-store"});
      if(!response.ok)throw Error("MINUTES_EXPORT_FAILED");
      const blob=await response.blob();
      const url=URL.createObjectURL(blob);
      const anchor=document.createElement("a");
      anchor.href=url;anchor.download=`meeting-minutes-v${version}.${format}`;anchor.rel="noopener";
      document.body.appendChild(anchor);anchor.click();anchor.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setError(true);}
    finally{setBusy(false);}
  }
  return <div className="grid gap-1"><div className="flex flex-wrap gap-2">
    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void download("pdf")}><Download className="h-4 w-4"/>{enterpriseCoreT(locale,"meetings.export.pdf")}</Button>
    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void download("docx")}><Download className="h-4 w-4"/>{enterpriseCoreT(locale,"meetings.export.docx")}</Button>
  </div>{error?<p role="alert" className="text-xs text-red-700 dark:text-red-300">{enterpriseCoreT(locale,"meetings.export.error")}</p>:null}</div>;
}
