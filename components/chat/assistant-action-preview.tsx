"use client";
import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {confirmSensitiveAction} from "@/lib/client-confirmation";
import {ACTION_PREVIEW_ENDPOINT,ACTION_APPROVAL_ENDPOINT} from "@/lib/ai/assistant-action-preview-contract";
import {enterpriseActionOutput,enterpriseActionInputs,type EnterpriseActionCode, type enterpriseActionPreview} from "@/lib/ai/tools/enterprise-action-contract";
import {TASK_PRIORITIES} from "@/lib/enterprise/core-v2/constants";
type Preview=ReturnType<typeof enterpriseActionPreview>;
export function AssistantActionPreview({messageId,locale,disabled}:{messageId:string;locale:string;disabled:boolean}){
 const en=locale==="en";
 const [code,setCode]=useState<EnterpriseActionCode>("ERP_TASK_CREATE");
 const [title,setTitle]=useState("");
 const [description,setDescription]=useState("");
 const [priority,setPriority]=useState("NORMAL");
 const [requestType,setRequestType]=useState("GENERAL");
 const [due,setDue]=useState("");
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
   if(due){const date=new Date(due);if(!Number.isFinite(date.getTime())){setStatus(en?"Invalid due date.":"Échéance invalide.");return;}dueAt=date.toISOString();}
   const args=enterpriseActionInputs[code].safeParse({title,description,priority,...(dueAt?{dueAt}:{}),...(code==="ERP_INTERNAL_REQUEST_DRAFT_CREATE"?{requestType}:{})});
   if(!args.success){setStatus(en?"Check required fields and limits.":"Vérifiez les champs obligatoires et les limites.");return;}
   const controller=new AbortController();active.current=controller;setBusy(true);
   try{
     const response=await fetch(ACTION_PREVIEW_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",signal:controller.signal,body:JSON.stringify({messageId,toolCode:code,arguments:args.data})});
     if(controller.signal.aborted)return;
     const data=await response.json();
     if(!response.ok||data.executionAvailable!==false||data.preview?.businessRecordsChanged!==false){setStatus(en?"Preview denied or unavailable.":"Aperçu refusé ou indisponible.");return;}
     setPreview(data.preview);
   }catch{if(!controller.signal.aborted)setStatus(en?"Preview unavailable.":"Aperçu indisponible.");}
   finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
 }
 async function approval(command:"prepare"|"execute"|"cancel"){
   if(disabled||busy||active.current||!preview||(command!=="prepare"&&!pending))return;
   const controller=new AbortController();active.current=controller;setBusy(true);setStatus("");
   try{
     if(command==="execute"){
       const decision=await confirmSensitiveAction({title:en?"Create this ERP record?":"Créer cet enregistrement ERP ?",description:en?"Create exactly the record shown above. No payment, notification or submission is authorized.":"Créer exactement l’enregistrement affiché. Aucun paiement, notification ni soumission n’est autorisé.",confirmLabel:en?"Confirm creation":"Confirmer la création",tone:"warning"});
       if(!decision.confirmed||controller.signal.aborted)return;
     }
     const response=await fetch(ACTION_APPROVAL_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,cache:"no-store",body:JSON.stringify({messageId,toolCode:preview.toolCode,arguments:preview.arguments,command,...(command!=="prepare"?{confirmationId:pending!.confirmationId}:{})})});
     const data=await response.json();if(controller.signal.aborted)return;
     if(!response.ok){setStatus(en?"Action not confirmed. Check status with the same approval.":"Action non confirmée. Vérifiez son état avec la même validation.");return;}
     const result=enterpriseActionOutput.safeParse(data.result);
     if(data.ok===true&&typeof data.auditId==="string"&&result.success){setReceipt({auditId:data.auditId,result:result.data,replayed:data.replayed===true});setPending(null);setStatus(en?"ERP receipt verified.":"Reçu ERP vérifié.");}
     else if(command==="prepare"&&typeof data.confirmationId==="string"&&typeof data.expiresAt==="string"&&data.preview?.businessRecordsChanged===false){setPending({confirmationId:data.confirmationId,expiresAt:data.expiresAt});}
     else if(command==="cancel"&&data.cancelled===true){setPending(null);setStatus(en?"Approval cancelled.":"Validation annulée.");}
     else setStatus(en?"Unverified response.":"Réponse non vérifiée.");
   }catch{if(!controller.signal.aborted)setStatus(en?"Outcome not verified. Retry only with the same approval.":"Résultat non vérifié. Réessayez uniquement avec la même validation.");}
   finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
 }
 const field="min-h-11 min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2 py-1";
 return <details data-enterprise-action-preview className="min-w-0 rounded-xl border border-dtsc-border p-3">
  <summary className="cursor-pointer font-semibold">{en?"Action preparation":"Préparation d’action ERP"}</summary>
  <p className="my-2 text-xs text-dtsc-muted">{en?"Review first. Only explicit approval creates a personal task or internal request draft.":"Vérifiez d’abord. Seule une validation explicite crée une tâche personnelle ou un brouillon de demande interne."}</p>
  <fieldset disabled={disabled||busy||Boolean(pending)} className="grid gap-2 text-sm">
    <label className="grid gap-1">{en?"Action type":"Type d’action"}<select value={code} className={field} onChange={e=>change(setCode,e.target.value as EnterpriseActionCode)}><option value="ERP_TASK_CREATE">{en?"Task for myself":"Tâche pour moi-même"}</option><option value="ERP_INTERNAL_REQUEST_DRAFT_CREATE">{en?"Internal request draft":"Brouillon de demande interne"}</option></select></label>
    <label className="grid gap-1">{en?"Title (required)":"Titre (obligatoire)"}<input value={title} maxLength={180} className={field} onChange={e=>change(setTitle,e.target.value)}/></label>
    <label className="grid gap-1">{en?"Description (required)":"Description (obligatoire)"}<textarea value={description} maxLength={5000} rows={4} className={field} onChange={e=>change(setDescription,e.target.value)}/></label>
    <label className="grid gap-1">{en?"Priority":"Priorité"}<select value={priority} className={field} onChange={e=>change(setPriority,e.target.value)}>{TASK_PRIORITIES.map(value=><option key={value}>{value}</option>)}</select></label>
    {code==="ERP_INTERNAL_REQUEST_DRAFT_CREATE"?<label className="grid gap-1">{en?"Request type":"Type de demande"}<select value={requestType} className={field} onChange={e=>change(setRequestType,e.target.value)}>{["GENERAL","INFORMATION","ACTION","FOLLOW_UP"].map(value=><option key={value}>{value}</option>)}</select></label>:null}
    <label className="grid gap-1">{en?"Due date (optional, local time)":"Échéance (facultative, heure locale)"}<input type="datetime-local" value={due} className={field} onChange={e=>change(setDue,e.target.value)}/></label>
    <Button type="button" disabled={disabled||busy} onClick={()=>void prepare()}>{busy?(en?"Checking…":"Vérification…"):(en?"Check and preview":"Vérifier et prévisualiser")}</Button>
  </fieldset>
  <p role="status" className="mt-2 text-xs">{status}</p>
  {preview?<section className="mt-2 space-y-2 rounded-lg border border-dtsc-border p-3 text-sm"><h4 className="font-semibold">{en?"Exact action preview":"Aperçu exact de l’action"}</h4>
   <dl className="space-y-2"><div><dt className="text-xs text-dtsc-muted">{en?"Module":"Module"}</dt><dd>{preview.moduleCode}</dd></div><div><dt className="text-xs text-dtsc-muted">{en?"Intended status / assignment":"Statut prévu / affectation"}</dt><dd>{preview.intendedStatus} · {preview.assignment}</dd></div>{Object.entries(preview.arguments).map(([key,value])=><div key={key}><dt className="text-xs text-dtsc-muted">{key}</dt><dd className="whitespace-pre-wrap break-words">{String(value)}</dd></div>)}</dl>
   {receipt?<div role="status" data-action-receipt className="rounded border border-dtsc-border p-2"><p className="font-semibold">{receipt.result.entityType} · {receipt.result.status}</p><p className="break-all text-xs">ID : {receipt.result.entityId}</p><p className="break-all text-xs">Audit : {receipt.auditId}</p>{receipt.replayed?<p className="text-xs">{en?"Existing receipt, no duplicate created.":"Reçu existant, aucun doublon créé."}</p>:null}</div>:pending?<div className="space-y-2"><p className="text-xs text-dtsc-muted">{en?"Approval expires at":"Validation valable jusqu’au"} {pending.expiresAt}</p><div className="flex flex-wrap gap-2"><Button type="button" disabled={disabled||busy} onClick={()=>void approval("execute")}>{en?"Confirm creation":"Confirmer la création"}</Button><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void approval("cancel")}>{en?"Cancel approval":"Annuler la validation"}</Button><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void approval("prepare")}>{en?"Check receipt / renew approval":"Vérifier le reçu / renouveler la validation"}</Button></div></div>:<><p className="text-xs text-dtsc-muted">{en?"No creation verified yet. Identical actions from this message reuse the existing receipt.":"Aucune création encore vérifiée. Les actions identiques depuis ce message réutilisent le reçu existant."}</p><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void approval("prepare")}>{en?"Prepare approval":"Préparer la validation"}</Button></>}
  </section>:null}
 </details>;
}
