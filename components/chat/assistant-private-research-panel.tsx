"use client";
import {translate} from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { parsePrivateReportEvidence, privateEvidenceRows, privateEvidenceCountChart, privateEvidenceCsv, privateEvidenceUnits, filterPrivateEvidenceRows } from "@/lib/ai/assistant-private-research-view";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { Button } from "@/components/ui/button";
import { privateResearchEndpoint, privateResearchInput, privateResearchFreshOnly, type PrivateResearchStep } from "@/lib/ai/assistant-private-research-contract";

const choices = ["FINANCE_RECEIVABLES_READ","FINANCE_TREASURY_READ","FINANCE_ASSETS_READ","FINANCE_PAYMENTS_READ","FINANCE_INVENTORY_READ","ERP_RETAIL_POS_READ","ERP_MOBILE_MONEY_READ","ERP_TELCO_READ","ERP_RETAIL_CLOSE_READ","ERP_HR_AGGREGATES_READ"] as const;
type Code=PrivateResearchStep["toolCode"];
type Report={sourceType:"PRIVATE_ERP";checkedAt:string;status:"completed"|"partial"|"unavailable";steps:unknown[];limitations:string[];historical?:boolean;persisted?:boolean};
export function AssistantPrivateResearchPanel({messageId,locale,disabled}:{messageId:string;locale:string;disabled:boolean}){
  const t=(key:string)=>translate(locale,"assistantPrivateResearch."+key);
  const [persist,setPersist]=useState(false);
  const [selected,setSelected]=useState<Code[]>([]);
  const [period,setPeriod]=useState("30");
  const [financePeriod,setFinancePeriod]=useState("30");
  const freshOnly=selected.some(privateResearchFreshOnly);
  const [currency,setCurrency]=useState("");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [report,setReport]=useState<Report|null>(null);
  const [unit,setUnit]=useState("");
  const units=report?privateEvidenceUnits(report.steps):[];
  const selectedUnit=units.includes(unit)?unit:"";
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  function change(code:Code){
    setSelected(current=>current.includes(code)?current.filter(v=>v!==code):current.length<3?[...current,code]:current);
    setReport(null);setError("");
  }
  async function run(){
    if(disabled||busy||request.current)return;
    const steps=selected.map(toolCode=>({toolCode,filters:(toolCode==="FINANCE_TREASURY_READ"||toolCode==="FINANCE_PAYMENTS_READ")?{periodDays:Number(financePeriod)}:toolCode==="FINANCE_RECEIVABLES_READ"||toolCode==="FINANCE_ASSETS_READ"||toolCode==="FINANCE_INVENTORY_READ"||toolCode==="ERP_HR_AGGREGATES_READ"?{}:{...(period==="custom"?{from,to}:{periodDays:Number(period)}),...(currency?{currencyCode:currency}:{})}}));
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
    <summary className="cursor-pointer font-semibold">{t("privateErpResearch")}</summary>
    <p className="my-2 text-xs text-dtsc-muted">{t("upToThreeAuthorizedSourcesNoPublicWebAiModelOrAutomaticSharingSavingIsOptional")}</p>
    <fieldset disabled={disabled||busy} className="space-y-2">
      {choices.map(code=><label key={code} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(code)} disabled={selected.length>=3&&!selected.includes(code)} onChange={()=>change(code)}/>{t("source_"+code)}</label>)}
      <label className="grid gap-1 text-sm">{t("retailPeriodDays")}<select className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" value={period} onChange={e=>{setPeriod(e.target.value);setReport(null);}}>{["7","30","90","365"].map(v=><option key={v}>{v}</option>)}<option value="custom">{t("customDates")}</option></select></label>
      {period==="custom"?<div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm">{t("from")}<input type="date" value={from} className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" onChange={e=>{setFrom(e.target.value);setReport(null);}}/></label><label className="grid gap-1 text-sm">{t("to")}<input type="date" value={to} className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" onChange={e=>{setTo(e.target.value);setReport(null);}}/></label></div>:null}
      <label className="grid gap-1 text-sm">{t("retailCurrencyOptionalIsoCode")}<input value={currency} maxLength={3} className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" onChange={e=>{setCurrency(e.target.value.toUpperCase());setReport(null);}}/></label>
      {(selected.includes("FINANCE_TREASURY_READ")||selected.includes("FINANCE_PAYMENTS_READ"))?<label className="grid gap-1 text-sm">{t("paymentsTreasuryRollingPeriodDays")}<select className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" value={financePeriod} onChange={e=>{setFinancePeriod(e.target.value);setReport(null);}}>{["7","30","90","365"].map(v=><option key={v}>{v}</option>)}</select></label>:null}
      {freshOnly?<p className="text-xs text-dtsc-muted">{t("theseSourcesAreFreshOnlyNoHistoricalCheckpointIsSavedSiteAssignmentsMayChange")}</p>:null}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={persist&&!freshOnly} disabled={freshOnly} onChange={e=>setPersist(e.target.checked)}/>{t("saveOrReplaceThePrivateReportAccessRecheckedOnReopening")}</label>
      <Button type="button" disabled={!selected.length||disabled||busy} onClick={()=>void run()}>{t("runPrivateResearch")}</Button>
    </fieldset>
    <div className="mt-2 flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void savedAction("GET")}>{t("reopenSavedReport")}</Button><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void savedAction("DELETE")}>{t("deleteSavedReport")}</Button></div>
    {busy?<p role="status">{t("readingAuthorizedSources")}</p>:null}
    {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
    {report?<section className="mt-3 space-y-2">
      <p role="status" className="font-semibold">{t("value_"+report.status)} · {report.checkedAt}{report.historical?(t("historicalReceipts")):""}{report.persisted?(t("saved")):""}</p>
      <p className="text-xs text-dtsc-muted">{t("datedResultOfIndependentReadsMissingValuesAreNotZeroDoNotCombineCurrenciesOrUnlikeMetrics")}</p>
      <label className="grid gap-1 text-sm">{t("resultCurrencyOrCount")}<select className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" value={selectedUnit} onChange={e=>setUnit(e.target.value)}><option value="">{t("allUnitsSeparate")}</option>{units.map(v=><option key={v} value={v}>{v==="COUNT"?(t("counts")):v}</option>)}</select></label>{report.steps.map((step,index)=>{const parsed=parsePrivateReportEvidence(step);if(!parsed)return <p key={index} className="rounded-lg border border-dtsc-border p-2 text-xs text-dtsc-muted">{t("sourceUnavailable")} · {index+1}</p>;const {evidence,auditId}=parsed;const label=t("source_"+evidence.toolCode);const rows=filterPrivateEvidenceRows(privateEvidenceRows(evidence),selectedUnit);const chart=selectedUnit&&selectedUnit!=="COUNT"?null:privateEvidenceCountChart(evidence);return <section key={index} className="min-w-0 rounded-lg border border-dtsc-border p-2"><h4 className="font-semibold">{label}</h4><p className="text-xs text-dtsc-muted">{evidence.asOf} · {t("value_"+evidence.readerStatus)}</p>{"scope" in evidence.data?<p className="break-words text-xs text-dtsc-muted">{t("scope")} : {t("scope_"+String(evidence.data.scope))}</p>:null}<p className="break-words text-xs text-dtsc-muted">{t("source")} : {"source" in evidence.data.provenance?evidence.data.provenance.source:"sources" in evidence.data.provenance?evidence.data.provenance.sources.join(" · "):"—"}</p><div tabIndex={0} role="region" aria-label={label} className="max-w-full overflow-auto"><table className="w-full text-left text-xs"><thead><tr><th scope="col">{t("metric")}</th><th scope="col">{t("unit")}</th><th scope="col">{t("value")}</th></tr></thead><tbody>{rows.map((row,i)=><tr key={i} className="border-t border-dtsc-border"><td className="py-2">{row.metric.includes(" / ")?row.metric.split(" / ").map(v=>t("metric_"+v)).join(" / "):t("metric_"+row.metric)}</td><td>{row.unit==="COUNT"?t("countUnit"):row.unit}</td><td className="tabular-nums">{row.value??(t("unavailable"))}</td></tr>)}</tbody></table></div>{!rows.length?<p className="text-xs text-dtsc-muted">{t("noReportedMetric")}</p>:null}{chart?<div className="mt-3 space-y-2" aria-label={t("countsByCategory")}>{chart.map(item=><div key={item.label}><div className="flex flex-wrap justify-between gap-1 text-xs"><span>{t("metric_"+item.label)}</span><span className="tabular-nums">{item.count}</span></div><div aria-hidden="true" className="mt-1 h-2 rounded bg-dtsc-soft"><div className="h-full rounded bg-cyan-600 dark:bg-cyan-400" style={{width:(item.count/Math.max(1,...chart.map(c=>c.count))*100)+"%"}}/></div></div>)}</div>:null}<details className="mt-2 text-xs"><summary className="cursor-pointer">{t("provenanceAndAudit")}</summary><pre className="whitespace-pre-wrap break-all">{JSON.stringify({auditId,provenance:evidence.data.provenance},null,2)}</pre></details></section>;})}
      <div tabIndex={0} role="region" aria-label={t("authorizedEvidence")} className="max-h-80 overflow-auto rounded-lg bg-dtsc-soft p-2"><pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify({steps:report.steps,limitations:report.limitations},null,2)}</pre></div>
      <Button type="button" variant="outline" disabled={disabled||busy} onClick={download}>{t("exportCompletePrivateJson")}</Button>
      <Button type="button" variant="outline" disabled={disabled||busy} onClick={downloadCsv}>{t("exportDisplayedAggregateCsv")}</Button><p className="text-xs text-dtsc-muted">{t("forExactLongDecimalsImportTheDecimalValueColumnAsTextJsonRetainsTheCompleteValidatedEvidence")}</p>
      <Button type="button" variant="ghost" onClick={()=>setReport(null)}>{t("clearReport")}</Button>
    </section>:null}
  </details>;
}
