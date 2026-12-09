"use client";
import {StudioSectionLabel} from "@/components/chat/assistant-studio-section-label";
import {useEffect,useRef,useState,useCallback} from "react";
import {Button} from "@/components/ui/button";
import {confirmSensitiveAction} from "@/lib/client-confirmation";
import {ARTIFACT_DRAFT_ENDPOINT,type RecoverableDraft} from "@/lib/ai/assistant-artifact-draft-contract";
import type {ArtifactScope} from "@/lib/ai/assistant-artifact-contract";

export function AssistantArtifactRecovery({scope,messageId,baseRevision,baseFingerprint,title,content,dirty,disabled,locale,onRestore}:{scope:ArtifactScope;messageId:string;baseRevision:number;baseFingerprint:string;title:string;content:string;dirty:boolean;disabled:boolean;locale:string;onRestore:(draft:RecoverableDraft)=>void}){
 const en=locale==="en";
 const [automatic,setAutomatic]=useState(false);
 const [loaded,setLoaded]=useState<RecoverableDraft|null>(null);
 const [revision,setRevision]=useState(0);
 const [status,setStatus]=useState("");
 const [busy,setBusy]=useState(false);
 const active=useRef<AbortController|null>(null);
 const last=useRef<{title:string;content:string}|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 const request=useCallback(async(method:"GET"|"POST"|"DELETE")=>{
   if(disabled||active.current)return;
   const controller=new AbortController();active.current=controller;setBusy(true);setStatus("");
   const query=new URLSearchParams({scope,messageId});
   try{
     const payload=method==="POST"?{scope,messageId,baseRevision,baseFingerprint,expectedDraftRevision:revision,title,content}:{scope,messageId,expectedDraftRevision:revision};
     const response=await fetch(ARTIFACT_DRAFT_ENDPOINT+"&"+query,{method,cache:"no-store",signal:controller.signal,...(method==="GET"?{}:{headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)})});
     if(controller.signal.aborted)return;
     if(!response.ok){setAutomatic(false);setStatus(response.status===409?(en?"Draft conflict. Check the saved draft before continuing.":"Conflit de brouillon. Consultez le brouillon enregistré avant de continuer."):(en?"Recovery unavailable. Your current edits are preserved.":"Récupération indisponible. Vos modifications actuelles sont conservées."));return;}
     const result=await response.json();
     if(controller.signal.aborted)return;
     if(method==="GET"){setAutomatic(false);setLoaded(result.draft??null);setRevision(result.draft?.revision??0);last.current=null;setStatus(result.draft?(en?"Saved draft found.":"Brouillon enregistré trouvé."):(en?"No saved draft.":"Aucun brouillon enregistré."));}
     else if(method==="POST"){setRevision(result.revision);last.current={title,content};setLoaded(null);setStatus(en?"Recovery copy saved, not published.":"Copie de récupération enregistrée, non publiée.");}
     else{setAutomatic(false);setRevision(0);setLoaded(null);last.current=null;setStatus(en?"Recovery copy deleted.":"Copie de récupération supprimée.");}
   }catch{if(!controller.signal.aborted){setAutomatic(false);setStatus(en?"Network error. Current edits preserved.":"Erreur réseau. Modifications actuelles conservées.");}}
   finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
 },[scope,messageId,baseRevision,baseFingerprint,title,content,revision,disabled,en]);
 useEffect(()=>{
   if(!automatic||!dirty||disabled||busy||loaded|| (last.current?.title===title&&last.current?.content===content))return;
   const timer=window.setTimeout(()=>void request("POST"),15000);
   return ()=>window.clearTimeout(timer);
 },[automatic,dirty,disabled,busy,loaded,title,content,request]);
 async function restore(){
   if(!loaded||busy||disabled)return;
   if(dirty&&!(await confirmSensitiveAction({title:en?"Replace current edits?":"Remplacer les modifications actuelles ?",description:en?"The saved draft replaces the current editor content, not the official version.":"Le brouillon enregistré remplace le contenu courant de l’éditeur, pas la version officielle.",confirmLabel:en?"Restore":"Restaurer",tone:"warning"})).confirmed)return;
   onRestore(loaded);last.current={title:loaded.title,content:loaded.content};setLoaded(null);setStatus(loaded.stale?(en?"Stale draft restored for review. Delete its recovery copy before enabling autosave.":"Ancien brouillon restauré pour révision. Supprimez sa copie avant la sauvegarde automatique."):(en?"Draft restored for review.":"Brouillon restauré pour révision."));
 }
 async function remove(){
   if(!revision||busy||disabled)return;
   if((await confirmSensitiveAction({title:en?"Delete recovery copy?":"Supprimer la copie de récupération ?",description:en?"This does not delete published versions or current edits.":"Les versions officielles et modifications courantes sont conservées.",confirmLabel:en?"Delete":"Supprimer",tone:"warning"})).confirmed)void request("DELETE");
 }
 return <details className="min-w-0 rounded-lg border border-dtsc-border p-2" data-artifact-recovery>
   <summary className="min-h-11 cursor-pointer py-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2"><StudioSectionLabel kind="versions">{en?"Draft recovery":"Récupération du brouillon"}</StudioSectionLabel></summary>
   <p className="text-xs text-dtsc-muted">{en?"Optional private server copy. Official versions are created only when you save them.":"Copie privée facultative sur le serveur. Les versions officielles sont créées uniquement à votre demande."}</p>
   <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={automatic} disabled={disabled||busy||Boolean(loaded)} onChange={e=>setAutomatic(e.target.checked)}/>{en?"Autosave after 15 seconds of inactivity":"Sauvegarde automatique après 15 secondes d’inactivité"}</label>
   <div className="flex flex-wrap gap-1"><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void request("GET")}>{en?"Check saved draft":"Consulter le brouillon"}</Button><Button type="button" variant="outline" disabled={disabled||busy||!dirty||Boolean(loaded)} onClick={()=>void request("POST")}>{en?"Save recovery copy":"Enregistrer le brouillon"}</Button><Button type="button" variant="outline" disabled={disabled||busy||!revision} onClick={()=>void remove()}>{en?"Delete recovery":"Supprimer la copie"}</Button></div>
   {loaded?<div className="mt-2 space-y-2 rounded border border-dtsc-border p-2"><p className="break-words text-sm font-semibold">{loaded.title||"—"} · {loaded.updatedAt}</p>{loaded.stale?<p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{en?"Based on an older version or changed source. Review before publishing.":"Issu d’une version antérieure ou d’une source modifiée. Vérifiez avant publication."}</p>:null}<Button type="button" disabled={disabled||busy} onClick={()=>void restore()}>{en?"Restore for review":"Restaurer pour révision"}</Button></div>:null}
   <p role="status" className="mt-1 text-xs text-dtsc-muted">{busy?(en?"Working…":"Traitement…"):status}</p>
 </details>;
}
