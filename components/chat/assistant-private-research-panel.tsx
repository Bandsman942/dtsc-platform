"use client";
import { useEffect, useRef, useState } from "react";
import { parsePrivateReportEvidence, privateEvidenceRows, privateEvidenceCountChart, privateEvidenceCsv } from "@/lib/ai/assistant-private-research-view";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { Button } from "@/components/ui/button";
import { privateResearchEndpoint, privateResearchInput, privateResearchFreshOnly, type PrivateResearchStep } from "@/lib/ai/assistant-private-research-contract";

const choices = [
  ["FINANCE_RECEIVABLES_READ","Créances","Receivables"],
  ["FINANCE_TREASURY_READ","Flux de trésorerie (lecture actuelle)","Treasury flows (fresh read)"],
  ["FINANCE_ASSETS_READ","Immobilisations (lecture actuelle)","Assets (fresh read)"],
  ["FINANCE_PAYMENTS_READ","Paiements confirmés","Confirmed payments"],
  ["FINANCE_INVENTORY_READ","Valeur du stock (lecture actuelle)","Inventory value (fresh read)"],
  ["ERP_RETAIL_POS_READ","Ventes POS","POS sales"],
  ["ERP_MOBILE_MONEY_READ","Mobile Money","Mobile Money"],
  ["ERP_TELCO_READ","Recharges","Top-ups"],
  ["ERP_RETAIL_CLOSE_READ","Clôtures","Store closings"],
  ["ERP_HR_AGGREGATES_READ","Effectifs agrégés","Aggregate headcount"],
] as const;
type Code=PrivateResearchStep["toolCode"];
type Report={sourceType:"PRIVATE_ERP";checkedAt:string;status:"completed"|"partial"|"unavailable";steps:unknown[];limitations:string[];historical?:boolean;persisted?:boolean};
export function AssistantPrivateResearchPanel({messageId,locale,disabled}:{messageId:string;locale:string;disabled:boolean}){
  const en=locale==="en";
  const [persist,setPersist]=useState(false);
  const [selected,setSelected]=useState<Code[]>([]);
  const [period,setPeriod]=useState("30");
  const [financePeriod,setFinancePeriod]=useState("30");
  const freshOnly=selected.some(privateResearchFreshOnly);
  const [currency,setCurrency]=useState("");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [report,setReport]=useState<Report|null>(null);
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
    if(!parsed.success){setError(en?"Invalid filters.":"Filtres invalides.");return;}
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");setReport(null);
    try{
      const response=await fetch(privateResearchEndpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(parsed.data),cache:"no-store",signal:controller.signal});
      if(!response.ok){if(!controller.signal.aborted)setError(en?"Research unavailable or access denied.":"Recherche indisponible ou accès refusé.");return;}
      const data=await response.json() as Report;
      if(!controller.signal.aborted&&data.sourceType==="PRIVATE_ERP"&&Array.isArray(data.steps)&&Array.isArray(data.limitations))setReport(data);
    }catch{if(!controller.signal.aborted)setError(en?"Research unavailable.":"Recherche indisponible.");}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  async function savedAction(method:"GET"|"DELETE"){
    if(disabled||busy||request.current)return;
    if(method==="DELETE"&&!(await confirmSensitiveAction({title:en?"Delete saved report?":"Supprimer le rapport enregistré ?",description:en?"Only the private report reference is deleted. Audit receipts are retained.":"Seule la référence privée est supprimée. Les reçus d’audit sont conservés.",confirmLabel:en?"Delete":"Supprimer",tone:"warning"})).confirmed)return;
    if(request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");setReport(null);
    try{
      const response=await fetch(privateResearchEndpoint+"&"+new URLSearchParams({messageId}),{method,cache:"no-store",signal:controller.signal});
      if(!response.ok){if(!controller.signal.aborted)setError(response.status===404?(en?"No saved report.":"Aucun rapport enregistré."):(en?"Report unavailable or access changed.":"Rapport indisponible ou droits modifiés."));return;}
      const data=await response.json();
      if(!controller.signal.aborted&&method==="GET"&&data.sourceType==="PRIVATE_ERP"&&Array.isArray(data.steps)&&Array.isArray(data.limitations))setReport(data);
    }catch{if(!controller.signal.aborted)setError(en?"Request failed.":"Échec de la requête.");}
    finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  function downloadCsv(){
    if(disabled||busy||!report)return;
    const url=URL.createObjectURL(new Blob([privateEvidenceCsv(report.steps,Boolean(report.historical))],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="dtsc-private-erp-research.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function download(){
    if(disabled||busy||!report)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="dtsc-private-erp-research.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <details data-private-erp-research className="min-w-0 rounded-xl border border-dtsc-border p-3">
    <summary className="cursor-pointer font-semibold">{en?"Private ERP research":"Recherche ERP privée"}</summary>
    <p className="my-2 text-xs text-dtsc-muted">{en?"Up to three authorized sources. No public web, AI model or automatic sharing. Saving is optional.":"Jusqu’à trois sources autorisées. Aucun web public, modèle IA ou partage automatique. Enregistrement facultatif."}</p>
    <fieldset disabled={disabled||busy} className="space-y-2">
      {choices.map(([code,fr,label])=><label key={code} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(code)} disabled={selected.length>=3&&!selected.includes(code)} onChange={()=>change(code)}/>{en?label:fr}</label>)}
      <label className="grid gap-1 text-sm">{en?"Retail period (days)":"Période Retail (jours)"}<select className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" value={period} onChange={e=>{setPeriod(e.target.value);setReport(null);}}>{["7","30","90","365"].map(v=><option key={v}>{v}</option>)}<option value="custom">{en?"Custom dates":"Dates personnalisées"}</option></select></label>
      {period==="custom"?<div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm">{en?"From":"Du"}<input type="date" value={from} className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" onChange={e=>{setFrom(e.target.value);setReport(null);}}/></label><label className="grid gap-1 text-sm">{en?"To":"Au"}<input type="date" value={to} className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" onChange={e=>{setTo(e.target.value);setReport(null);}}/></label></div>:null}
      <label className="grid gap-1 text-sm">{en?"Retail currency (optional ISO code)":"Devise Retail (code ISO facultatif)"}<input value={currency} maxLength={3} className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" onChange={e=>{setCurrency(e.target.value.toUpperCase());setReport(null);}}/></label>
      {(selected.includes("FINANCE_TREASURY_READ")||selected.includes("FINANCE_PAYMENTS_READ"))?<label className="grid gap-1 text-sm">{en?"Payments / treasury rolling period (days)":"Paiements / trésorerie : période glissante (jours)"}<select className="min-h-11 rounded border border-dtsc-border bg-dtsc-page px-2" value={financePeriod} onChange={e=>{setFinancePeriod(e.target.value);setReport(null);}}>{["7","30","90","365"].map(v=><option key={v}>{v}</option>)}</select></label>:null}
      {freshOnly?<p className="text-xs text-dtsc-muted">{en?"These sources are fresh-only. No historical checkpoint is saved; site assignments may change.":"Ces sources exigent une lecture actuelle. Aucun rapport historique n’est enregistré ; les affectations de sites peuvent changer."}</p>:null}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={persist&&!freshOnly} disabled={freshOnly} onChange={e=>setPersist(e.target.checked)}/>{en?"Save or replace the private report (access rechecked on reopening)":"Enregistrer ou remplacer le rapport privé (droits revérifiés à la réouverture)"}</label>
      <Button type="button" disabled={!selected.length||disabled||busy} onClick={()=>void run()}>{en?"Run private research":"Exécuter la recherche privée"}</Button>
    </fieldset>
    <div className="mt-2 flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void savedAction("GET")}>{en?"Reopen saved report":"Rouvrir le rapport enregistré"}</Button><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void savedAction("DELETE")}>{en?"Delete saved report":"Supprimer le rapport enregistré"}</Button></div>
    {busy?<p role="status">{en?"Reading authorized sources…":"Lecture des sources autorisées…"}</p>:null}
    {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
    {report?<section className="mt-3 space-y-2">
      <p role="status" className="font-semibold">{report.status} · {report.checkedAt}{report.historical?(en?" · Historical receipts":" · Reçus historiques"):""}{report.persisted?(en?" · Saved":" · Enregistré"):""}</p>
      <p className="text-xs text-dtsc-muted">{en?"Dated result of independent reads; missing values are not zero. Do not combine currencies or unlike metrics.":"Résultat daté de lectures indépendantes ; une valeur absente n’est pas zéro. Ne pas additionner des devises ou indicateurs différents."}</p>
      {report.steps.map((step,index)=>{const parsed=parsePrivateReportEvidence(step);if(!parsed)return <p key={index} className="rounded-lg border border-dtsc-border p-2 text-xs text-dtsc-muted">{en?"Source unavailable":"Source indisponible"} · {index+1}</p>;const {evidence,auditId}=parsed;const label=choices.find(c=>c[0]===evidence.toolCode);const rows=privateEvidenceRows(evidence);const chart=privateEvidenceCountChart(evidence);return <section key={index} className="min-w-0 rounded-lg border border-dtsc-border p-2"><h4 className="font-semibold">{label?.[en?2:1]??evidence.toolCode}</h4><p className="text-xs text-dtsc-muted">{evidence.asOf} · {evidence.readerStatus}</p>{"scope" in evidence.data?<p className="break-words text-xs text-dtsc-muted">{en?"Scope":"Périmètre"} : {String(evidence.data.scope)}</p>:null}<p className="break-words text-xs text-dtsc-muted">{en?"Source":"Source"} : {"source" in evidence.data.provenance?evidence.data.provenance.source:"sources" in evidence.data.provenance?evidence.data.provenance.sources.join(" · "):"—"}</p><div tabIndex={0} role="region" aria-label={label?.[en?2:1]??evidence.toolCode} className="max-w-full overflow-auto"><table className="w-full text-left text-xs"><thead><tr><th scope="col">{en?"Metric":"Indicateur"}</th><th scope="col">{en?"Unit":"Unité"}</th><th scope="col">{en?"Value":"Valeur"}</th></tr></thead><tbody>{rows.map((row,i)=><tr key={i} className="border-t border-dtsc-border"><td className="py-2">{row.metric}</td><td>{row.unit}</td><td className="tabular-nums">{row.value??(en?"Unavailable":"Indisponible")}</td></tr>)}</tbody></table></div>{!rows.length?<p className="text-xs text-dtsc-muted">{en?"No reported metric":"Aucun indicateur retourné"}</p>:null}{chart?<div className="mt-3 space-y-2" aria-label={en?"Counts by category":"Effectifs par catégorie"}>{chart.map(item=><div key={item.label}><div className="flex flex-wrap justify-between gap-1 text-xs"><span>{item.label}</span><span className="tabular-nums">{item.count}</span></div><div aria-hidden="true" className="mt-1 h-2 rounded bg-dtsc-soft"><div className="h-full rounded bg-cyan-600 dark:bg-cyan-400" style={{width:(item.count/Math.max(1,...chart.map(c=>c.count))*100)+"%"}}/></div></div>)}</div>:null}<details className="mt-2 text-xs"><summary className="cursor-pointer">{en?"Provenance and audit":"Provenance et audit"}</summary><pre className="whitespace-pre-wrap break-all">{JSON.stringify({auditId,provenance:evidence.data.provenance},null,2)}</pre></details></section>;})}
      <div tabIndex={0} role="region" aria-label={en?"Authorized evidence":"Preuves autorisées"} className="max-h-80 overflow-auto rounded-lg bg-dtsc-soft p-2"><pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify({steps:report.steps,limitations:report.limitations},null,2)}</pre></div>
      <Button type="button" variant="outline" disabled={disabled||busy} onClick={download}>{en?"Export private JSON":"Exporter le JSON privé"}</Button>
      <Button type="button" variant="outline" disabled={disabled||busy} onClick={downloadCsv}>{en?"Export aggregate CSV":"Exporter les agrégats CSV"}</Button><p className="text-xs text-dtsc-muted">{en?"For exact long decimals, import the decimal_value column as text. JSON retains the complete validated evidence.":"Pour les décimales longues exactes, importez la colonne decimal_value comme texte. Le JSON conserve les preuves validées complètes."}</p>
      <Button type="button" variant="ghost" onClick={()=>setReport(null)}>{en?"Clear report":"Effacer le résultat"}</Button>
    </section>:null}
  </details>;
}
