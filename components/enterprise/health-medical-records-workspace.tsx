"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Archive, CircleHelp, Eye, FilePenLine, Plus, RotateCcw } from "lucide-react";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ListControls } from "@/components/ui/list-controls";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { StatusBadge } from "@/components/workspace/status-badge";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { healthClinicalDateTime, healthClinicalStatusLabel, healthClinicalT, useHealthClinicalLocale, type HealthClinicalKey, type HealthClinicalLocale } from "@/components/enterprise/health-clinical-i18n";
import type { DpiEntry, DpiSource } from "@/lib/health-dpi-contract";

type Patient={id:string;legacyRecordId:string|null;patientNumber:string;fullName:string};
type Permissions={canCreate:boolean;canUpdate:boolean;canArchive:boolean;canManageStructuredItems:boolean;canViewSensitive:boolean;canManageConfidentialNotes:boolean;canViewDirectorNotes:boolean;levels:string[]};
type MedicalRecord=Record<string,unknown>&{id:string;recordNumber:string;patientId:string;status:string;confidentialityLevel:string;clinicalVisible:boolean;createdAt:string;updatedAt:string;patient:Patient;activeAlertCount?:number;alerts?:{id:string;title:string;description:string|null;severity:string;status:string}[]};
type Form=Record<string,string>;
type T=(key:HealthClinicalKey,values?:Record<string,string|number>)=>string;
type Timeline={entries:DpiEntry[];sources:DpiSource[];nextCursor:string|null};
const noPermissions:Permissions={canCreate:false,canUpdate:false,canArchive:false,canManageStructuredItems:false,canViewSensitive:false,canManageConfidentialNotes:false,canViewDirectorNotes:false,levels:[]};
const errorKey=(code:unknown):HealthClinicalKey=>({
  STALE_RECORD:"medicalRecords.error.stale",FORBIDDEN:"medicalRecords.error.forbidden",NOT_FOUND:"medicalRecords.detailUnavailable",RECORD_ALREADY_EXISTS:"medicalRecords.error.duplicate",INVALID_INPUT:"medicalRecords.error.invalid",INVALID_PATIENT:"medicalRecords.error.invalidPatient",RECORD_LOCKED:"medicalRecords.error.locked",INVALID_TRANSITION:"medicalRecords.error.transition",REASON_REQUIRED:"medicalRecords.error.reason",RATE_LIMITED:"medicalRecords.error.rate",
} as Record<string,HealthClinicalKey>)[String(code)] || "medicalRecords.saveFailed";

const SUMMARY_FIELDS=[
  ["summary","medicalRecords.field.summary","medicalRecords.help.summary"],
  ["activeProblems","medicalRecords.field.activeProblems","medicalRecords.help.activeProblems"],
  ["riskFactors","medicalRecords.field.riskFactors","medicalRecords.help.riskFactors"],
  ["importantHistorySummary","medicalRecords.field.importantHistorySummary","medicalRecords.help.importantHistorySummary"],
  ["mainAllergiesSummary","medicalRecords.field.mainAllergiesSummary","medicalRecords.help.mainAllergiesSummary"],
  ["chronicTreatmentsSummary","medicalRecords.field.chronicTreatmentsSummary","medicalRecords.help.chronicTreatmentsSummary"],
  ["generalRecommendations","medicalRecords.field.generalRecommendations","medicalRecords.help.generalRecommendations"],
  ["followUpNotes","medicalRecords.field.followUpNotes","medicalRecords.help.followUpNotes"],
] as const satisfies ReadonlyArray<readonly [string,HealthClinicalKey,HealthClinicalKey]>;

