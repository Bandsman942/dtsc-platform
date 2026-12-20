"use client";

import { useState } from "react";
import { translateActivities, type ActivitiesKey } from "@/lib/i18n";
import type { ActivityFilters, ActivitySnapshot } from "@/lib/activities-workspace";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import type { ProfessionalReportExportModel } from "@/lib/reporting/professional-export";
import { userLocale } from "@/lib/user-format";

export function ActivityReport({data,filters:f,locale}:{data:ActivitySnapshot;filters:ActivityFilters;locale?:string|null}) {
  const [failed,setFailed]=useState(false);
  const t=(key:ActivitiesKey)=>translateActivities(locale,key);
  const format=(value:string)=>formatEnumLabelForLocale(value,locale);
  const scope=[t(f.scope==="team"?"desk.team":"desk.mine"),f.q,f.owner,f.priority&&format(f.priority),f.status&&format(f.status),
    f.start||f.end?[f.start||"…",f.end||"…"].join(" – "):t("desk.allTime")].filter(Boolean).join(" · ");
  const kpis=[
    {label:t("desk.selected"),value:String(data.filtered),numericValue:data.filtered},
    {label:t("desk.total"),value:String(data.total),numericValue:data.total},
    {label:t("desk.overdue"),value:String(data.overdue),numericValue:data.overdue},
    {label:t("desk.rate"),value:data.dated?new Intl.NumberFormat(userLocale({locale}),{style:"percent",maximumFractionDigits:1}).format(data.onTime/data.dated)+` (${data.onTime}/${data.dated})`:"—"},
  ];
  const chart=Object.entries(data.counts).map(([key,value])=>({label:format(key),value}));
  const model:ProfessionalReportExportModel={
    title:t("desk.report"),subtitle:scope,generatedLabel:new Date(data.generated).toLocaleString(userLocale({locale}),{timeZone:"UTC"})+" UTC",
    organizationName:t("desk.internal"),filenameBase:"DTSC-"+data.today,kpis,chartTitle:t("desk.summary"),chart,
    columns:[{key:"label",label:t("desk.status")},{key:"value",label:t("desk.selected")}],
    rows:chart,insights:[{title:t("desk.rate"),body:t("desk.definition")}],
    filters:[{label:t("desk.filters"),value:scope}],includeCompleteSummary:true,
  };
  async function download(pdf:boolean){
    setFailed(false);
    try{
      if(pdf) (await import("@/lib/reporting/professional-pdf-v2")).downloadProfessionalPdfV2(model);
      else (await import("@/lib/reporting/professional-export")).downloadProfessionalXlsx(model);
    }catch{setFailed(true)}
  }
  return <section className="aw-stack" data-activity-report>
    <h3>{t("desk.report")}</h3><small>{scope}</small>
    <dl className="aw-kpi">{kpis.map(kpi=><div key={kpi.label}><dt>{kpi.label}</dt><dd>{kpi.value}</dd></div>)}</dl>
    <p className="aw-caption">{t("desk.definition")}</p>
    <h3>{t("desk.summary")}</h3>
    {chart.map(point=><div className="aw-chart" key={point.label}><span>{point.label}</span><progress value={point.value} max={data.filtered} aria-label={point.label}/><strong>{point.value}</strong></div>)}
    <div className="aw-line"><button className="aw-button" disabled={!chart.length} onClick={()=>download(true)}>{t("desk.print")}</button>
      <button className="aw-button" disabled={!chart.length} onClick={()=>download(false)}>{t("desk.excel")}</button></div>
    {failed && <p role="alert">{t("updateError")}</p>}
  </section>;
}
