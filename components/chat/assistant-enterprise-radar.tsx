"use client";
import {StudioSectionLabel} from "@/components/chat/assistant-studio-section-label";
import {translate} from "@/lib/i18n";
import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {toastError,toastSuccess} from "@/lib/client-toast";
import {confirmSensitiveAction} from "@/lib/client-confirmation";
import {radarRules,radarSettingsView,radarView,type RadarRule} from "@/lib/ai/assistant-radar-view";
const endpoint="/api/enterprise/ai/settings?feature=radar";

export function AssistantEnterpriseRadar({locale,disabled}:{locale:string;disabled:boolean}){
 const t=(key:string)=>translate(locale,"assistantRadar."+key);
 const [organizationId,setOrganizationId]=useState("");
 const [settings,setSettings]=useState<ReturnType<typeof radarSettingsView.parse>|null>(null);
 const [rule,setRule]=useState<RadarRule>("OVERDUE_RECEIVABLES");
 const [report,setReport]=useState<ReturnType<typeof radarView>>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 async function request(command:"refresh"|"run"|"enable"|"disable"){
   if(disabled||active.current)return;
   const controller=new AbortController();active.current=controller;setBusy(true);setError("");setReport(null);
   try{
     if(command==="enable"||command==="disable"){
       const decision=await confirmSensitiveAction({title:command==="enable"?(t("enableOnDemandRadar")):(t("disableRadar")),description:t("thisChangesTheOrganizationSettingNoAlertsAreScheduledAndNoBusinessRecordsAreChanged"),confirmLabel:t("confirm"),tone:"warning"});
       if(!decision.confirmed||controller.signal.aborted)return;
     }
     const ctx=await fetch("/api/ai/agent/context",{cache:"no-store",signal:controller.signal});
     const context=await ctx.json();
     const org=typeof context.organizationId==="string"&&context.activeContext==="ORGANIZATION"?context.organizationId:"";
     if(!ctx.ok||!org||(organizationId&&organizationId!==org)){setSettings(null);setOrganizationId("");throw Error("CONTEXT");}
     setOrganizationId(org);
     const url=endpoint+"&"+new URLSearchParams({organizationId:org});
     if(command==="run"){
       const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,cache:"no-store",body:JSON.stringify({organizationId:org,analysis:{rule,limit:12}})});
       if(!response.ok)throw Error("READ");
       const data=radarView(rule,await response.json());
       if(!data)throw Error("RESULT");
       if(!controller.signal.aborted)setReport(data);
     }else{
       if(command!=="refresh"){
         const response=await fetch(endpoint,{method:"PATCH",headers:{"Content-Type":"application/json"},signal:controller.signal,cache:"no-store",body:JSON.stringify({organizationId:org,enabled:command==="enable"})});
         if(!response.ok)throw Error("SETTING");
         toastSuccess(command==="enable"?(t("radarEnabled")):(t("radarDisabled")));
       }
       const response=await fetch(url,{cache:"no-store",signal:controller.signal});
       const parsed=radarSettingsView.safeParse(await response.json());
       if(!response.ok||!parsed.success)throw Error("SETTING");
       if(!controller.signal.aborted)setSettings(parsed.data);
     }
   }catch{if(!controller.signal.aborted){setSettings(null);setReport(null);const message=t("radarUnavailableOrAuthorizationChangedRefreshTheSettings");setError(message);toastError(message);}}
   finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
 }
 return <details className="min-w-0 rounded-xl border border-dtsc-border p-3" data-enterprise-radar>
  <summary className="min-h-11 cursor-pointer py-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2"><StudioSectionLabel kind="radar">{t("enterpriseRadar")}</StudioSectionLabel></summary>
  <p className="my-2 text-xs text-dtsc-muted">{t("fiveOnDemandChecksForTheActiveOrganizationNoAutomaticMonitoringNoNotificationOrAccountingEntryResultsDependOnYourCurrentPermissions")}</p>
  <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={disabled||busy} onClick={()=>void request("refresh")}>{t("refreshStatus")}</Button>{settings?.canManageSettings?<Button type="button" size="sm" variant="outline" disabled={disabled||busy} onClick={()=>void request(settings.enabled?"disable":"enable")}>{settings.enabled?(t("disable")):(t("enable"))}</Button>:null}</div>
  <p role="status" className="mt-2 text-xs text-dtsc-muted">{busy?(t("checking")):settings?(settings.available?(t("available")):settings.enabled?(t("enabledButUnavailable")):(t("disabled"))):(t("statusNotChecked"))}</p>
  {settings?.available?<fieldset disabled={disabled||busy} className="mt-2 grid gap-2 text-sm"><label className="grid gap-1">{t("rule")}<select className="min-h-11 min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2" value={rule} onChange={e=>{setRule(e.target.value as RadarRule);setReport(null);}}>{radarRules.map(([id])=><option key={id} value={id}>{t("rule_"+id)}</option>)}</select></label><Button type="button" onClick={()=>void request("run")}>{t("runCheck")}</Button></fieldset>:null}
  {error?<p role="alert" className="mt-2 text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
  {report?<section className="mt-3 space-y-2 rounded-lg border border-dtsc-border p-2"><p className="text-sm font-semibold">{report.total} · {t("matchingRecords")}</p><p className="text-xs text-dtsc-muted">{report.asOf} · {t("scope_"+report.scope)}</p>{report.truncated?<p className="text-xs text-dtsc-muted">{t("showingALimitedSampleTotalCoversTheFullAuthorizedScope")}</p>:null}{report.totalsByCurrency?.map(row=><p key={row.currencyCode} className="text-sm tabular-nums">{row.currencyCode} · {row.amount??"—"} · {row.count}</p>)}<details className="text-xs text-dtsc-muted"><summary>{t("sourceDetails")}</summary><p className="break-words">{report.source} · {report.timeBasis}</p></details>{report.items.map((item,index)=><dl key={index} className="grid grid-cols-2 gap-2 rounded border border-dtsc-border p-2 text-xs">{Object.entries(item).map(([key,value])=><div key={key} className="min-w-0"><dt className="text-dtsc-muted">{t("field_"+key)}</dt><dd className="break-words">{value===null?"—":(key==="status"||key==="priority"||key==="direction")?t("value_"+value):value}</dd></div>)}</dl>)}<p className="text-xs text-dtsc-muted">{t("readOnlyNoBusinessRecordChanged")}</p></section>:null}
 </details>;
}
