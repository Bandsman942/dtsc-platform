"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getExperienceCopy } from "@/lib/experience-i18n";
import { parseQuietTimeInput, quietTimeInput, type NotificationQuietHours } from "@/lib/notification-quiet-hours";
import { toastError, toastSuccess } from "@/lib/client-toast";

export function NotificationQuietHoursSettings({initial,locale,timezone}:{initial:NotificationQuietHours;locale:string;timezone:string}) {
  const copy=getExperienceCopy(locale).notificationCenter;
  const [enabled,setEnabled]=useState(initial.notificationQuietStartMinute!==null&&initial.notificationQuietEndMinute!==null);
  const [start,setStart]=useState(quietTimeInput(initial.notificationQuietStartMinute??1320));
  const [end,setEnd]=useState(quietTimeInput(initial.notificationQuietEndMinute??420));
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const a=parseQuietTimeInput(start),b=parseQuietTimeInput(end);
  const invalid=enabled&&(a===null||b===null||a===b);
  async function save(){
    if(lock.current||invalid)return;
    lock.current=true;setBusy(true);
    try{
      const response=await fetch("/api/account/notification-quiet-hours",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(enabled?{enabled:true,start:a,end:b}:{enabled:false})});
      if(!response.ok)throw Error("preference refused");
      toastSuccess(copy.quietSaved);
    }catch{toastError(copy.error);}
    finally{lock.current=false;setBusy(false);}
  }
  return <form data-notification-quiet-hours className="min-w-0 space-y-3" onSubmit={e=>{e.preventDefault();void save();}} aria-busy={busy}>
    <p className="text-sm text-dtsc-muted">{copy.quietHelp}</p>
    <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-dtsc-ink"><input type="checkbox" className="h-5 w-5 accent-cyan-600" checked={enabled} disabled={busy} onChange={e=>setEnabled(e.target.checked)}/>{copy.quietEnable}</label>
    {enabled?<div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
      <label className="min-w-0 space-y-1 text-sm text-dtsc-ink"><span>{copy.quietStart}</span><Input type="time" required value={start} disabled={busy} onChange={e=>setStart(e.target.value)}/></label>
      <label className="min-w-0 space-y-1 text-sm text-dtsc-ink"><span>{copy.quietEnd}</span><Input type="time" required value={end} disabled={busy} onChange={e=>setEnd(e.target.value)}/></label>
    </div>:null}
    <p className="break-words text-xs text-dtsc-muted">{copy.quietTimezone} : {timezone}</p>
    {invalid?<p role="alert" className="text-sm text-dtsc-muted">{copy.quietInvalid}</p>:null}
    <Button type="submit" disabled={busy||invalid}>{busy?copy.busy:copy.quietSave}</Button>
  </form>;
}
