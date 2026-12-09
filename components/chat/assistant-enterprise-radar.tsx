"use client";
import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {confirmSensitiveAction} from "@/lib/client-confirmation";
import {radarRules,radarSettingsView,radarView,type RadarRule} from "@/lib/ai/assistant-radar-view";
const endpoint="/api/enterprise/ai/settings?feature=radar";
const labels:Record<string,[string,string]>={reference:["Référence","Reference"],amount:["Montant","Amount"],currencyCode:["Devise","Currency"],status:["Statut","Status"],direction:["Sens de l’écart","Discrepancy direction"],createdAt:["Création","Created"],dueDate:["Échéance","Due date"],dueAt:["Échéance","Due date"],title:["Titre","Title"],priority:["Priorité","Priority"],scenarioCode:["Scénario","Scenario"],versionNumber:["Version","Version"],planned:["Prévu","Planned"],committedRemaining:["Engagé restant","Remaining committed"],actual:["Réalisé","Actual"],available:["Disponible","Available"],catalogCode:["Code article","Item code"],unitCode:["Unité","Unit"],quantityOnHand:["Stock physique","Physical stock"],minimumQuantity:["Seuil minimum","Minimum threshold"]};
export function AssistantEnterpriseRadar({locale,disabled}:{locale:string;disabled:boolean}){
 const en=locale==="en";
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
       const decision=await confirmSensitiveAction({title:command==="enable"?(en?"Enable on-demand radar?":"Activer le Radar à la demande ?"):(en?"Disable radar?":"Désactiver le Radar ?"),description:en?"This changes the organization setting. No alerts are scheduled and no business records are changed.":"Ce réglage concerne l’entreprise. Aucune alerte n’est programmée et aucun enregistrement métier n’est modifié.",confirmLabel:en?"Confirm":"Confirmer",tone:"warning"});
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
       }
       const response=await fetch(url,{cache:"no-store",signal:controller.signal});
       const parsed=radarSettingsView.safeParse(await response.json());
       if(!response.ok||!parsed.success)throw Error("SETTING");
       if(!controller.signal.aborted)setSettings(parsed.data);
     }
   }catch{if(!controller.signal.aborted){setSettings(null);setReport(null);setError(en?"Radar unavailable or authorization changed. Refresh the settings.":"Radar indisponible ou autorisation modifiée. Actualisez les paramètres.");}}
   finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
 }
 return <details className="min-w-0 rounded-xl border border-dtsc-border p-3" data-enterprise-radar>
  <summary className="min-h-10 cursor-pointer font-semibold">{en?"Enterprise Radar":"Radar entreprise"}</summary>
  <p className="my-2 text-xs text-dtsc-muted">{en?"Five on-demand checks for the active organization. No automatic monitoring, no notification or accounting entry. Results depend on your current permissions.":"Cinq contrôles à la demande pour l’entreprise active. Aucun suivi automatique, notification ou écriture comptable. Résultats selon vos droits actuels."}</p>
  <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={disabled||busy} onClick={()=>void request("refresh")}>{en?"Refresh status":"Actualiser le statut"}</Button>{settings?.canManageSettings?<Button type="button" size="sm" variant="outline" disabled={disabled||busy} onClick={()=>void request(settings.enabled?"disable":"enable")}>{settings.enabled?(en?"Disable":"Désactiver"):(en?"Enable":"Activer")}</Button>:null}</div>
  <p role="status" className="mt-2 text-xs text-dtsc-muted">{busy?(en?"Checking…":"Vérification…"):settings?(settings.available?(en?"Available":"Disponible"):settings.enabled?(en?"Enabled but unavailable":"Activé mais indisponible"):(en?"Disabled":"Désactivé")):(en?"Status not checked":"Statut non vérifié")}</p>
  {settings?.available?<fieldset disabled={disabled||busy} className="mt-2 grid gap-2 text-sm"><label className="grid gap-1">{en?"Rule":"Règle"}<select className="min-h-11 min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2" value={rule} onChange={e=>{setRule(e.target.value as RadarRule);setReport(null);}}>{radarRules.map(([id,fr,label])=><option key={id} value={id}>{en?label:fr}</option>)}</select></label><Button type="button" onClick={()=>void request("run")}>{en?"Run check":"Lancer le contrôle"}</Button></fieldset>:null}
  {error?<p role="alert" className="mt-2 text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
  {report?<section className="mt-3 space-y-2 rounded-lg border border-dtsc-border p-2"><p className="text-sm font-semibold">{report.total} · {en?"matching records":"enregistrements concernés"}</p><p className="text-xs text-dtsc-muted">{report.asOf} · {report.scope} · {report.source} · {report.timeBasis}</p>{report.truncated?<p className="text-xs text-dtsc-muted">{en?"Showing a limited sample. Total covers the full authorized scope.":"Échantillon limité. Le total couvre tout le périmètre autorisé."}</p>:null}{report.totalsByCurrency?.map(row=><p key={row.currencyCode} className="text-sm tabular-nums">{row.currencyCode} · {row.amount??"—"} · {row.count}</p>)}{report.items.map((item,index)=><dl key={index} className="grid grid-cols-2 gap-2 rounded border border-dtsc-border p-2 text-xs">{Object.entries(item).map(([key,value])=><div key={key} className="min-w-0"><dt className="text-dtsc-muted">{labels[key]?.[en?1:0]??key}</dt><dd className="break-words">{value??"—"}</dd></div>)}</dl>)}<p className="text-xs text-dtsc-muted">{en?"Read only; no business record changed.":"Lecture seule ; aucune donnée métier modifiée."}</p></section>:null}
 </details>;
}
