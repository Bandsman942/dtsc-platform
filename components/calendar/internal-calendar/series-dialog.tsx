"use client";
import { useRef,useState,type FormEvent } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { resolveCalendarCivilInstant } from "@/lib/calendar-period";
import { userTimeZone } from "@/lib/user-format";
import { CALENDAR_REMINDER_MINUTES } from "@/lib/calendar-reminder-contract";
import { calendarWorkspaceText } from "./text";
import type { ProfessionalCalendarEvent } from "./types";

export function CalendarSeriesDialog({locale,timezone,reminderAvailable,onClose,onSaved}:{locale?:string|null;timezone?:string|null;reminderAvailable?:boolean;onClose:()=>void;onSaved:(event:ProfessionalCalendarEvent,count:number)=>void}){
  const text=calendarWorkspaceText(locale),zone=userTimeZone({timezone});
  const pending=useRef(false);
  const key=useRef<{payload:string;id:string}|null>(null);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  const [override,setOverride]=useState(false);
  const [allow,setAllow]=useState(false);
  useToastMessage(message);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(pending.current)return;
    const form=new FormData(event.currentTarget);
    const startDateTime=resolveCalendarCivilInstant(String(form.get("start")||""),zone);
    const endDateTime=resolveCalendarCivilInstant(String(form.get("end")||""),zone);
    if(!startDateTime||!endDateTime||Date.parse(endDateTime)<=Date.parse(startDateTime)){setMessage(text.periodInvalidTime);return;}
    const payload={title:String(form.get("title")||""),description:String(form.get("description")||""),startDateTime,endDateTime,reminderMinutes:Number(form.get("reminderMinutes")||0),recurrence:{frequency:String(form.get("frequency")),interval:Number(form.get("interval")),count:Number(form.get("count"))}};
    const serialized=JSON.stringify(payload);
    if(key.current?.payload!==serialized){key.current={payload:serialized,id:crypto.randomUUID()};}
    pending.current=true;setSaving(true);setMessage("");
    try{
      const response=await fetch("/api/calendar?calendarOperation=series",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,requestId:key.current.id,allowConflicts:override&&allow})});
      const body=await response.json().catch(()=>null) as {event?:ProfessionalCalendarEvent;count?:number;error?:string;occurrence?:number;canOverride?:boolean}|null;
      if(response.ok&&body?.event&&typeof body.count==="number"){onSaved(body.event,body.count);return;}
      if(body?.error==="SERIES_CONFLICT"){setOverride(Boolean(body.canOverride));setAllow(false);setMessage(text.periodSeriesConflict+" "+(body.occurrence||""));return;}
      setMessage(body?.error==="REMINDER_TOO_LATE"?text.periodReminderTooLate:body?.error==="REMINDER_DISABLED"?text.periodReminderUnavailable:body?.error==="INVALID_SERIES"?text.periodSeriesInvalid:body?.error==="SERIES_ALREADY_REGISTERED"?text.periodSeriesRegistered:text.saveFailed);
    }catch{setMessage(text.saveFailed);}
    finally{pending.current=false;setSaving(false);}
  }
  return <Dialog open title={text.periodNewSeries} description={text.periodSeriesHelp} onClose={()=>{if(!pending.current)onClose();}} className="max-w-2xl">
    <form onSubmit={submit} onChange={event=>{if((event.target as HTMLInputElement).name!=="allow"){setOverride(false);setAllow(false);}}} className="grid min-w-0 gap-3">
      <FormField label={text.eventTitle}><Input name="title" minLength={3} maxLength={180} required/></FormField>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2"><FormField label={text.start} hint={zone}><Input name="start" type="datetime-local" required/></FormField><FormField label={text.end} hint={zone}><Input name="end" type="datetime-local" required/></FormField></div>
      <FormField label={text.descriptionAgenda}><textarea name="description" maxLength={2000} className="min-h-20 min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page p-2 text-sm"/></FormField>
      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        <FormField label={text.periodSeriesFrequency}><select name="frequency" className="min-h-11 w-full rounded-lg border border-dtsc-border bg-dtsc-surface px-2"><option value="DAILY">{text.periodSeriesDaily}</option><option value="WEEKLY">{text.periodSeriesWeekly}</option><option value="MONTHLY">{text.periodSeriesMonthly}</option></select></FormField>
        <FormField label={text.periodSeriesInterval}><Input name="interval" type="number" min={1} max={4} defaultValue={1} required/></FormField>
        <FormField label={text.periodSeriesCount}><Input name="count" type="number" min={2} max={8} defaultValue={4} required/></FormField>
      </div>
      {reminderAvailable?<FormField label={text.periodReminderConfigured} hint={text.periodReminderOwnerHint}><select name="reminderMinutes" defaultValue="0" className="min-h-11 w-full rounded-lg border border-dtsc-border bg-dtsc-surface px-2">{CALENDAR_REMINDER_MINUTES.map(minutes=><option key={minutes} value={minutes}>{minutes===0?text.periodReminderNone:minutes+" min"}</option>)}</select></FormField>:null}
      {message?<p role="alert" className="text-sm text-dtsc-ink">{message}</p>:null}
      {override?<label className="flex items-start gap-2 text-sm"><input name="allow" type="checkbox" checked={allow} onChange={event=>setAllow(event.target.checked)}/>{text.allowWarnings}</label>:null}
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={onClose} disabled={saving}>{text.cancel}</Button><Button type="submit" disabled={saving} aria-busy={saving}>{saving?text.periodSaving:text.periodCreateSeries}</Button></div>
    </form>
  </Dialog>;
}