const CONFIDENTIALITY_KEYS={MEDICAL_STANDARD:"medicalRecords.confidentiality.MEDICAL_STANDARD",MEDICAL_RESTRICTED:"medicalRecords.confidentiality.MEDICAL_RESTRICTED",HIGHLY_CONFIDENTIAL:"medicalRecords.confidentiality.HIGHLY_CONFIDENTIAL"} as const;
const CATEGORY_KEYS={MEDICAL:"medicalRecords.category.MEDICAL",SURGICAL:"medicalRecords.category.SURGICAL",FAMILY:"medicalRecords.category.FAMILY",OBSTETRIC:"medicalRecords.category.OBSTETRIC",SOCIAL:"medicalRecords.category.SOCIAL",OTHER:"medicalRecords.category.OTHER"} as const;
const ALLERGY_TYPE_KEYS={MEDICATION:"medicalRecords.allergyType.MEDICATION",FOOD:"medicalRecords.allergyType.FOOD",ENVIRONMENTAL:"medicalRecords.allergyType.ENVIRONMENTAL",CONTACT:"medicalRecords.allergyType.CONTACT",OTHER:"medicalRecords.allergyType.OTHER"} as const;
const SEVERITY_KEYS={MILD:"medicalRecords.severity.MILD",MODERATE:"medicalRecords.severity.MODERATE",SEVERE:"medicalRecords.severity.SEVERE",LIFE_THREATENING:"medicalRecords.severity.LIFE_THREATENING",HIGH:"medicalRecords.severity.HIGH",CRITICAL:"medicalRecords.severity.CRITICAL"} as const;
const ENTITY_KEYS={history:"medicalRecords.entity.history",allergy:"medicalRecords.entity.allergy",treatment:"medicalRecords.entity.treatment",alert:"medicalRecords.entity.alert",confidential_note:"medicalRecords.entity.confidentialNote"} as const;

const emptyForm=():Form=>({patientId:"",confidentialityLevel:"MEDICAL_STANDARD",...Object.fromEntries(SUMMARY_FIELDS.map(([key])=>[key,""]))});
const emptyItem=():Form=>({entity:"history",category:"MEDICAL",label:"",description:"",occurredAt:"",allergen:"",allergyType:"MEDICATION",reaction:"",severity:"MODERATE",medicationName:"",dosage:"",frequency:"",route:"",indication:"",startedAt:"",endedAt:"",alertType:"MEDICAL_RISK",title:"",content:"",visibility:"MEDICAL_TEAM"});

function controlledLabel(locale:HealthClinicalLocale,value:string,map:Readonly<Record<string,HealthClinicalKey>>){
  const key=map[value];
  return key?healthClinicalT(locale,key):healthClinicalT(locale,"medicalRecords.unknown");
}


