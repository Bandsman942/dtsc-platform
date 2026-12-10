"use client";
import {StudioSectionLabel} from "@/components/chat/assistant-studio-section-label";
import {translate} from "@/lib/i18n";
import { z } from "zod";
import { useEffect, useRef, useState } from "react";
import { parsePrivateReportEvidence, privateEvidenceRows, privateEvidenceCountChart, privateEvidenceCsv, privateEvidenceUnits, filterPrivateEvidenceRows } from "@/lib/ai/assistant-private-research-view";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { Button } from "@/components/ui/button";
import { privateResearchEndpoint, privateResearchInput, privateResearchFreshOnly, type PrivateResearchStep } from "@/lib/ai/assistant-private-research-contract";

const choices = ["FINANCE_CASH_READ","FINANCE_RECEIVABLES_READ","FINANCE_TREASURY_READ","FINANCE_ASSETS_READ","FINANCE_PAYMENTS_READ","FINANCE_INVENTORY_READ","ERP_RETAIL_POS_READ","ERP_MOBILE_MONEY_READ","ERP_TELCO_READ","ERP_RETAIL_CLOSE_READ","ERP_HR_AGGREGATES_READ"] as const;
type Code=PrivateResearchStep["toolCode"];
const retailCodes=new Set<string>(["ERP_RETAIL_POS_READ","ERP_MOBILE_MONEY_READ","ERP_TELCO_READ","ERP_RETAIL_CLOSE_READ"]);
const siteList=z.object({items:z.array(z.object({id:z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),name:z.string().max(500),code:z.string().max(128)})).max(50),pagination:z.object({page:z.number().int().positive(),pageCount:z.number().int().positive()})});
type Report={sourceType:"PRIVATE_ERP";checkedAt:string;status:"completed"|"partial"|"unavailable";steps:unknown[];limitations:string[];historical?:boolean;persisted?:boolean};
export function AssistantPrivateResearchPanel({messageId,locale,disabled}:{messageId:string;locale:string;disabled:boolean}){
  const t=(key:string)=>translate(locale,"assistantPrivateResearch."+key);
  const [persist,setPersist]=useState(false);
  const [selected,setSelected]=useState<Code[]>([]);
  const [period,setPeriod]=useState("30");
  const [financePeriod,setFinancePeriod]=useState("30");
  const [currency,setCurrency]=useState("");
  const [siteId,setSiteId]=useState("");
  const freshOnly=selected.some(code=>privateResearchFreshOnly(code,siteId||undefined));
  const [siteQuery,setSiteQuery]=useState("");
  const [sites,setSites]=useState<z.infer<typeof siteList>|null>(null);
  const [siteBusy,setSiteBusy]=useState(false);
  const [siteError,setSiteError]=useState("");
  const [selectedSite,setSelectedSite]=useState<{id:string;name:string;code:string}|null>(null);
  const [siteOrg,setSiteOrg]=useState("");
  const siteRequest=useRef<AbortController|null>(null);
  const retailSelected=selected.some(code=>retailCodes.has(code));
  const cashSelected=selected.includes("FINANCE_CASH_READ");
  const receivablesSelected=selected.includes("FINANCE_RECEIVABLES_READ");
  const siteSelected=retailSelected||cashSelected||receivablesSelected;
  const rollingSelected=selected.some(code=>code==="FINANCE_TREASURY_READ"||code==="FINANCE_PAYMENTS_READ"||code==="FINANCE_CASH_READ");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [report,setReport]=useState<Report|null>(null);
  const [unit,setUnit]=useState("");
  const units=report?privateEvidenceUnits(report.steps):[];
  const selectedUnit=units.includes(unit)?unit:"";
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>{request.current?.abort();siteRequest.current?.abort();},[]);
  async function loadSites(page=1){
    if(disabled||busy||siteRequest.current)return;
    const controller=new AbortController();siteRequest.current=controller;setSiteBusy(true);setSiteError("");
    try{
      const contextResponse=await fetch("/api/ai/agent/context",{cache:"no-store",signal:controller.signal});
      const context=await contextResponse.json();
      const organization=typeof context.organizationId==="string"&&context.activeContext==="ORGANIZATION"?context.organizationId:"";
      if(!contextResponse.ok||!organization||(siteOrg&&siteOrg!==organization))throw Error("CONTEXT");
      setSiteOrg(organization);
      const query=new URLSearchParams({page:String(page),pageSize:"25",status:"ACTIVE",search:siteQuery.trim()});
      const response=await fetch("/api/enterprise/"+encodeURIComponent(organization)+"/sites?"+query,{cache:"no-store",signal:controller.signal});
      const parsed=siteList.safeParse(await response.json());
      if(!response.ok||!parsed.success)throw Error("SITES");
      if(!controller.signal.aborted)setSites(parsed.data);
    }catch{if(!controller.signal.aborted){setSites(null);setSiteError(t("siteListUnavailable"));}}
    finally{if(siteRequest.current===controller){siteRequest.current=null;if(!controller.signal.aborted)setSiteBusy(false);}}
  }
  function change(code:Code){
    setSelected(current=>current.includes(code)?current.filter(v=>v!==code):current.length<3?[...current,code]:current);
    setReport(null);setError("");
  }
  async function run(){
    if(disabled||busy||request.current)return;
    const steps=selected.map(toolCode=>({toolCode,filters:toolCode==="FINANCE_CASH_READ"?{periodDays:Number(financePeriod),...(siteId?{siteId}:{})}:(toolCode==="FINANCE_TREASURY_READ"||toolCode==="FINANCE_PAYMENTS_READ")?{periodDays:Number(financePeriod)}:toolCode==="FINANCE_RECEIVABLES_READ"?{...(siteId?{siteId}:{})}:toolCode==="FINANCE_ASSETS_READ"||toolCode==="FINANCE_INVENTORY_READ"||toolCode==="ERP_HR_AGGREGATES_READ"?{}:{...(period==="custom"?{from,to}:{periodDays:Number(period)}),...(currency?{currencyCode:currency}:{}),...(siteId?{siteId}:{})}}));
    const parsed=privateResearchInput.safeParse({scope:"enterprise",messageId,privateOnly:true,steps,persist:persist&&!freshOnly});
    if(!parsed.success){setError(t("invalidFilters"));return;}
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");setReport(null);
    try{
      const response=await fetch(privateResearchEndpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(parsed.data),cache:"no-store",signal:controller.signal});
      if(!response.ok){if(!controller.signal.aborted)setError(t("researchUnavailableOrAccessDenied"));return;}
      const data=await response.json() as Report;
      if(!controller.signal.aborted&&data.sourceType==="PRIVATE_ERP"&&Array.isArray(data.steps)&&Array.isArray(data.limitations))setReport(data);
    }catch{if(!controller.signal.aborted)setError(t("researchUnavailable"));}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  async function savedAction(method:"GET"|"DELETE"){
    if(disabled||busy||request.current)return;
    if(method==="DELETE"&&!(await confirmSensitiveAction({title:t("deleteSavedReportQuestion"),description:t("onlyThePrivateReportReferenceIsDeletedAuditReceiptsAreRetained"),confirmLabel:t("delete"),tone:"warning"})).confirmed)return;
    if(request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");setReport(null);
    try{
      const response=await fetch(privateResearchEndpoint+"&"+new URLSearchParams({messageId}),{method,cache:"no-store",signal:controller.signal});
      if(!response.ok){if(!controller.signal.aborted)setError(response.status===404?(t("noSavedReport")):(t("reportUnavailableOrAccessChanged")));return;}
      const data=await response.json();
      if(!controller.signal.aborted&&method==="GET"&&data.sourceType==="PRIVATE_ERP"&&Array.isArray(data.steps)&&Array.isArray(data.limitations))setReport(data);
    }catch{if(!controller.signal.aborted)setError(t("requestFailed"));}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  function downloadCsv(){
    if(disabled||busy||!report)return;
    const url=URL.createObjectURL(new Blob([privateEvidenceCsv(report.steps,Boolean(report.historical),selectedUnit)],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="dtsc-private-erp-research.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function download(){
    if(disabled||busy||!report)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="dtsc-private-erp-research.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <details data-private-erp-research className="min-w-0 rounded-xl border border-dtsc-border p-3">
    <summary className="min-h-11 cursor-pointer py-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2"><StudioSectionLabel kind="research">{t("privateErpResearch")}</StudioSectionLabel></summary>
    <p className="my-2 text-xs text-dtsc-muted">{t("upToThreeAuthorizedSourcesNoPublicWebAiModelOrAutomaticSharingSavingIsOptional")}</p>
    <fieldset disabled={disabled||busy} className="space-y-2">
      {choices.map(code=><label key={code} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(code)} disabled={selected.length>=3&&!selected.includes(code)} onChange={()=>change(code)}/>{t("source_"+code)}</label>)}
      {siteSelected?<section data-private-site-filter className="min-w-0 space-y-2 rounded-lg border border-dtsc-border bg-dtsc-page p-2"><h5 className="font-semibold"><StudioSectionLabel kind="filter" compact>{t("retailSiteFilter")}</StudioSectionLabel></h5><p className="text-xs text-dtsc-muted">{t("retailSiteHelp")}</p><div className="flex min-w-0 flex-wrap gap-2"><label className="grid min-w-0 flex-1 gap-1 text-xs">{t("siteSearch")}<input className="min-h-11 min-w-0 rounded border border-dtsc-border bg-dtsc-surface px-2" value={siteQuery} maxLength={120} disabled={siteBusy} onChange={e=>setSiteQuery(e.target.value)}/></label><Button type="button" variant="outline" className="self-end" disabled={siteBusy} onClick={()=>void loadSites()}>{t("siteLoad")}</Button></div>{siteBusy?<p role="status" className="text-xs">{t("siteLoading")}</p>:null}{siteError?<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{siteError}</p>:null}<label className="grid min-w-0 gap-1 text-sm">{t("retailSiteFilter")}<select data-private-site-select className="min-h-11 min-w-0 rounded border border-dtsc-border bg-dtsc-surface px-2" value={siteId} disabled={siteBusy} onChange={e=>{const value=e.target.value;setSiteId(value);setSelectedSite(sites?.items.find(item=>item.id===value)??null);setReport(null);}}><option value="">{t("allAuthorizedSites")}</option>{selectedSite&&!sites?.items.some(item=>item.id===selectedSite.id)?<option value={selectedSite.id}>{selectedSite.name} · {selectedSite.code}</option>:null}{sites?.items.map(item=><option key={item.id} value={item.id}>{item.name} · {item.code}</option>)}</select></label>{sites?<div className="flex flex-wrap items-center gap-2 text-xs"><Button type="button" variant="outline" size="sm" disabled={siteBusy||sites.pagination.page<=1} onClick={()=>void loadSites(sites.pagination.page-1)}>{t("sitePrevious")}</Button><span>{sites.pagination.page} / {sites.pagination.pageCount}</span><Button type="button" variant="outline" size="sm" disabled={siteBusy||sites.pagination.page>=sites.pagination.pageCount} onClick={()=>void loadSites(sites.pagination.page+1)}>{t("siteNext")}</Button></div>:null}</section>:null}
      {cashSelected?<p className="rounded-lg border border-dtsc-border p-2 text-xs text-dtsc-muted">{t("cashSessionHelp")}</p>:null}
      {receivablesSelected?<p className="rounded-lg border border-dtsc-border p-2 text-xs text-dtsc-muted">{t("receivablesSiteHelp")}</p>:null}
      {retailSelected?<><label className="grid gap-1 text-sm">{t("retailPeriodDays")}<select className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" value={period} onChange={e=>{setPeriod(e.target.value);setReport(null);}}>{["7","30","90","365"].map(v=><option key={v}>{v}</option>)}<option value="custom">{t("customDates")}</option></select></label>
      {period==="custom"?<div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm">{t("from")}<input type="date" value={from} className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" onChange={e=>{setFrom(e.target.value);setReport(null);}}/></label><label className="grid gap-1 text-sm">{t("to")}<input type="date" value={to} className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" onChange={e=>{setTo(e.target.value);setReport(null);}}/></label></div>:null}
      <label className="grid gap-1 text-sm">{t("retailCurrencyOptionalIsoCode")}<input value={currency} maxLength={3} className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" onChange={e=>{setCurrency(e.target.value.toUpperCase());setReport(null);}}/></label>
      </>:null}
      {rollingSelected?<label className="grid gap-1 text-sm">{t("paymentsTreasuryRollingPeriodDays")}<select className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" value={financePeriod} onChange={e=>{setFinancePeriod(e.target.value);setReport(null);}}>{["7","30","90","365"].map(v=><option key={v}>{v}</option>)}</select></label>:null}
      {freshOnly?<p className="text-xs text-dtsc-muted">{t("theseSourcesAreFreshOnlyNoHistoricalCheckpointIsSavedSiteAssignmentsMayChange")}</p>:null}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={persist&&!freshOnly} disabled={freshOnly} onChange={e=>setPersist(e.target.checked)}/>{t("saveOrReplaceThePrivateReportAccessRecheckedOnReopening")}</label>
      <Button type="button" disabled={!selected.length||disabled||busy||siteBusy} onClick={()=>void run()}>{t("runPrivateResearch")}</Button>
    </fieldset>
    <div className="mt-2 flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void savedAction("GET")}>{t("reopenSavedReport")}</Button><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void savedAction("DELETE")}>{t("deleteSavedReport")}</Button></div>
    {busy?<p role="status">{t("readingAuthorizedSources")}</p>:null}
    {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
    {report?<section className="mt-3 space-y-2">
      <p role="status" className="font-semibold">{t("value_"+report.status)} · {report.checkedAt}{report.historical?(t("historicalReceipts")):""}{report.persisted?(t("saved")):""}</p>
      <p className="text-xs text-dtsc-muted">{t("datedResultOfIndependentReadsMissingValuesAreNotZeroDoNotCombineCurrenciesOrUnlikeMetrics")}</p>
      <label className="grid gap-1 text-sm">{t("resultCurrencyOrCount")}<select className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" value={selectedUnit} onChange={e=>setUnit(e.target.value)}><option value="">{t("allUnitsSeparate")}</option>{units.map(v=><option key={v} value={v}>{v==="COUNT"?(t("counts")):v}</option>)}</select></label>{report.steps.map((step,index)=>{const parsed=parsePrivateReportEvidence(step);if(!parsed)return <p key={index} className="rounded-lg border border-dtsc-border p-2 text-xs text-dtsc-muted">{t("sourceUnavailable")} · {index+1}</p>;const {evidence,auditId}=parsed;const label=t("source_"+evidence.toolCode);const rows=filterPrivateEvidenceRows(privateEvidenceRows(evidence),selectedUnit);const chart=selectedUnit&&selectedUnit!=="COUNT"?null:privateEvidenceCountChart(evidence);return <section key={index} className="min-w-0 rounded-lg border border-dtsc-border p-2"><h4 className="font-semibold">{label}</h4><p className="text-xs text-dtsc-muted">{evidence.asOf} · {t("value_"+evidence.readerStatus)}</p>{"periodStart" in evidence.data?<p className="break-words text-xs text-dtsc-muted">{t("resultPeriod")} : {evidence.data.periodStart} – {evidence.data.periodEnd}</p>:null}{"sessionAnalytics" in evidence.data?<p className="text-xs text-dtsc-muted">{t("cashSessionHelp")}</p>:null}{"siteId" in evidence.data?<p className="break-words text-xs text-dtsc-muted">{t("retailSiteFilter")} : {evidence.data.siteId?(selectedSite?.id===evidence.data.siteId?selectedSite.name:t("specificSite")):t("allAuthorizedSites")}</p>:null}{"scope" in evidence.data?<p className="break-words text-xs text-dtsc-muted">{t("scope")} : {t("scope_"+String(evidence.data.scope))}</p>:null}<p className="break-words text-xs text-dtsc-muted">{t("source")} : {"source" in evidence.data.provenance?evidence.data.provenance.source:"sources" in evidence.data.provenance?evidence.data.provenance.sources.join(" · "):"—"}</p><div tabIndex={0} role="region" aria-label={label} className="max-w-full overflow-auto"><table className="w-full text-left text-xs"><thead><tr><th scope="col">{t("metric")}</th><th scope="col">{t("unit")}</th><th scope="col">{t("value")}</th></tr></thead><tbody>{rows.map((row,i)=><tr key={i} className="border-t border-dtsc-border"><td className="py-2">{row.metric.includes(" / ")?row.metric.split(" / ").map(v=>t("metric_"+v)).join(" / "):t("metric_"+row.metric)}</td><td>{row.unit==="COUNT"?t("countUnit"):row.unit}</td><td className="tabular-nums">{row.value??(t("unavailable"))}</td></tr>)}</tbody></table></div>{!rows.length?<p className="text-xs text-dtsc-muted">{t("noReportedMetric")}</p>:null}{chart?<div className="mt-3 space-y-2" aria-label={t("countsByCategory")}>{chart.map(item=><div key={item.label}><div className="flex flex-wrap justify-between gap-1 text-xs"><span>{t("metric_"+item.label)}</span><span className="tabular-nums">{item.count}</span></div><div aria-hidden="true" className="mt-1 h-2 rounded bg-dtsc-soft"><div className="h-full rounded bg-cyan-600 dark:bg-cyan-400" style={{width:(item.count/Math.max(1,...chart.map(c=>c.count))*100)+"%"}}/></div></div>)}</div>:null}<details className="mt-2 text-xs"><summary className="cursor-pointer">{t("provenanceAndAudit")}</summary><pre className="whitespace-pre-wrap break-all">{JSON.stringify({auditId,provenance:evidence.data.provenance},null,2)}</pre></details></section>;})}
      <div tabIndex={0} role="region" aria-label={t("authorizedEvidence")} className="max-h-80 overflow-auto rounded-lg bg-dtsc-soft p-2"><pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify({steps:report.steps,limitations:report.limitations},null,2)}</pre></div>
      <Button type="button" variant="outline" disabled={disabled||busy} onClick={download}>{t("exportCompletePrivateJson")}</Button>
      <Button type="button" variant="outline" disabled={disabled||busy} onClick={downloadCsv}>{t("exportDisplayedAggregateCsv")}</Button><p className="text-xs text-dtsc-muted">{t("forExactLongDecimalsImportTheDecimalValueColumnAsTextJsonRetainsTheCompleteValidatedEvidence")}</p>
      <Button type="button" variant="ghost" onClick={()=>setReport(null)}>{t("clearReport")}</Button>
    </section>:null}
  </details>;
}
