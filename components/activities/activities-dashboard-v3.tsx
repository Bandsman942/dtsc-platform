"use client";

import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, CheckCircle2, ChevronDown, CircleAlert, Clock3, Columns3, List, ListChecks, PlayCircle, Plus, Search, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { ActivityDetailV2 } from "@/components/activities/activity-detail-v2";
import { WorkPrestationsPanelV2 } from "@/components/activities/work-prestations-panel-v2";
import { BlockerDialog, ReportDialog, RequestDialog, WorkflowDialog } from "@/components/activities/activity-forms";
import type { CollaboratorOption } from "@/components/activities/activity-types";
import { Dialog } from "@/components/ui/dialog";
import { ListControls } from "@/components/ui/list-controls";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { ContextualUserGuide } from "@/components/user-guides/contextual-user-guide";
import { BusinessList } from "@/components/workspace/business-list";
import { ContextActions } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleMetrics } from "@/components/workspace/module-metrics";
import { ModuleContent, ModuleHeader, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { activityUrl, activityViews, allowedTaskSteps, groupingKeys, liveStates, PAGE_SIZE, readActivityFilters, taskLanes, weekOf, type ActivityFilters, type ActivitySnapshot, type ActivityView, type WorkspaceItem } from "@/lib/activities-workspace";
import { useSmartList } from "@/lib/hooks/use-smart-list";
import { translateActivities, type ActivitiesKey } from "@/lib/i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { ITERATION04_USER_GUIDES } from "@/lib/user-guides/iteration04-guides";
import { userLocale } from "@/lib/user-format";
import { ActivityReport } from "./activity-report";
import "./activities-workspace.css";

type Slip={id:string;periodStart:string;periodEnd:string;status:string;grossAmount:string;netAmount:string;bonusAmount:string;deductionAmount:string;approvedWorkMinutes:number|null;bonusReason:string|null;deductionReason:string|null;workCoverage:string|null;href:string|null};
type Props={
  currentUserId:string;currentUserRole:string;locale?:string|null;timezone:string;position:string;canTeam:boolean;
  filters:ActivityFilters;snapshot:ActivitySnapshot;item:WorkspaceItem|null;unavailable:boolean;
  history:{from:string|null;to:string;at:string;actor:string|null;reason:string|null}[];historyPage:number;
  collaborators:CollaboratorOption[];operations:CollaboratorOption[];payslips:Slip[];
};
type DeskKey=Extract<ActivitiesKey,`desk.${string}`> extends `desk.${infer K}`?K:never;
type Form="request"|"workflows"|"report"|"blocker"|"more"|null;
type Change={row:WorkspaceItem;status:string};
function normalizeSearch(value:string) {return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()}
function matchesFilters(label:string,query:string){return normalizeSearch(label).includes(normalizeSearch(query))}
function columnForStatus(lane:string) {const index=taskLanes.findIndex(status=>status===lane);return index<0?99:index}
function buildColumns(data:ActivitySnapshot,f:ActivityFilters,locale?:string|null) {
  const lanes=new Set(Object.keys(data.lanes));
  if(f.view==="tasks" && f.group==="status" && !f.status) taskLanes.forEach(status=>lanes.add(status));
  return [...lanes].sort((a,b)=>columnForStatus(a)-columnForStatus(b)||a.localeCompare(b,userLocale({locale})));
}

export function ActivitiesDashboardV3(props:Props) {
  const {currentUserId,currentUserRole,locale,position,canTeam,filters:f,snapshot:data,item,collaborators,operations,payslips,history,historyPage}=props;
  const router=useRouter();
  const [pending,start]=useTransition();
  const t=useCallback((key:ActivitiesKey)=>translateActivities(locale,key),[locale]);
  const d=(key:DeskKey)=>t(`desk.${key}` as ActivitiesKey);
  const date=(day:string)=>new Date(day).toLocaleDateString(userLocale({locale}),{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  const time=(minutes:number)=>Math.floor(minutes/60)+" h "+String(minutes%60).padStart(2,"0");
  const label=(code:string)=>formatEnumLabelForLocale(code,locale);
  const state=(code:string)=>code==="REJECTED" && (f.view==="tasks" || f.view==="day") ? d("flag") : label(code);
  const laneTitle=(key:string)=>{
    if(key==="NONE") return d("other");
    if(f.group==="entityType") return d(key as DeskKey);
    if(f.group==="progress") return t(({STARTING:"progress.starting",STARTED:"progress.inProgress",ADVANCED:"progress.advanced",COMPLETE:"progress.complete"} as Record<string,ActivitiesKey>)[key]??"grouping.progress");
    return state(key);
  };
  const [form,setForm]=useState<Form>(null);
  const [related,setRelated]=useState<WorkspaceItem|null>(null);
  const [draft,setDraft]=useState(f.q);
  const [showFilters,setFilters]=useState(false);
  const [saved,setSaved]=useState<ActivityFilters|null>(null);
  const [change,setChange]=useState<Change|null>(null);
  const [reason,setReason]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [tab,setTab]=useState<"execute"|"discussion"|"history">("execute");
  const lock=useRef(false);
  const search=useRef<HTMLDivElement>(null);
  const drag=useRef<WorkspaceItem|null>(null);
  const storageKey=`dtsc:activities:${currentUserId}:filter`;
  const board=f.mode==="kanban";
  const day=f.view==="day";
  const week=weekOf(data.today);
  const directory=useSmartList({items:[...activityViews],pageSize:activityViews.length,getSearchText:(v:ActivityView)=>d(v)});
  const tasks=day || f.view==="tasks";
  const active=!!((showFilters&&f.q)||f.start||f.end||f.priority||f.owner||f.status||f.lane);
  const pageSize=day?6:PAGE_SIZE;
  const filteredPages=Math.max(1,Math.ceil(data.filtered/pageSize));
  const canBoard=!day && f.view!=="reports";
  const loading=busy||pending;
  useToastMessage(message);
  const navigate=useCallback((url:string,replace=false)=>{
    start(()=>{if(replace) router.replace(url,{scroll:false}); else router.push(url,{scroll:false})});
  },[router]);
  const go=(change:Partial<ActivityFilters>)=>navigate(activityUrl(f,change));
  function pick(view:ActivityView) {
    setForm(null); setFilters(false); setDraft(""); directory.setQuery("");
    navigate(activityUrl(readActivityFilters({view,scope:f.scope})));
  }
  useEffect(()=>{
    try {
      const raw=localStorage.getItem(storageKey);
      setSaved(raw?readActivityFilters(Object.fromEntries(new URLSearchParams(raw))):null);
    } catch {setSaved(null)}
  },[storageKey]);
  useEffect(()=>{setDraft(f.q)},[f.q,f.view]);
  useEffect(()=>{
    if(item || pending || draft.trim()===f.q) return;
    const timer=setTimeout(()=>navigate(activityUrl(f,{q:draft.trim().slice(0,120)}),true),350);
    return ()=>clearTimeout(timer);
  },[draft,f,item,navigate,pending]);
  useEffect(()=>{
    const focus=(event:KeyboardEvent)=>{
      if(event.key==="/"&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!item&&!form&&!change
        && !(event.target instanceof HTMLElement && event.target.closest("input,textarea,select,[contenteditable]"))){
        const input=search.current?.querySelector("input");if(input){event.preventDefault();input.focus()}
      }
    };
    window.addEventListener("keydown",focus);return ()=>window.removeEventListener("keydown",focus);
  },[item,form,change]);
  const refresh=useCallback(()=>start(()=>router.refresh()),[router]);
  function save(remove=false) {
    try{
      if(remove){localStorage.removeItem(storageKey);setSaved(null)}
      else {localStorage.setItem(storageKey,activityUrl(f).split("?")[1]);setSaved(f);setMessage(d("saved"))}
    }catch{setMessage(t("updateError"))}
  }
  function open(row:WorkspaceItem) {
    setTab("execute");setError("");
    navigate(activityUrl(f,{page:data.page})+"&entityType="+encodeURIComponent(row.entityType)+"&itemId="+encodeURIComponent(row.id));
  }
  function close(){setError("");setTab("execute");navigate(activityUrl(f,{page:data.page}),true)}
  function ask(row:WorkspaceItem|null){setRelated(row);setForm("request")}
  function done(msg:string){setMessage(msg);refresh()}
  function confirm(row:WorkspaceItem,status:string){
    setReason("");setError("");setChange({row,status});
  }
  async function mutate(row:WorkspaceItem,body:Record<string,unknown>){
    if(lock.current) return;
    lock.current=true;setBusy(true);setError("");
    try{
      const response=await fetch(`/api/activities/tasks/${encodeURIComponent(row.id)}`,{
        method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({...body,revision:row.revision}),
      });
      const value=await response.json().catch(()=>null);
      if(!response.ok || !value?.ok) {
        const errors:Record<string,DeskKey>={CONCURRENT_UPDATE:"conflict",CHECKLIST_INCOMPLETE:"incomplete",DEPENDENCY_PENDING:"locked",INVALID_DEPENDENCY:"invalid",REASON_REQUIRED:"reason"};
        setError(d(errors[value?.error]??(response.status===403?"denied":"network")));return;
      }
      setMessage(body.status?t("taskUpdated"):d("planningSaved"));setChange(null);refresh();
    }catch{setError(d("network"))}finally{lock.current=false;setBusy(false)}
  }
  const steps=(row:WorkspaceItem)=>row.entityType==="TASK"?allowedTaskSteps(row.status,row.canExecute,row.canReview):[];
  const blockedStep=(row:WorkspaceItem,status:string)=>Boolean((row.waiting && !["BLOCKED","REJECTED"].includes(status)) ||
    (["VALIDATED","COMPLETED","PENDING_VALIDATION"].includes(status) && (!row.results || row.done!==row.results)));
  const actionName=(status:string)=>({VALIDATED:d("approve"),REJECTED:d("correct"),PENDING_VALIDATION:d("submit"),COMPLETED:t("finishTask"),BLOCKED:t("reportBlocker"),IN_PROGRESS:t("startTask")} as Record<string,string>)[status]||state(status);
  const metric=(status:string,title:string,icon:ReactNode)=>(
    <button data-metric={status} type="button" aria-pressed={f.status===status} onClick={()=>go({view:"tasks",status:f.status===status?"":status,lane:"",mode:"list"})}>
      <span>{title}</span>{icon}<strong>{data.counts[status]??0}</strong>
    </button>);
  function record(row:WorkspaceItem) {
    const options=steps(row);
    const allowDrag=board && f.view==="tasks" && f.group==="status" && !!options.length;
    return <article data-activity-record role={board?undefined:"listitem"} key={row.entityType+row.id}
      className="aw-record" data-phase={row.status} draggable={allowDrag}
      onDragStart={event=>{if(!allowDrag)return;drag.current=row;event.dataTransfer.setData("text/plain",row.id)}}
      onDragEnd={()=>{drag.current=null}}>
      <button className="aw-main" onClick={()=>open(row)}>
        <span className="aw-name"><small>{d(row.entityType as DeskKey)}{row.detail?" · "+row.detail:""}</small>
          <strong>{row.title}</strong>{row.owner && <small>{row.owner}</small>}</span>
        <span className="aw-signals">
          <span className="aw-badge">{state(row.status)}</span>
          {row.priority && <span data-priority={row.priority}>{label(row.priority)}</span>}
          {row.scheduled && <span data-late={row.entityType==="TASK" && liveStates.includes(row.status) && row.scheduled<data.today}><CalendarDays size={14}/>{row.entityType==="TASK" && liveStates.includes(row.status) && row.scheduled<data.today && d("overdue")+" · "}{row.scheduled===data.today?d("today"):date(row.scheduled)}</span>}
          {row.frequency && <span>{label(row.frequency)}</span>}
        </span>
        {row.progress!=null && <span className="aw-progress"><progress max={100} value={row.progress} aria-label={d("progress")}/>
          {row.results>0 && <small>{row.done}/{row.results}</small>}{row.progress}%</span>}
        {(row.reason||row.waiting) && <span className="aw-danger"><CircleAlert size={15}/>{row.waiting?d("locked"):row.reason}</span>}
      </button>
      <ContextActions label={d("open")+" · "+row.title} orientation="horizontal" actions={[
        {id:"open",label:t("detail"),onSelect:()=>open(row)},
        ...options.map(status=>({id:status,label:actionName(status),disabled:blockedStep(row,status)||loading,onSelect:()=>confirm(row,status)})),
        {id:"ask",label:d("ask"),onSelect:()=>ask(row)},
      ]}/>
    </article>;
  }
  const singlePage=!board && filteredPages===1;
  const bar=<div className={day && singlePage?"aw-search aw-quick-search":"aw-search"} data-single-page={singlePage||undefined} ref={search}>
    {board?<label className="aw-input"><Search size={17}/><input aria-label={d("search")} type="search" value={draft} maxLength={120} placeholder={d("search")} onChange={e=>setDraft(e.target.value)}/></label>:
    <ListControls query={draft} onQueryChange={value=>setDraft(value.slice(0,120))} page={data.page} pageCount={filteredPages}
      totalCount={data.total} filteredCount={data.filtered} placeholder={d("search")} onPageChange={page=>go({page})}/>}
  </div>;
  const list=<BusinessList ariaLabel={d(f.view)} className="aw-list">{data.rows.map(record)}</BusinessList>;
  const navigation:ActivityView[]=["day","tasks","requests","reviews","work"];
  const requiresReason=change && ["BLOCKED","REJECTED"].includes(change.status);
  return <ModuleWorkspace density="compact" className="aw">
    <ModuleHeader compact title={t("title")} eyebrow={position && ["CEO","COO","HR_CFO","SCO","LA","CTO","MPO"].includes(position)?position:undefined}
      primaryAction={<button type="button" className="aw-primary" data-new-request title={t("newRequest")} aria-label={t("newRequest")} onClick={()=>ask(null)}><Plus size={18}/><span>{t("newRequest")}</span></button>}
      secondaryActions={<div className="aw-line"><ContextualUserGuide guide={ITERATION04_USER_GUIDES.DTSC_ACTIVITIES} compact/>
        <button className="aw-button" onClick={()=>setForm("workflows")}>{t("businessForms")}</button>
        <button className="aw-button" onClick={()=>setForm("report")}>{t("newReport")}</button>
        <button className="aw-button" onClick={()=>setForm("blocker")}>{t("reportBlocker")}</button>
      </div>}/>
    <div className="aw-shell">
      <nav aria-label={t("title")} className="aw-nav">
        {activityViews.map(key=><button key={key} data-view={key} data-main={navigation.includes(key)} aria-current={key===f.view?"page":undefined} onClick={()=>pick(key)}>{d(key)}</button>)}
        <button className="aw-more" title={d("more")} aria-label={d("more")} onClick={()=>setForm("more")}><span>{d("more")}</span><ChevronDown size={14}/></button>
      </nav>
      <ModuleContent density="compact" className="aw-content">
        <div className="aw-line aw-between"><h2>{f.view==="tasks" && f.scope==="team"?d("taskGroup"):d(f.view)}</h2>
          {canTeam && !["hr","work","reviews"].includes(f.view) && <select className="aw-select" aria-label={d("team")} value={f.scope} onChange={e=>go({scope:e.target.value})}>
            <option value="mine">{d("mine")}</option><option value="team">{d("team")}</option></select>}
          {f.view==="calendar" && <a className="aw-button" href="/calendar">{d("agenda")}<ArrowRight size={15}/></a>}
        </div>
        {pending && <div className="aw-loading" role="status">{d("pending")}</div>}
        {f.view==="work" ? <WorkPrestationsPanelV2 locale={locale}/> : f.view==="hr"?<>
          {payslips.slice(0,10).map(slip=><details key={slip.id} className="aw-panel"><summary>{date(slip.periodStart)} – {date(slip.periodEnd)} · {label(slip.status)}</summary>
            <p>{d("net")} · {slip.netAmount} USD</p><p>{d("gross")} · {slip.grossAmount} USD</p>
            <p>{d("bonus")} · {slip.bonusAmount} USD {slip.bonusReason}</p><p>{d("deductions")} · {slip.deductionAmount} USD {slip.deductionReason}</p>
            {slip.approvedWorkMinutes!=null && <p>{d("approved")} · {time(slip.approvedWorkMinutes)}</p>}
            {slip.workCoverage && <p>{label(slip.workCoverage)}</p>}
            {slip.href && <a className="aw-button" href={slip.href}>{d("payslip")}</a>}</details>)}
          {!payslips.length && <p>{d("noData")}</p>}
          <div className="aw-line">{f.page>1 && <button className="aw-button" onClick={()=>go({page:f.page-1})}>{d("previous")}</button>}
          {payslips.length>10 && <button className="aw-button" onClick={()=>go({page:f.page+1})}>{d("next")}</button>}</div></>:<>
          {tasks && <ModuleMetrics paired label={d("tasks")} className="aw-metrics">
            {metric("TODO",d("todo"),<ListChecks size={18}/>)}{metric("IN_PROGRESS",d("doing"),<PlayCircle size={18}/>)}
            {metric("BLOCKED",d("blocked"),<CircleAlert size={18}/>)}{metric("PENDING_VALIDATION",d("review"),<ShieldCheck size={18}/>)}
          </ModuleMetrics>}
          <ModuleToolbar density="compact" ariaLabel={t("toolbarAria")} className="aw-toolbar" search={bar}
            controls={<div className="aw-line">
              <button className="aw-button" aria-expanded={showFilters} onClick={()=>setFilters(!showFilters)}><SlidersHorizontal size={16}/>{d("filters")}</button>
              {canBoard && <><button data-mode="list" aria-pressed={!board} className="aw-button" onClick={()=>go({mode:"list"})}><List size={16}/>{d("list")}</button>
                <button data-mode="kanban" aria-pressed={board} className="aw-button" onClick={()=>go({mode:"kanban",lane:""})}><Columns3 size={16}/>{t("kanban")}</button></>}
              {board && <select aria-label={d("arrange")} className="aw-select" value={f.group} onChange={e=>go({group:e.target.value as ActivityFilters["group"],lane:""})}>
                {groupingKeys.map(g=><option key={g} value={g}>{d(g)}</option>)}</select>}
            </div>}
            activeFilters={(showFilters||active||saved) && <div className="aw-stack">
              {showFilters && <form className="aw-line" key={activityUrl(f)} onSubmit={event=>{
                event.preventDefault();const values=Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>;
                if(values.start && values.end && values.start>values.end){setMessage(d("wrong"));return}
                go({...values,lane:"",q:draft});setFilters(false);
              }}>
                <label>{t("start")}<input type="date" name="start" defaultValue={f.start}/></label>
                <label>{t("end")}<input type="date" name="end" defaultValue={f.end}/></label>
                <label>{d("owner")}<input name="owner" maxLength={100} defaultValue={f.owner}/></label>
                <label>{d("priority")}<select name="priority" defaultValue={f.priority}><option value="">{d("any")}</option>
                  {["CRITICAL","URGENT","HIGH","NORMAL","MEDIUM","LOW"].map(v=><option key={v} value={v}>{label(v)}</option>)}</select></label>
                <label>{d("status")}<select name="status" defaultValue={f.status}><option value="">{d("any")}</option>
                  {[...new Set([...Object.keys(data.counts),...tasks?taskLanes:[],...f.status?[f.status]:[]])].map(v=><option value={v} key={v}>{state(v)}</option>)}</select></label>
                <button className="aw-primary">{d("apply")}</button><span>{d("dates")}</span>
              </form>}
              <div className="aw-line">
                {showFilters && <><button className="aw-button" onClick={()=>go({start:data.today,end:data.today})}>{d("today")}</button>
                <button className="aw-button" onClick={()=>go(week)}>{d("week")}</button>
                <button className="aw-button" onClick={()=>save()}>{d("save")}</button></>}
                {saved && <button className="aw-button" onClick={()=>navigate(activityUrl(saved))}>{d("restore")}</button>}
                {saved && showFilters && <button className="aw-button" onClick={()=>save(true)}>{d("remove")}</button>}
                {active && <><span>{[f.start&&date(f.start),f.end&&date(f.end),f.status&&state(f.status),f.owner,f.priority&&label(f.priority),f.lane&&laneTitle(f.lane)].filter(Boolean).join(" · ")}</span>
                  <button className="aw-button" onClick={()=>{setDraft("");go({start:"",end:"",q:"",owner:"",status:"",priority:"",lane:""})}}>{d("reset")}</button></>}
              </div>
            </div>}/>
          {f.invalid && <p className="aw-danger" role="alert">{d("wrong")}</p>}
          {f.view==="reports" && <ActivityReport data={data} filters={f} locale={locale}/>}
          {day && <div className="aw-line aw-between"><h3>{d("actions")}</h3><button className="aw-button" onClick={()=>go({view:"tasks"})}>{d("show")}<ArrowRight size={14}/></button></div>}
          {board && <p className="aw-caption">{data.filtered} / {data.total} · {d("boardHint")}</p>}
          {board && data.filtered>0 ? <div className="aw-board" data-horizontal-rail tabIndex={0} role="region" aria-label={t("transverseKanbanLabel")}>
            {buildColumns(data,f,locale).map(lane=><section key={lane} data-lane={lane}
              onDragOver={event=>{if(drag.current && steps(drag.current).includes(lane))event.preventDefault()}}
              onDrop={event=>{event.preventDefault();const row=drag.current;drag.current=null;if(row && steps(row).includes(lane)){
                if(blockedStep(row,lane))setMessage(d(row.waiting?"locked":"incomplete"));else confirm(row,lane)
              }}}>
              <button className="aw-lane-title" disabled={!data.lanes[lane]} onClick={()=>go({mode:"list",lane})}>{laneTitle(lane)}<strong>{data.lanes[lane]??0}</strong></button>
              {data.rows.filter(row=>row.lane===lane).map(record)}
            </section>)}
          </div> : data.filtered ? list : <EmptyState compact title={t("emptyTitle")} description={active?t("emptyDescription"):d("noData")}/>}
          {day && <div className="aw-foot"><button onClick={()=>pick("work")}><Clock3 size={19}/><span>{d("worklog")}<strong>{time(data.minutes)}</strong>
            {data.approved!=null && <small>{d("approved")} · {time(data.approved)}</small>}</span></button>
            <button onClick={()=>pick("calendar")}><CalendarDays size={19}/><span>{d("calendar")}<strong>{date(data.today)}</strong></span></button>
            <button onClick={()=>pick("reviews")}><CheckCircle2 size={19}/><span>{d("reviews")}</span><ArrowRight size={15}/></button></div>}
        </>}
      </ModuleContent>
    </div>
    {props.unavailable && <Dialog open title={t("detail")} onClose={close}><p>{d("missing")}</p></Dialog>}
    {item && <Dialog open title={item.title} onClose={close} description={d(item.entityType as DeskKey)+" · "+state(item.status)} className="h-[94dvh] max-w-4xl">
      <div className="aw aw-detail">
        {item.entityType==="TASK" && <>
          <div className="aw-line">{(["execute","discussion","history"] as const).map(key=><button className="aw-button" key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{d(key)}</button>)}</div>
          {tab==="history" && <div>{!history.length && <p>{d("emptyHistory")}</p>}
            {history.slice(0,10).map((event,i)=><div className="aw-event" key={event.at+i}><small>{new Date(event.at).toLocaleString(userLocale({locale}),{timeZone:props.timezone})} · {event.actor}</small>
              <p>{event.from && state(event.from)} → {state(event.to)}</p><p>{event.reason}</p></div>)}
            {[historyPage>1?-1:0,history.length>10?1:0].filter(Boolean).map(delta=><button key={delta} className="aw-button" onClick={()=>navigate(activityUrl(f,{page:data.page})+"&task="+encodeURIComponent(item.id)+"&history="+(historyPage+delta),true)}>{d(delta>0?"next":"previous")}</button>)}</div>}
          {tab==="execute" && <>
            <div className="aw-line"><strong>{item.owner}</strong><span>{item.detail}</span>{item.scheduled && <span>{date(item.scheduled)}</span>}</div>
            <p className="whitespace-pre-wrap">{item.body}</p>
            {item.reason && <p className="aw-danger">{item.reason}</p>}
            {item.minutes && <p>{d("planned")} · {item.minutes}</p>}
            {item.prerequisite && <p>{d("dependency")} · {item.prerequisite}</p>}
            {item.waiting && <p className="aw-danger">{d("locked")}</p>}
            {item.canPlan && liveStates.includes(item.status) && <Planning key={item.id+item.revision} row={item} disabled={loading} d={d} onPlan={body=>mutate(item,body)}/>}
            {item.source && <button type="button" className="aw-button" onClick={()=>navigate(activityUrl(f,{page:data.page})+"&entityType=MEETING&itemId="+encodeURIComponent(item.source!))}>{d("related")}</button>}
          </>}
        </>}
        {item.entityType==="RECURRING" ? <p className="whitespace-pre-wrap">{item.body}</p>:
          <ActivityDetailV2 key={item.id} item={item} collaborators={collaborators} currentUserId={currentUserId}
            currentUserRole={currentUserRole} onChanged={refresh} mode={item.entityType==="TASK"?tab:undefined}
            transitionUrl={`/api/activities/status-transitions/${item.entityType}/${encodeURIComponent(item.id)}`}/>}
        {item.entityType==="TASK" && tab==="execute" && <>
          <p className="aw-caption">{d("reviewer")}</p>
          {item.canExecute && liveStates.includes(item.status) && (!item.results || item.done<item.results) && <p className="aw-caption">{d("incomplete")}</p>}
          <div className="aw-line">{steps(item).map(status=><button data-task-step={status} key={status} disabled={loading || blockedStep(item,status)} className={status==="PENDING_VALIDATION"||status==="VALIDATED"?"aw-primary":"aw-button"} onClick={()=>confirm(item,status)}>{actionName(status)}</button>)}</div>
        </>}
        {error && !change && <p className="aw-danger" role="alert">{error}</p>}
        <div className="aw-line"><button className="aw-button" onClick={()=>ask(item)}>{d("ask")}</button><button className="aw-button" onClick={refresh}>{d("retry")}</button></div>
      </div>
    </Dialog>}
    {change && <Dialog open title={actionName(change.status)} onClose={()=>{if(!busy){setChange(null);setError("")}}}>
      <form className="aw aw-stack" onSubmit={event=>{event.preventDefault();void mutate(change.row,{status:change.status,...requiresReason?{blockerReason:reason}:{}})}}>
        <strong>{change.row.title}</strong>
        {requiresReason && <label>{d("reason")}<textarea value={reason} maxLength={1000} required onChange={e=>setReason(e.target.value)}/></label>}
        {error && <p className="aw-danger" role="alert">{error}</p>}
        <button data-confirm-step className="aw-primary" disabled={loading||!!(requiresReason&&!reason.trim())}>{busy?d("pending"):d("confirm")}</button>
      </form>
    </Dialog>}
    {form==="more" && <Dialog open title={d("more")} onClose={()=>setForm(null)}>
      <div className="aw aw-stack"><input type="search" aria-label={t("searchFilter")} value={directory.query} onChange={e=>directory.setQuery(e.target.value)}/>
        {directory.paginatedItems.filter(key=>matchesFilters(d(key),directory.query)).map(key=><button className="aw-button" key={key} onClick={()=>pick(key)}>{d(key)}</button>)}</div>
    </Dialog>}
    <RequestDialog open={form==="request"} onClose={()=>{setForm(null);setRelated(null)}} collaborators={collaborators} relatedItem={related} onDone={done}/>
    <WorkflowDialog open={form==="workflows"} onClose={()=>setForm(null)} collaborators={collaborators} operations={operations} onDone={done}/>
    <ReportDialog open={form==="report"} onClose={()=>setForm(null)} collaborators={collaborators} operations={operations} onDone={done}/>
    <BlockerDialog open={form==="blocker"} onClose={()=>setForm(null)} operations={operations} onDone={done}/>
  </ModuleWorkspace>;
}

function Planning({row,disabled,d,onPlan}:{row:WorkspaceItem;disabled:boolean;d:(key:DeskKey)=>string;onPlan:(body:Record<string,unknown>)=>void}){
  const [q,setQ]=useState("");
  const [options,setOptions]=useState<{id:string;title:string}[]>([]);
  const [selected,select]=useState(row.prerequisiteId??"");
  const [failed,fail]=useState(false);
  useEffect(()=>{
    if(!q.trim()){setOptions([]);fail(false);return;}
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const res=await fetch("/api/activities/tasks/"+encodeURIComponent(row.id)+"?q="+encodeURIComponent(q.trim()),{signal:controller.signal,cache:"no-store"});
        if(!res.ok)throw Error();
        const body=await res.json();
        if(!controller.signal.aborted){setOptions(body.options);fail(false)}
      }catch{if(!controller.signal.aborted) fail(true)}
    },350);
    return ()=>{controller.abort();clearTimeout(timer)};
  },[q,row.id]);
  return <details className="aw-panel"><summary>{d("plan")}</summary>
    <form className="aw-stack" onSubmit={event=>{event.preventDefault();const minutes=new FormData(event.currentTarget).get("minutes");onPlan({estimatedMinutes:minutes?Number(minutes):null,prerequisiteId:selected||null})}}>
      <label>{d("planned")}<input type="number" min="1" max="525600" name="minutes" defaultValue={row.minutes??""}/></label>
      <label>{d("findTask")}<input type="search" maxLength={100} value={q} onChange={e=>setQ(e.target.value)}/></label>
      {failed && <p role="alert">{d("network")}</p>}
      <label>{d("dependency")}<select value={selected} onChange={e=>select(e.target.value)}><option value="">{d("none")}</option>
        {row.prerequisiteId && <option value={row.prerequisiteId}>{row.prerequisite}</option>}
        {options.filter(o=>o.id!==row.id && o.id!==row.prerequisiteId).map(o=><option key={o.id} value={o.id}>{o.title}</option>)}</select></label>
      <button type="submit" disabled={disabled} className="aw-primary">{d("apply")}</button>
    </form></details>;
}