export function HealthMedicalRecordsWorkspace(props:{organizationId:string;initialPatientLegacyRecordId?:string;initialPatientId?:string}) {
  return <DpiWorkspace key={props.organizationId} {...props}/>;
}
function DpiWorkspace({organizationId,initialPatientLegacyRecordId,initialPatientId}:{organizationId:string;initialPatientLegacyRecordId?:string;initialPatientId?:string}) {
  const locale=useHealthClinicalLocale();
  const t=useCallback<T>((key,values)=>healthClinicalT(locale,key,values),[locale]);
  const base=`/api/enterprise/${organizationId}/healthcare/medical-records`;
  const [records,setRecords]=useState<MedicalRecord[]>([]),[patients,setPatients]=useState<Patient[]>([]),[permissions,setPermissions]=useState(noPermissions);
  const [loading,setLoading]=useState(true),[listError,setListError]=useState(false),[query,setQuery]=useState(""),[status,setStatus]=useState(""),[page,setPage]=useState(1),[total,setTotal]=useState(0),[filtered,setFiltered]=useState(0),[pageSize,setPageSize]=useState(15),[patientQuery,setPatientQuery]=useState(""),[reload,setReload]=useState(0);
  const [notice,setNotice]=useState<{description:string;tone:"success"|"error"}|null>(null);
  useToastMessage(notice);
  const [busy,setBusy]=useState(false),[formOpen,setFormOpen]=useState(false),[editing,setEditing]=useState<MedicalRecord|null>(null),[form,setForm]=useState<Form>(emptyForm),[selectedPatient,setSelectedPatient]=useState<Patient|null>(null);
  const [detail,setDetail]=useState<MedicalRecord|null>(null),[detailPermissions,setDetailPermissions]=useState(noPermissions),[detailLoading,setDetailLoading]=useState(false);
  const [itemOpen,setItemOpen]=useState(false),[itemForm,setItemForm]=useState<Form>(emptyItem);
  const [pending,setPending]=useState<{record:MedicalRecord;action:"archive"|"reactivate";item?:DpiEntry}|null>(null),[reason,setReason]=useState("");
  const [formError,setFormError]=useState("");
  const initialHandled=useRef(""),detailsRequest=useRef(0);
  const targetPatientId=initialPatientId||initialPatientLegacyRecordId;
  const report=useCallback((description:string,tone:"success"|"error")=>setNotice({description,tone}),[]);
  const openDetail=useCallback(async(record:MedicalRecord,edit=false)=>{
    const request=++detailsRequest.current;setDetail(null);setDetailLoading(true);
    try{
      const response=await fetch(`${base}/${record.id}`,{cache:"no-store"});
      const data=await response.json();
      if(request!==detailsRequest.current)return;
      if(!response.ok||!data.record)throw new Error(String(data.error||"NOT_FOUND"));
      setDetail(data.record);setDetailPermissions({...noPermissions,...data.permissions});
      if(edit&&data.permissions?.canUpdate){setEditing(data.record);setSelectedPatient(data.record.patient);setForm({...emptyForm(),...Object.fromEntries(Object.keys(emptyForm()).map(key=>[key,String(data.record[key]??"")]))});setFormError("");setFormOpen(true)}
    }catch(error){if(request===detailsRequest.current)report(t(errorKey(error instanceof Error?error.message:null)),"error")}
    finally{if(request===detailsRequest.current)setDetailLoading(false)}
  },[base,report,t]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setListError(false);
    const timer=setTimeout(async()=>{
      try{
        const params=new URLSearchParams({page:String(page),q:query,status,patientQuery});
        if(targetPatientId&&initialHandled.current!==targetPatientId)params.set(initialPatientId?"patientId":"patientLegacyId",targetPatientId);
        const response=await fetch(`${base}?${params}`,{cache:"no-store",signal:controller.signal});
        const data=await response.json();
        if(controller.signal.aborted)return;
        if(!response.ok)throw new Error("LOAD_FAILED");
        setRecords(data.records);setPatients(data.patients);setPermissions(data.permissions);setTotal(data.totalCount);setFiltered(data.filteredCount);setPageSize(data.pageSize);
        if(page>Math.max(1,Math.ceil(data.filteredCount/data.pageSize)))setPage(Math.max(1,Math.ceil(data.filteredCount/data.pageSize)));
        if(targetPatientId&&initialHandled.current!==targetPatientId){
          initialHandled.current=targetPatientId;
          if(data.target?.record)void openDetail(data.target.record);
          else if(data.target?.patient&&data.permissions.canCreate){setEditing(null);setSelectedPatient(data.target.patient);setForm({...emptyForm(),patientId:data.target.patient.id});setFormOpen(true)}
        }
      }catch{if(!controller.signal.aborted){setRecords([]);setListError(true);setPermissions(noPermissions)}}
      finally{if(!controller.signal.aborted)setLoading(false)}
    },200);
    return()=>{clearTimeout(timer);controller.abort()};
  },[base,page,query,status,patientQuery,reload,targetPatientId,initialPatientId,openDetail]);
  function change(key:string,value:string){setForm(current=>({...current,[key]:value}))}
  function openCreate(){setEditing(null);setSelectedPatient(null);setForm(emptyForm());setPatientQuery("");setFormError("");setFormOpen(true)}
  function openEdit(record:MedicalRecord){void openDetail(record,true)}
  function closeDetail(){detailsRequest.current++;setDetailLoading(false);setDetail(null)}
  async function mutate(path:string,method:string,data:object,success:HealthClinicalKey){
    setBusy(true);setFormError("");
    try{
      const response=await fetch(path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      const result=await response.json().catch(()=>null);
      if(!response.ok){const error=t(errorKey(result?.error));setFormError(error);report(error,"error");return false}
      report(t(success),"success");setReload(n=>n+1);return true;
    }catch{const error=t("medicalRecords.saveFailed");setFormError(error);report(error,"error");return false}
    finally{setBusy(false)}
  }
  async function save(event:FormEvent){
    event.preventDefault();if(busy)return;
    if(await mutate(editing?`${base}/${editing.id}`:base,editing?"PATCH":"POST",{...form,...(editing?{expectedUpdatedAt:editing.updatedAt}:{})},editing?"medicalRecords.updated":"medicalRecords.created")){
      setFormOpen(false);if(editing)void openDetail(editing);else closeDetail();
    }
  }
  async function saveItem(event:FormEvent){
    event.preventDefault();if(!detail||busy)return;
    if(await mutate(`${base}/${detail.id}/items`,"POST",{...itemForm,expectedUpdatedAt:detail.updatedAt},"medicalRecords.itemAdded")){
      setItemOpen(false);setItemForm(emptyItem());void openDetail(detail);
    }
  }
  async function runAction(){
    if(!pending||busy)return;
    const {record,action,item}=pending;
    const itemAction=item?.kind==="alert"?"resolve":action;
    if(await mutate(`${base}/${record.id}${item?"/items":""}`,"PATCH",{expectedUpdatedAt:record.updatedAt,reason,action:itemAction,...(item?{entity:item.kind,itemId:item.id}:{})},"medicalRecords.actionSaved")){
      setPending(null);setReason("");void openDetail(record);
    }
  }
  const opts=Object.fromEntries([...new Map([...patients,...(selectedPatient?[selectedPatient]:[])].map(p=>[p.id,p])).values()].map(p=>[p.id,`${p.patientNumber} · ${p.fullName}`]));
  const active=detail?.clinicalVisible&&detail.status==="ACTIVE";
  const loadingText=t("medicalRecords.loading");
  return <section className="w-full min-w-0 max-w-full space-y-4">
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h3 className="text-title font-semibold">{t("medicalRecords.title")}</h3><p className="text-meta text-dtsc-muted">{t("medicalRecords.description")}</p></div>
      {permissions.canCreate&&<Button onClick={openCreate}><Plus/>{t("medicalRecords.new")}</Button>}
    </div>
    <div className="flex flex-wrap items-center gap-2" aria-label={t("medicalRecords.filter.status")}>
      {["","ACTIVE","ARCHIVED"].map(value=><Button key={value} variant="ghost" aria-pressed={status===value} className={status===value?"bg-dtsc-selected":""} onClick={()=>{setStatus(value);setPage(1)}}>{value?healthClinicalStatusLabel(locale,value):t("medicalRecords.allStatuses")}</Button>)}
    </div>
    <ListControls query={query} onQueryChange={value=>{setQuery(value);setPage(1)}} page={page} pageCount={Math.max(1,Math.ceil(filtered/pageSize))} totalCount={total} filteredCount={filtered} onPageChange={setPage} placeholder={t("medicalRecords.searchPlaceholder")}/>
    {loading?<p role="status" className="text-meta text-dtsc-muted">{loadingText}</p>:listError?<div role="alert"><p>{t("medicalRecords.loadFailed")}</p><Button variant="outline" onClick={()=>setReload(n=>n+1)}>{t("medicalRecords.retry")}</Button></div>:records.length?<BusinessList ariaLabel={t("medicalRecords.title")}>
      {records.map(record=>{
        const actions:ActionMenuItem[]=[{key:"detail",label:t("medicalRecords.action.viewRecord"),icon:Eye,onSelect:()=>void openDetail(record)}];
        if(record.clinicalVisible&&permissions.canUpdate&&record.status==="ACTIVE")actions.push({key:"edit",label:t("medicalRecords.action.editSummary"),icon:FilePenLine,onSelect:()=>openEdit(record)});
        if(record.clinicalVisible&&permissions.canArchive)actions.push({key:"state",label:t(record.status==="ACTIVE"?"medicalRecords.action.archive":"medicalRecords.action.reactivate"),icon:record.status==="ACTIVE"?Archive:RotateCcw,onSelect:()=>{setReason("");setFormError("");setPending({record,action:record.status==="ACTIVE"?"archive":"reactivate"})}});
        return <BusinessListItem key={record.id} title={record.patient.fullName} status={<StatusBadge tone={record.status==="ACTIVE"?"success":"neutral"}>{healthClinicalStatusLabel(locale,record.status)}</StatusBadge>} meta={`${record.patient.patientNumber} · ${record.recordNumber} · ${controlledLabel(locale,record.confidentialityLevel,CONFIDENTIALITY_KEYS)}`} description={t("medicalRecords.updatedAt",{date:healthClinicalDateTime(record.updatedAt,locale)})} onOpen={()=>void openDetail(record)} actions={<ActionMenu items={actions}/>}/>;
      })}
    </BusinessList>:<p className="text-meta text-dtsc-muted">{t("medicalRecords.empty")}</p>}
    <Dialog open={detailLoading||Boolean(detail)} onClose={closeDetail} title={detail?`${detail.patient.fullName} · ${detail.recordNumber}`:t("medicalRecords.detailFallbackTitle")} description={t("medicalRecords.detailDescription")} className="h-[94dvh] max-w-6xl" mobileFullscreen>
      {detailLoading?<p role="status">{loadingText}</p>:detail&&<div className="min-w-0 space-y-5">
        <div className="flex flex-wrap gap-2"><StatusBadge>{healthClinicalStatusLabel(locale,detail.status)}</StatusBadge><StatusBadge>{controlledLabel(locale,detail.confidentialityLevel,CONFIDENTIALITY_KEYS)}</StatusBadge></div>
        {!detail.clinicalVisible?<p className="rounded-group bg-dtsc-soft p-3 text-body">{t("medicalRecords.restricted")}</p>:<>
          {Boolean(detail.activeAlertCount)&&<section className="space-y-2 rounded-group bg-dtsc-warning-soft p-3"><h4 className="text-heading">{t("medicalRecords.section.activeAlerts")} · {detail.activeAlertCount}</h4>{detail.alerts?.map(item=><div key={item.id} className="min-w-0 break-words"><StatusBadge tone="danger">{controlledLabel(locale,item.severity,SEVERITY_KEYS)}</StatusBadge> <strong>{item.title}</strong><p className="text-meta">{item.description}</p></div>)}{(detail.activeAlertCount||0)>10&&<p className="text-meta">{t("medicalRecords.moreAlerts")}</p>}</section>}
          <div className="flex flex-wrap gap-2">
            {active&&detailPermissions.canUpdate&&<Button onClick={()=>openEdit(detail)}><FilePenLine/>{t("medicalRecords.action.editSummary")}</Button>}
            {active&&detailPermissions.canManageStructuredItems&&<Button variant="outline" onClick={()=>{setItemForm(emptyItem());setFormError("");setItemOpen(true)}}><Plus/>{t("medicalRecords.itemDialogTitle")}</Button>}
          </div>
          <details open className="min-w-0 border-b border-dtsc-border pb-3"><summary className="cursor-pointer py-2 text-heading font-semibold">{t("medicalRecords.section.summary")}</summary><div className="grid min-w-0 gap-3 sm:grid-cols-2">{SUMMARY_FIELDS.map(([key,label])=><div key={key} className="min-w-0"><p className="text-meta text-dtsc-muted">{t(label)}</p><p className="break-words whitespace-pre-wrap text-body">{String(detail[key]||t("medicalRecords.noPrecision"))}</p></div>)}</div></details>
          <TimelineView key={detail.id+detail.updatedAt} base={base} record={detail} locale={locale} t={t} writable={Boolean(active&&detailPermissions.canManageStructuredItems)} onAction={item=>{setReason("");setFormError("");setPending({record:detail,item,action:item.status==="ARCHIVED"?"reactivate":"archive"})}}/>
        </>}
      </div>}
    </Dialog>
    <Dialog open={formOpen} onClose={()=>{if(!busy)setFormOpen(false)}} title={editing?t("medicalRecords.form.editTitle",{number:editing.recordNumber}):t("medicalRecords.form.newTitle")} description={t("medicalRecords.form.description")} className="h-[94dvh] max-w-4xl" mobileFullscreen>
      <form onSubmit={save} className="grid min-w-0 gap-4 overflow-x-hidden">
        {formError&&<p role="alert" className="text-dtsc-danger">{formError}</p>}
        <F label={t("medicalRecords.field.patient")} help={t("medicalRecords.help.patient")}>{editing?<p>{editing.patient.fullName}</p>:<><Input value={patientQuery} onChange={event=>setPatientQuery(event.target.value)} placeholder={t("medicalRecords.searchPatient")} aria-label={t("medicalRecords.searchPatient")} maxLength={120}/><Choice value={form.patientId} set={value=>{setSelectedPatient(patients.find(p=>p.id===value)||selectedPatient);change("patientId",value)}} options={opts} all={t("medicalRecords.selectPatient")}/></>}</F>
        <F label={t("medicalRecords.field.confidentiality")} help={t("medicalRecords.help.confidentiality")}><Choice value={form.confidentialityLevel} set={value=>change("confidentialityLevel",value)} options={Object.fromEntries((editing?detailPermissions.levels:permissions.levels).map(code=>[code,controlledLabel(locale,code,CONFIDENTIALITY_KEYS)]))}/></F>
        {SUMMARY_FIELDS.map(([key,labelKey,helpKey])=><F key={key} label={t(labelKey)} help={t(helpKey)}><textarea value={form[key]} onChange={event=>change(key,event.target.value)} className="min-h-24 min-w-0 rounded-control border border-input bg-dtsc-surface p-3 text-body"/></F>)}
        <Button type="submit" disabled={busy||!form.patientId}>{busy?loadingText:editing?t("medicalRecords.saveChanges"):t("medicalRecords.create")}</Button>
      </form>
    </Dialog>
    <Dialog open={itemOpen} onClose={()=>{if(!busy)setItemOpen(false)}} title={t("medicalRecords.itemDialogTitle")} description={t("medicalRecords.itemDialogDescription")} className="h-[90dvh] max-w-3xl" mobileFullscreen>{formError&&<p role="alert" className="text-dtsc-danger">{formError}</p>}<ItemForm form={itemForm} locale={locale} t={t} set={(key,value)=>setItemForm(current=>({...current,[key]:value}))} save={saveItem} canConfidential={detailPermissions.canManageConfidentialNotes} director={detailPermissions.canViewDirectorNotes} busy={busy}/></Dialog>
    <Dialog open={Boolean(pending)} onClose={()=>{if(!busy)setPending(null)}} title={pending?.item?.kind==="alert"?t("medicalRecords.resolveAlert"):pending?.action==="archive"?t("medicalRecords.action.archiveTitle"):t("medicalRecords.action.reactivateTitle")} description={t("medicalRecords.action.reasonDescription")}>
      {formError&&<p role="alert" className="text-dtsc-danger">{formError}</p>}
      {pending?.item?.title&&<p className="break-words">{pending.item.title}</p>}
      <F label={t("medicalRecords.field.reason")} help={t("medicalRecords.help.reason")}><textarea value={reason} onChange={event=>setReason(event.target.value)} maxLength={2000} className="min-h-24 w-full rounded-control border border-input bg-dtsc-surface p-3"/></F>
      <Button onClick={()=>void runAction()} disabled={busy||!reason.trim()} className="mt-3">{busy?loadingText:t("medicalRecords.confirm")}</Button>
    </Dialog>
  </section>;
}

