"use client";
import {StudioSectionLabel} from "@/components/chat/assistant-studio-section-label";
import {useEffect,useRef,useState} from "react";
import { FileChartColumn, Wallet, UserRoundPlus, CalendarDays, ClipboardList, ListTodo, ShieldAlert } from "lucide-react";
import {Button} from "@/components/ui/button";
import {translate} from "@/lib/i18n";
import {enterpriseCoreT} from "@/lib/enterprise-core-i18n";
import {toastError,toastSuccess} from "@/lib/client-toast";
import {confirmSensitiveAction} from "@/lib/client-confirmation";
import {ACTION_PREVIEW_ENDPOINT,ACTION_APPROVAL_ENDPOINT} from "@/lib/ai/assistant-action-preview-contract";
import {enterpriseActionCodes,enterpriseActionOutput,enterpriseActionInputs,type EnterpriseActionCode, type enterpriseActionPreview} from "@/lib/ai/tools/enterprise-action-contract";
import {TASK_PRIORITIES} from "@/lib/enterprise/core-v2/constants";
type Preview=ReturnType<typeof enterpriseActionPreview>;
/** Lot 9 4/5: an ISO time from an agent draft, as the local value of a date and time field. */
function localDateTime(value:unknown){if(typeof value!=="string")return "";const date=new Date(value);if(!Number.isFinite(date.getTime()))return "";const pad=(n:number)=>String(n).padStart(2,"0");return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;}
const text=(value:unknown)=>typeof value==="string"?value:typeof value==="number"&&Number.isFinite(value)?String(value):"";
export function AssistantActionPreview({messageId,locale,disabled,initial}:{messageId:string;locale:string;disabled:boolean;
 /** A draft the agent prepared (lot 9 4/5): the form opens filled in; the person still checks and approves it. */
 initial?:{toolCode:string;arguments:Record<string,unknown>}|null}){
 const t=(key:string)=>translate(locale,"assistantAction."+key);
 const draft=initial&&(enterpriseActionCodes as readonly string[]).includes(initial.toolCode)?initial:null;
 const a=draft?.arguments||{};
 const draftCode=draft?.toolCode as EnterpriseActionCode|undefined;
 const [code,setCode]=useState<EnterpriseActionCode>(draftCode||"ERP_TASK_CREATE");
 const [title,setTitle]=useState(text(draftCode==="ERP_CRM_PROSPECT_CREATE"?a.legalName:a.title));
 const [description,setDescription]=useState(text(draftCode==="ERP_CRM_PROSPECT_CREATE"?a.notes:a.description));
 const [priority,setPriority]=useState(text(a.priority)||"NORMAL");
 const [requestType,setRequestType]=useState(text(a.requestType)||"GENERAL");
 const [due,setDue]=useState(localDateTime(a.dueAt));
 const [start,setStart]=useState(localDateTime(a.startAt));const [end,setEnd]=useState(localDateTime(a.endAt));const [location,setLocation]=useState(text(a.physicalLocation));const [newGroupName,setNewGroupName]=useState(text(a.newGroupName));
 const [partyType,setPartyType]=useState<"PERSON"|"ORGANIZATION">(a.partyType==="ORGANIZATION"?"ORGANIZATION":"PERSON");
 const [periodStart,setPeriodStart]=useState(text(a.periodStart));const [periodEnd,setPeriodEnd]=useState(text(a.periodEnd));
 const [currency,setCurrency]=useState(text(a.currency)||"CDF");const [lineName,setLineName]=useState(text(a.lineName));const [plannedAmount,setPlannedAmount]=useState(text(a.plannedAmount));
 const crm=code==="ERP_CRM_PROSPECT_CREATE",budget=code==="ERP_BUDGET_DRAFT_CREATE",meeting=code==="ERP_MEETING_CREATE";
 const report=code==="ERP_PROCUREMENT_REPORT_GENERATE";
 const simple=!crm&&!budget&&!meeting&&!report;
 const ActionIcon=report?FileChartColumn:crm?UserRoundPlus:budget?Wallet:meeting?CalendarDays:code==="ERP_TASK_CREATE"?ListTodo:ClipboardList;
 const [preview,setPreview]=useState<Preview|null>(null);
 const [status,setStatus]=useState("");
 const [pending,setPending]=useState<{confirmationId:string;expiresAt:string}|null>(null);
 const [receipt,setReceipt]=useState<{auditId:string;result:ReturnType<typeof enterpriseActionOutput.parse>;replayed:boolean}|null>(null);
 const [busy,setBusy]=useState(false);
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 function change<T>(set:(v:T)=>void,value:T){set(value);setPreview(null);setReceipt(null);setStatus("");}
 async function prepare(){
   if(disabled||busy||active.current)return;
   setPreview(null);setReceipt(null);setStatus("");
   let dueAt:string|undefined;
   if(simple&&due){const date=new Date(due);if(!Number.isFinite(date.getTime())){setStatus(t("invalidDueDate"));return;}dueAt=date.toISOString();}
   const startDate=new Date(start),endDate=new Date(end);
   if(meeting&&(!Number.isFinite(startDate.getTime())||!Number.isFinite(endDate.getTime())||endDate<=startDate)){setStatus(t("endMustBeAfterStart"));return;}
   const args=enterpriseActionInputs[code].safeParse(crm?{legalName:title,partyType,notes:description}:budget?{title,description,periodStart,periodEnd,currency,lineName,plannedAmount:plannedAmount.replace(",",".")}:report?{title,description,periodStart,periodEnd,currency}:meeting?{title,description,startAt:startDate.toISOString(),endAt:endDate.toISOString(),physicalLocation:location,newGroupName}:{title,description,priority,...(dueAt?{dueAt}:{}),...(code==="ERP_INTERNAL_REQUEST_DRAFT_CREATE"?{requestType}:{})});
   if(!args.success){setStatus(t("checkRequiredFieldsAndLimits"));return;}
   const controller=new AbortController();active.current=controller;setBusy(true);
   try{
     const response=await fetch(ACTION_PREVIEW_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",signal:controller.signal,body:JSON.stringify({messageId,toolCode:code,arguments:args.data})});
     if(controller.signal.aborted)return;
     const data=await response.json();
     if(!response.ok||data.executionAvailable!==false||data.preview?.businessRecordsChanged!==false){setStatus(t("previewDeniedOrUnavailable"));return;}
     setPreview(data.preview);
   }catch{if(!controller.signal.aborted)setStatus(t("previewUnavailable"));}
   finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
 }
 async function approval(command:"prepare"|"execute"|"cancel"){
   if(disabled||busy||active.current||!preview||(command!=="prepare"&&!pending))return;
   const controller=new AbortController();active.current=controller;setBusy(true);setStatus("");
   try{
     if(command==="execute"){
       const decision=await confirmSensitiveAction({title:t("createThisErpRecord"),description:t("mayTriggerConfiguredWorkflows" in preview?"canonicalActionConfirmation":"createExactlyTheRecordShownAboveNoPaymentNotificationOrSubmissionIsAuthorized"),confirmLabel:t("confirmCreation"),tone:"warning"});
       if(!decision.confirmed||controller.signal.aborted)return;
     }
     const response=await fetch(ACTION_APPROVAL_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,cache:"no-store",body:JSON.stringify({messageId,toolCode:preview.toolCode,arguments:preview.arguments,command,...(command!=="prepare"?{confirmationId:pending!.confirmationId}:{})})});
     const data=await response.json();if(controller.signal.aborted)return;
     if(!response.ok){const message=data.error==="FORBIDDEN"||data.error==="ACTION_NOT_EXECUTED"?(t("checkYourCurrentAccessBeforeTryingAgain")):data.error==="ACTION_CONFLICT"||data.error==="CONFIRMATION_INVALID_OR_EXPIRED"?(t("approvalExpiredOrConflictedCheckTheReceiptOrRenewApproval")):(t("actionNotConfirmedCheckStatusWithTheSameApproval"));setStatus(message);toastError(message);return;}
     const result=enterpriseActionOutput.safeParse(data.result);
     if(data.ok===true&&typeof data.auditId==="string"&&result.success){setReceipt({auditId:data.auditId,result:result.data,replayed:data.replayed===true});setPending(null);setStatus(t("erpReceiptVerified"));toastSuccess(t("erpReceiptVerified"));}
     else if(command==="prepare"&&typeof data.confirmationId==="string"&&typeof data.expiresAt==="string"&&data.preview?.businessRecordsChanged===false){setPending({confirmationId:data.confirmationId,expiresAt:data.expiresAt});}
     else if(command==="cancel"&&data.cancelled===true){setPending(null);setStatus(t("approvalCancelled"));toastSuccess(t("approvalCancelled"));}
     else setStatus(t("unverifiedResponse"));
   }catch{if(!controller.signal.aborted){const message=t("outcomeNotVerifiedRetryOnlyWithTheSameApproval");setStatus(message);toastError(message);}}
   finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
 }
 const field="min-h-11 min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2 py-1";
 return <details data-enterprise-action-preview open={draft?true:undefined} className="min-w-0 rounded-xl border border-dtsc-border p-3">
  <summary className="min-h-11 cursor-pointer py-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2"><StudioSectionLabel kind="action">{t("actionPreparation")}</StudioSectionLabel></summary>
  <p className="my-2 text-xs text-dtsc-muted">{t("reviewFirstOnlyExplicitApprovalCreatesAPersonalTaskInternalRequestDraftOrPhysicalMeetingWithoutInvitees")}</p>
  <fieldset disabled={disabled||busy||Boolean(pending)} className="grid gap-2 text-sm">
    <label className="grid gap-1">{t("actionType")}<select value={code} className={field} onChange={e=>change(setCode,e.target.value as EnterpriseActionCode)}><option value="ERP_TASK_CREATE">{t("taskForMyself")}</option><option value="ERP_MEETING_CREATE">{t("physicalMeetingWithoutInvitees")}</option><option value="ERP_INTERNAL_REQUEST_DRAFT_CREATE">{t("internalRequestDraft")}</option><option value="ERP_CRM_PROSPECT_CREATE">{t("crmProspect")}</option><option value="ERP_BUDGET_DRAFT_CREATE">{t("budgetDraft")}</option><option value="ERP_PROCUREMENT_REPORT_GENERATE">{t("procurementReport")}</option></select></label>
    <div className="flex min-w-0 items-center gap-2 rounded-lg border border-dtsc-border bg-dtsc-soft p-2 text-xs font-semibold"><ActionIcon aria-hidden="true" className={"h-4 w-4 shrink-0 "+(report?"text-indigo-700 dark:text-indigo-300":crm?"text-violet-700 dark:text-violet-300":budget?"text-emerald-700 dark:text-emerald-300":meeting?"text-blue-700 dark:text-blue-300":"text-dtsc-info")}/><span>{t(report?"procurementReport":crm?"crmProspect":budget?"budgetDraft":meeting?"physicalMeetingWithoutInvitees":code==="ERP_TASK_CREATE"?"taskForMyself":"internalRequestDraft")}</span></div>
    <label className="grid gap-1">{t(crm?"legalNameRequired":"titleRequired")}<input required value={title} maxLength={crm?240:180} className={field} onChange={e=>change(setTitle,e.target.value)}/></label>
    <label className="grid gap-1">{t(crm?"notesRequired":"descriptionRequired")}<textarea required value={description} maxLength={crm?4000:5000} rows={4} className={field} onChange={e=>change(setDescription,e.target.value)}/></label>
    {simple?<label className="grid gap-1">{t("priority")}<select value={priority} className={field} onChange={e=>change(setPriority,e.target.value)}>{TASK_PRIORITIES.map(value=><option key={value} value={value}>{translate(locale,"assistantAction.value_"+value)}</option>)}</select></label>:null}
    {code==="ERP_INTERNAL_REQUEST_DRAFT_CREATE"?<label className="grid gap-1">{t("requestType")}<select value={requestType} className={field} onChange={e=>change(setRequestType,e.target.value)}>{["GENERAL","INFORMATION","ACTION","FOLLOW_UP"].map(value=><option key={value} value={value}>{translate(locale,"assistantAction.value_"+value)}</option>)}</select></label>:null}
    {crm?<label className="grid gap-1">{t("partyType")}<select value={partyType} className={field} onChange={e=>change(setPartyType,e.target.value as "PERSON"|"ORGANIZATION")}><option value="PERSON">{t("value_PERSON")}</option><option value="ORGANIZATION">{t("value_ORGANIZATION")}</option></select></label>:null}
    {budget?<><div className="grid min-w-0 gap-2 sm:grid-cols-2"><label className="grid min-w-0 gap-1">{t("periodStart")}<input required type="date" value={periodStart} className={field} onChange={e=>change(setPeriodStart,e.target.value)}/></label><label className="grid min-w-0 gap-1">{t("periodEnd")}<input required type="date" value={periodEnd} min={periodStart||undefined} className={field} onChange={e=>change(setPeriodEnd,e.target.value)}/></label></div><label className="grid gap-1">{t("lineName")}<input required maxLength={240} value={lineName} className={field} onChange={e=>change(setLineName,e.target.value)}/></label><div className="grid min-w-0 gap-2 sm:grid-cols-2"><label className="grid min-w-0 gap-1">{t("currency")}<input required maxLength={3} value={currency} className={field} onChange={e=>change(setCurrency,e.target.value.toUpperCase())}/></label><label className="grid min-w-0 gap-1">{t("plannedAmount")}<input required inputMode="decimal" maxLength={12} value={plannedAmount} className={field} onChange={e=>change(setPlannedAmount,e.target.value)}/></label></div><p className="text-xs text-dtsc-muted">{t("budgetDraftHelp")}</p></>:null}
    {report?<><div className="grid min-w-0 gap-2 sm:grid-cols-2"><label className="grid min-w-0 gap-1">{t("periodStart")}<input required type="date" value={periodStart} className={field} onChange={e=>change(setPeriodStart,e.target.value)}/></label><label className="grid min-w-0 gap-1">{t("periodEnd")}<input required type="date" value={periodEnd} min={periodStart||undefined} className={field} onChange={e=>change(setPeriodEnd,e.target.value)}/></label></div><label className="grid gap-1">{t("currency")}<input required maxLength={3} value={currency} className={field} onChange={e=>change(setCurrency,e.target.value.toUpperCase())}/></label><p className="text-xs text-dtsc-muted">{t("procurementReportHelp")}</p></>:null}
    {crm||budget||report?<p className="flex gap-2 rounded-lg border border-dtsc-border p-2 text-xs"><ShieldAlert aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"/>{t("canonicalActionHelp")}</p>:null}
    {meeting?<><label className="grid gap-1">{t("startLocalTime")}<input type="datetime-local" required value={start} className={field} onChange={e=>change(setStart,e.target.value)}/></label><label className="grid gap-1">{t("endLocalTime")}<input type="datetime-local" required value={end} className={field} onChange={e=>change(setEnd,e.target.value)}/></label><label className="grid gap-1">{t("physicalLocationRequired")}<input required maxLength={500} value={location} className={field} onChange={e=>change(setLocation,e.target.value)}/></label><label className="grid gap-1">{enterpriseCoreT(locale,"meetings.group.new")} · {enterpriseCoreT(locale,"meetings.group.name")}<input required minLength={2} maxLength={120} value={newGroupName} className={field} onChange={e=>change(setNewGroupName,e.target.value)}/></label></>:simple?<label className="grid gap-1">{t("dueDateOptionalLocalTime")}<input type="datetime-local" value={due} className={field} onChange={e=>change(setDue,e.target.value)}/></label>:null}
    <Button type="button" disabled={disabled||busy} onClick={()=>void prepare()}>{busy?(t("checking")):(t("checkAndPreview"))}</Button>
  </fieldset>
  <p role="status" className="mt-2 text-xs">{status}</p>
  {preview?<section className="mt-2 space-y-2 rounded-lg border border-dtsc-border p-3 text-sm"><h4 className="font-semibold">{t("exactActionPreview")}</h4>
   <dl className="space-y-2"><div><dt className="text-xs text-dtsc-muted">{t("module")}</dt><dd>{translate(locale,"assistantAction.value_"+preview.moduleCode)}</dd></div><div><dt className="text-xs text-dtsc-muted">{t("intendedStatusAssignment")}</dt><dd>{translate(locale,"assistantAction.value_"+preview.intendedStatus)} · {translate(locale,"assistantAction.value_"+preview.assignment)}</dd></div>{Object.entries(preview.arguments).map(([key,value])=><div key={key}><dt className="text-xs text-dtsc-muted">{key==="newGroupName"?enterpriseCoreT(locale,"meetings.group.new")+" · "+enterpriseCoreT(locale,"meetings.group.name"):translate(locale,"assistantAction.field_"+key)}</dt><dd className="whitespace-pre-wrap break-words">{key==="priority"||key==="requestType"||key==="partyType"?translate(locale,"assistantAction.value_"+String(value)):String(value)}</dd></div>)}</dl>
   {"createsProspectParty" in preview?<p className="text-xs font-medium">{t("createsProspectParty")}</p>:null}{"budgetScenario" in preview?<p className="text-xs font-medium">{t("budgetScenarioBase")}</p>:null}{"reportType" in preview?<p className="text-xs font-medium">{t("procurementReportHelp")}</p>:null}{"mayTriggerConfiguredWorkflows" in preview?<p className="flex gap-2 text-xs text-amber-800 dark:text-amber-300"><ShieldAlert aria-hidden="true" className="h-4 w-4 shrink-0"/>{t("canonicalActionHelp")}</p>:null}
   {receipt?<div role="status" data-action-receipt className="rounded border border-dtsc-border p-2"><p className="font-semibold">{translate(locale,"assistantAction.value_"+receipt.result.entityType)} · {translate(locale,"assistantAction.value_"+receipt.result.status)}</p><details className="text-xs"><summary>{t("receiptReferences")}</summary><p className="break-all">ID : {receipt.result.entityId}</p><p className="break-all">Audit : {receipt.auditId}</p>{receipt.result.relatedPartyId?<p className="break-all">{t("partyReference")} : {receipt.result.relatedPartyId}</p>:null}</details>{receipt.replayed?<p className="text-xs">{t("existingReceiptNoDuplicateCreated")}</p>:null}</div>:pending?<div className="space-y-2"><p className="text-xs text-dtsc-muted">{t("approvalExpiresAt")} {pending.expiresAt}</p><div className="flex flex-wrap gap-2"><Button type="button" disabled={disabled||busy} onClick={()=>void approval("execute")}>{t("confirmCreation")}</Button><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void approval("cancel")}>{t("cancelApproval")}</Button><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void approval("prepare")}>{t("checkReceiptRenewApproval")}</Button></div></div>:<><p className="text-xs text-dtsc-muted">{t("noCreationVerifiedYetIdenticalActionsFromThisMessageReuseTheExistingReceipt")}</p><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void approval("prepare")}>{t("prepareApproval")}</Button></>}
  </section>:null}
 </details>;
}
