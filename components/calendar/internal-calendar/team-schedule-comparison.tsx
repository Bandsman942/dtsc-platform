"use client";
import {useEffect,useState} from "react";
import {ChevronLeft,ChevronRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {calendarCivilKey,calendarPeriod,addCalendarDays,isCalendarCivilDate,moveCalendarPeriod} from "@/lib/calendar-period";
import {userTimeZone} from "@/lib/user-format";
import {formatAvailabilityCivilDate} from "./format";
import {calendarWorkspaceText} from "./text";
import type {ProfessionalCalendarCollaborator} from "./types";
import type {OwnScheduleDay} from "./time-grid";

type Schedule={collaboratorId:string;timezone:string;partial:boolean;days:OwnScheduleDay[]};
const rangeTime=(minute:number)=>String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");

export function TeamScheduleComparison({collaborators,locale,timezone,revision}:{collaborators:ProfessionalCalendarCollaborator[];locale?:string|null;timezone?:string|null;revision:number}){
  const text=calendarWorkspaceText(locale),zone=userTimeZone({timezone});
  const [anchor,setAnchor]=useState(()=>calendarCivilKey(new Date(),zone));
  const [selected,setSelected]=useState<string[]>([]);
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<{key:string;schedules:Schedule[];error:boolean}|null>(null);
  const period=calendarPeriod(anchor,"week"),start=period.start,end=addCalendarDays(period.end,-1);
  const key=JSON.stringify([selected,start,end,revision,retry]);
  useEffect(()=>{
    if(!selected.length)return;
    const controller=new AbortController();
    const params=new URLSearchParams({projection:"team-schedule",start,end});
    for(const id of selected)params.append("collaboratorId",id);
    void(async()=>{
      try{
        const response=await fetch("/api/calendar?"+params,{cache:"no-store",signal:controller.signal});
        if(!response.ok)throw Error("schedule-read");
        const body=await response.json() as {schedules?:Schedule[]};
        if(!Array.isArray(body.schedules)||body.schedules.length!==selected.length||body.schedules.some(item=>!selected.includes(item.collaboratorId)||!Array.isArray(item.days)))throw Error("schedule-response");
        if(!controller.signal.aborted)setResult({key,schedules:body.schedules,error:false});
      }catch{if(!controller.signal.aborted)setResult({key,schedules:[],error:true});}
    })();
    return()=>controller.abort();
  },[key,selected,start,end]);
  const current=result?.key===key?result:null;
  return <section data-calendar-team-schedule aria-label={text.periodTeamSchedule} className="min-w-0 border-b border-dtsc-border pb-4">
    <h2 className="text-lg font-semibold text-dtsc-ink">{text.periodTeamSchedule}</h2>
    <p className="mt-1 text-sm text-dtsc-muted">{text.periodTeamScheduleHint}</p>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="icon" aria-label={text.periodTeamPreviousWeek} onClick={()=>setAnchor(value=>moveCalendarPeriod(value,"week",-1))}><ChevronLeft aria-hidden="true"/></Button>
      <Input aria-label={text.specificDate} type="date" min="1900-01-01" max="2100-12-31" value={anchor} onChange={event=>{if(isCalendarCivilDate(event.target.value))setAnchor(event.target.value);}} className="w-auto max-w-full"/>
      <Button type="button" variant="outline" size="icon" aria-label={text.periodTeamNextWeek} onClick={()=>setAnchor(value=>moveCalendarPeriod(value,"week",1))}><ChevronRight aria-hidden="true"/></Button>
      <span className="text-xs text-dtsc-muted">{formatAvailabilityCivilDate(start,locale)} – {formatAvailabilityCivilDate(end,locale)}</span>
    </div>
    <label className="mt-3 block text-sm font-medium text-dtsc-ink" htmlFor="calendar-team-member">{text.periodTeamScheduleChoose}</label>
    <select id="calendar-team-member" value="" disabled={selected.length>=3} onChange={event=>{const id=event.target.value;if(id&&!selected.includes(id)&&selected.length<3)setSelected(values=>[...values,id]);}} className="mt-1 min-h-11 w-full max-w-md rounded-lg border border-dtsc-border bg-dtsc-surface px-2 text-sm text-dtsc-ink">
      <option value="">{text.periodTeamScheduleChoose}</option>
      {collaborators.filter(item=>!selected.includes(item.id)).map(item=><option key={item.id} value={item.id}>{item.fullName}</option>)}
    </select>
    <div className="mt-2 flex flex-wrap gap-2">{selected.map(id=><Button key={id} type="button" variant="outline" onClick={()=>setSelected(values=>values.filter(value=>value!==id))}>{collaborators.find(item=>item.id===id)?.fullName||text.collaborator} ×</Button>)}</div>
    {selected.length>0&&!current?<p role="status" className="mt-3 text-sm text-dtsc-muted">{text.periodScheduleLoading}</p>:null}
    {selected.length>0&&current?.error?<div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm">{text.periodScheduleFailed}<Button variant="outline" type="button" onClick={()=>setRetry(value=>value+1)}>{text.refresh}</Button></div>:null}
    {selected.length>0&&current&&!current.error?<div className="mt-3 grid min-w-0 gap-3 lg:grid-cols-3">
      {current.schedules.map(schedule=><article key={schedule.collaboratorId} className="min-w-0 border-t border-dtsc-border pt-2">
        <h3 className="break-words font-semibold text-dtsc-ink">{collaborators.find(item=>item.id===schedule.collaboratorId)?.fullName||text.collaborator}</h3>
        <p className="text-xs text-dtsc-muted">{schedule.timezone}</p>
        {schedule.partial?<p role="status" className="mt-2 text-sm text-dtsc-muted">{text.periodSchedulePartial}</p>:<dl className="mt-2 divide-y divide-dtsc-border">
          {schedule.days.map(day=><div key={day.day} className="py-2 text-sm"><dt className="font-medium text-dtsc-ink">{formatAvailabilityCivilDate(day.day,locale)}</dt><dd className="text-dtsc-muted">{day.available.length?text.periodScheduleAvailable+" "+day.available.map(range=>rangeTime(range.start)+"–"+rangeTime(range.end)).join(", "):text.periodScheduleNoAvailability}</dd>{day.blocked.length?<dd className="text-dtsc-muted">{text.periodScheduleBlocked} {day.blocked.map(range=>rangeTime(range.start)+"–"+rangeTime(range.end)).join(", ")}</dd>:null}</div>)}
        </dl>}
      </article>)}
    </div>:null}
  </section>;
}