const sourceKey:Record<DpiSource,HealthClinicalKey>={stay:"medicalRecords.source.stay",consultation:"medicalRecords.section.consultations",laboratory:"medicalRecords.section.laboratory",pharmacy:"medicalRecords.section.pharmacy",document:"medicalRecords.source.document",history:"medicalRecords.section.history",allergy:"medicalRecords.section.allergies",treatment:"medicalRecords.section.treatments",alert:"medicalRecords.section.alerts",note:"medicalRecords.section.confidentialNotes",event:"medicalRecords.section.recordHistory"};
function TimelineView({base,record,locale,t,writable,onAction}:{base:string;record:MedicalRecord;locale:HealthClinicalLocale;t:T;writable:boolean;onAction:(item:DpiEntry)=>void}){
  const [data,setData]=useState<Timeline|null>(null),[kind,setKind]=useState("all"),[cursors,setCursors]=useState<(string|null)[]>([null]),[loading,setLoading]=useState(true),[error,setError]=useState(false),[retry,setRetry]=useState(0);
  const cursor=cursors.at(-1);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError(false);setData(null);
    const params=new URLSearchParams({view:"timeline",kind});if(cursor)params.set("cursor",cursor);
    void fetch(`${base}/${record.id}?${params}`,{cache:"no-store",signal:controller.signal}).then(async response=>{
      if(!response.ok)throw new Error("TIMELINE_FAILED");
      const next=await response.json();if(!controller.signal.aborted)setData(next);
    }).catch(()=>{if(!controller.signal.aborted)setError(true)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return()=>controller.abort();
  },[base,record.id,kind,cursor,retry]);
  const [knownSources,setKnownSources]=useState<DpiSource[]>([]);
  useEffect(()=>{if(data)setKnownSources(data.sources)},[data]);
  return <section className="min-w-0 space-y-3" data-dpi-timeline>
    <h4 className="text-heading font-semibold">{t("medicalRecords.timeline")}</h4>
    <F label={t("medicalRecords.timelineFilter")} help={t("medicalRecords.timelineHelp")}><Choice value={kind} set={value=>{setKind(value);setCursors([null])}} options={{all:t("medicalRecords.allSources"),...Object.fromEntries(knownSources.map(source=>[source,t(sourceKey[source])]))}}/></F>
    {loading?<p role="status">{t("medicalRecords.loading")}</p>:error?<div role="alert"><p>{t("medicalRecords.timelineFailed")}</p><Button variant="outline" onClick={()=>setRetry(n=>n+1)}>{t("medicalRecords.retry")}</Button></div>:data&&<>
      {data.entries.length?<ol className="min-w-0 divide-y divide-dtsc-border">{data.entries.map(item=>{
        const actionable=writable&&(["history","allergy","treatment"].includes(item.kind)&&["ACTIVE","ARCHIVED"].includes(item.status||"")||item.kind==="alert"&&item.status==="ACTIVE");
        const detailKey=item.detail?(`medicalRecords.detail.${item.detail}` as HealthClinicalKey):null;
        const detailLabel=detailKey?t(detailKey):"";
        const statusKey=item.status?(`medicalRecords.detail.${item.status}` as HealthClinicalKey):null;
        const statusLabel=statusKey?t(statusKey):"";
        const localizedStatus=item.status?healthClinicalStatusLabel(locale,item.status):"";
        return <li key={item.kind+":"+item.id} className="min-w-0 space-y-1 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-meta font-semibold text-dtsc-info">{t(sourceKey[item.kind])}</span><time dateTime={item.date} className="text-meta text-dtsc-muted">{healthClinicalDateTime(item.date,locale)}</time></div>
          {item.reference&&<p className="break-words text-meta text-dtsc-muted">{item.reference}</p>}
          {item.title&&<p className="break-words font-semibold">{item.title}</p>}{item.description&&<p className="break-words whitespace-pre-wrap text-body">{item.description}</p>}
          <div className="flex flex-wrap gap-2">{item.status&&<StatusBadge>{statusKey&&statusLabel!==statusKey?statusLabel:localizedStatus!==item.status?localizedStatus:t("medicalRecords.unknown")}</StatusBadge>}{detailLabel&&detailLabel!==detailKey&&<StatusBadge>{detailLabel}</StatusBadge>}</div>
          {item.kind==="consultation"&&<Link className="text-meta font-semibold text-dtsc-info underline" href={`/enterprise-modules/CONSULTATIONS?consultationId=${encodeURIComponent(item.id)}`} prefetch={false}>{t("consultation.action.viewDetail")}</Link>}
          {actionable&&<ActionMenu items={[{key:"state",label:t(item.kind==="alert"?"medicalRecords.resolveAlert":item.status==="ARCHIVED"?"medicalRecords.action.reactivate":"medicalRecords.action.archive"),icon:item.status==="ARCHIVED"?RotateCcw:Archive,onSelect:()=>onAction(item)}]}/>}
        </li>
      })}</ol>:<p className="text-meta text-dtsc-muted">{t("medicalRecords.timelineEmpty")}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2"><Button variant="outline" disabled={cursors.length===1} onClick={()=>setCursors(c=>c.slice(0,-1))}>{t("medicalRecords.previous")}</Button><span className="text-meta">{t("medicalRecords.page",{page:cursors.length})}</span><Button variant="outline" disabled={!data.nextCursor} onClick={()=>{if(data.nextCursor)setCursors(c=>[...c,data.nextCursor])}}>{t("medicalRecords.next")}</Button></div>
    </>}
  </section>
}
function ItemForm({form,locale,t,set,save,canConfidential,director,busy}:{form:Form;locale:HealthClinicalLocale;t:T;set:(key:string,value:string)=>void;save:(event:FormEvent)=>Promise<void>;canConfidential:boolean;director:boolean;busy:boolean}){
  const entityOptions=["history","allergy","treatment","alert",...(canConfidential?["confidential_note"]:[])] as string[];
  return <form onSubmit={save} className="grid min-w-0 gap-3">
    <F label={t("medicalRecords.item.type")} help={t("medicalRecords.help.itemType")}><Choice value={form.entity} set={value=>{set("entity",value);set("severity","MODERATE")}} options={Object.fromEntries(entityOptions.map(entity=>[entity,t(ENTITY_KEYS[entity as keyof typeof ENTITY_KEYS])]))}/></F>
    {form.entity==="history"&&<><F label={t("medicalRecords.field.category")} help={t("medicalRecords.help.category")}><Choice value={form.category} set={value=>set("category",value)} options={Object.fromEntries(Object.keys(CATEGORY_KEYS).map(code=>[code,controlledLabel(locale,code,CATEGORY_KEYS)]))}/></F><Text name="label" label={t("medicalRecords.field.label")} form={form} set={set} t={t}/><Text name="description" label={t("medicalRecords.field.description")} form={form} set={set} t={t}/></>}
    {form.entity==="allergy"&&<><Text name="allergen" label={t("medicalRecords.field.allergen")} form={form} set={set} t={t}/><F label={t("medicalRecords.field.allergyType")} help={t("medicalRecords.help.allergyType")}><Choice value={form.allergyType} set={value=>set("allergyType",value)} options={Object.fromEntries(Object.keys(ALLERGY_TYPE_KEYS).map(code=>[code,controlledLabel(locale,code,ALLERGY_TYPE_KEYS)]))}/></F><Text name="reaction" label={t("medicalRecords.field.reaction")} form={form} set={set} t={t}/><F label={t("medicalRecords.field.severity")} help={t("medicalRecords.help.allergySeverity")}><Choice value={form.severity} set={value=>set("severity",value)} options={Object.fromEntries(["MILD","MODERATE","SEVERE","LIFE_THREATENING"].map(code=>[code,controlledLabel(locale,code,SEVERITY_KEYS)]))}/></F></>}
    {form.entity==="treatment"&&<><Text name="medicationName" label={t("medicalRecords.field.medicationName")} form={form} set={set} t={t}/><Text name="dosage" label={t("medicalRecords.field.dosage")} form={form} set={set} t={t}/><Text name="frequency" label={t("medicalRecords.field.frequency")} form={form} set={set} t={t}/><Text name="route" label={t("medicalRecords.field.route")} form={form} set={set} t={t}/><Text name="indication" label={t("medicalRecords.field.indication")} form={form} set={set} t={t}/></>}
    {form.entity==="alert"&&<><Text name="title" label={t("medicalRecords.field.alertTitle")} form={form} set={set} t={t}/><Text name="description" label={t("medicalRecords.field.description")} form={form} set={set} t={t}/><F label={t("medicalRecords.field.severity")} help={t("medicalRecords.help.alertSeverity")}><Choice value={form.severity} set={value=>set("severity",value)} options={Object.fromEntries(["MODERATE","HIGH","CRITICAL"].map(code=>[code,controlledLabel(locale,code,SEVERITY_KEYS)]))}/></F></>}
    {form.entity==="confidential_note"&&<><Text name="title" label={t("medicalRecords.field.noteTitle")} form={form} set={set} t={t}/><Text name="content" label={t("medicalRecords.field.confidentialContent")} form={form} set={set} t={t}/><F label={t("medicalRecords.visibility")} help={t("medicalRecords.visibilityHelp")}><Choice value={form.visibility} set={value=>set("visibility",value)} options={{MEDICAL_TEAM:t("medicalRecords.medicalTeam"),...(director?{MEDICAL_DIRECTOR_ONLY:t("medicalRecords.directorOnly")}:{})}}/></F></>}
    <Button type="submit" disabled={busy}>{t("medicalRecords.addAndHistory")}</Button>
  </form>
}


function F({label,help,children}:{label:string;help:string;children:ReactNode}){return <div className="grid min-w-0 gap-1"><label className="grid min-w-0 gap-1"><span className="flex items-center gap-1 text-meta font-medium text-dtsc-ink">{label}<span title={help} aria-label={`${label} : ${help}`}><CircleHelp className="h-3.5 w-3.5"/></span></span>{children}</label></div>}
function Choice({value,set,options,all}:{value:string;set:(value:string)=>void;options:Record<string,string>;all?:string}){return <Select value={value||"__none"} onValueChange={next=>set(next==="__none"?"":next)}><SelectTrigger className="w-full"><SelectValue placeholder={all}/></SelectTrigger><SelectContent>{all&&<SelectItem value="__none">{all}</SelectItem>}{Object.entries(options).filter(([id])=>Boolean(id)).map(([id,label])=><SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select>}
function Text({name,label,form,set,t}:{name:string;label:string;form:Form;set:(key:string,value:string)=>void;t:T}){return <F label={label} help={t("medicalRecords.help.freeText",{label})}><textarea required={!["description","reaction","dosage","frequency","route","indication"].includes(name)} value={form[name]} onChange={event=>set(name,event.target.value)} className="min-h-24 min-w-0 rounded-control border border-input bg-dtsc-surface p-3 text-body"/></F>}
