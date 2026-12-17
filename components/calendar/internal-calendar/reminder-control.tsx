"use client";
import { useRef,useState,type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { CALENDAR_REMINDER_MINUTES } from "@/lib/calendar-reminder-contract";
import { calendarWorkspaceText } from "./text";
import type { ProfessionalCalendarEvent } from "./types";
export function CalendarReminderControl({event,available,locale,onSaved}:{event:ProfessionalCalendarEvent;available:boolean;locale?:string|null;onSaved:(event:ProfessionalCalendarEvent)=>void}){
  const text=calendarWorkspaceText(locale),pending=useRef(false);
  const [minutes,setMinutes]=useState(event.reminderMinutes||0),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
  useToastMessage(message);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(pending.current)return;pending.current=true;setSaving(true);
    try{
      const response=await fetch("/api/calendar/events/"+encodeURIComponent(event.id)+"?calendarOperation=reminder",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({minutes})});
      const body=await response.json().catch(()=>null) as {event?:ProfessionalCalendarEvent;error?:string}|null;
      if(response.ok&&body?.event){onSaved(body.event);return;}
      setMessage(body?.error==="REMINDER_TOO_LATE"?text.periodReminderTooLate:body?.error==="REMINDER_DISABLED"?text.periodReminderUnavailable:text.saveFailed);
    }catch{setMessage(text.saveFailed);}finally{pending.current=false;setSaving(false);}
  }
  return <form onSubmit={submit} className="min-w-0 space-y-2 border-y border-dtsc-border py-3">
    <FormField label={text.periodReminderConfigured} hint={available?text.periodReminderOwnerHint:text.periodReminderUnavailable}>
      <select value={minutes} onChange={e=>setMinutes(Number(e.target.value))} className="min-h-11 w-full rounded-lg border border-dtsc-border bg-dtsc-surface px-2 text-sm text-dtsc-ink">{CALENDAR_REMINDER_MINUTES.map(value=><option key={value} value={value} disabled={!available&&value>0}>{value===0?text.periodReminderNone:value+" min"}</option>)}</select>
    </FormField>
    <Button type="submit" variant="outline" disabled={saving||minutes===(event.reminderMinutes||0)||(!available&&minutes>0)} aria-busy={saving}>{saving?text.periodSaving:text.periodReminderSave}</Button>
    {message?<p role="status" className="text-sm text-dtsc-muted">{message}</p>:null}
  </form>;
}
