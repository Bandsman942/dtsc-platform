"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Row={id:string;reference:string;version:number;periodStart:string;periodEnd:string;scopeReference:string;scopeName:string;reason:string;fingerprint:string;createdAt:string};
type Props={endpoint:string;scopeKind:"PROJECT"|"PROGRAM";scopeId:string;locale:"fr"|"en"};
export function NgoReportSnapshotsPanel(props:Props){
 const [open,setOpen]=useState(false),tr=(fr:string,en:string)=>props.locale==="fr"?fr:en;
 return <section className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3"><h4 className="font-semibold">{tr("Rapports internes figés de redevabilité","Frozen internal accountability reports")}</h4><p className="text-xs text-dtsc-muted">{tr("Conservez les chiffres et leur contexte à une date de capture. Les corrections créent une nouvelle version. Aucun envoi externe automatique, aucune certification ni mesure causale. Un dossier peut contenir plusieurs bailleurs : vérifiez la confidentialité avant transmission.","Retain figures and context at capture time. Corrections create a new version. No external automatic delivery, certification or causal measurement. A file may include multiple donors: review confidentiality before sharing.")}</p><Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Ouvrir les rapports figés","Open frozen reports")}</Button>{open?<Register key={props.scopeId} {...props}/>:null}</section>;
}
function Register({endpoint,scopeKind,scopeId,locale}:Props){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [page,setPage]=useState(1),[refresh,setRefresh]=useState(0),[creating,setCreating]=useState(false),[busy,setBusy]=useState(false);
 const guard=useRef(false),requestKey=useRef("");
 const params=useMemo(()=>new URLSearchParams(scopeKind==="PROJECT"?{ngoOperation:"report-snapshots",page:String(page)}:{ngoOperation:"programs",view:"report-snapshots",programId:scopeId,page:String(page)}),[scopeKind,scopeId,page]);
 const result=useProfessionalCollection<Row>({endpoint,params,refreshKey:refresh});
 async function capture(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(guard.current||!result.canWrite)return;
  const data=new FormData(e.currentTarget),start=String(data.get("start")??""),end=String(data.get("end")??"");
  if(!start||!end||start>end){toastError(tr("Période invalide.","Invalid period."));return;}
  guard.current=true;setBusy(true);
  try{
   await professionalMutation(endpoint+"?"+params,{action:"CAPTURE_NGO_REPORT",periodStart:start,periodEnd:end,reason:String(data.get("reason")??""),idempotencyKey:requestKey.current},scopeKind==="PROJECT"?"PATCH":"POST");
   setCreating(false);setPage(1);toastSuccess(tr("Version figée enregistrée.","Frozen version saved."));
  }catch(error){toastError(error instanceof Error?error.message:tr("Capture impossible.","Capture failed."));}
  finally{guard.current=false;setBusy(false);setRefresh(v=>v+1);}
 }
 async function download(row:Row){
  if(guard.current)return;guard.current=true;setBusy(true);
  try{
   const query=new URLSearchParams(params);query.set("reportId",row.id);query.set("locale",locale);
   const response=await fetch(endpoint+"?"+query,{cache:"no-store"});if(!response.ok||!response.headers.get("content-type")?.includes("text/csv"))throw Error(tr("Téléchargement indisponible.","Download unavailable."));
   const url=URL.createObjectURL(await response.blob());try{const a=document.createElement("a");a.href=url;a.download="dtsc-meal-v"+row.version+".csv";document.body.appendChild(a);a.click();a.remove();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
  }catch(error){toastError(error instanceof Error?error.message:tr("Téléchargement impossible.","Download failed."));}
  finally{guard.current=false;setBusy(false);}
 }
 return <div className="grid min-w-0 gap-2">{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
 {result.canWrite&&!creating?<Button type="button" disabled={busy} onClick={()=>{requestKey.current=crypto.randomUUID();setCreating(true);}}>{tr("Figer un bilan","Freeze summary")}</Button>:null}
 {creating&&result.canWrite?<form onSubmit={capture} className="grid gap-2 rounded-lg border border-dtsc-border p-2"><div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm">{tr("Début (obligatoire)","Start (required)")}<Input name="start" type="date" required/></label><label className="grid gap-1 text-sm">{tr("Fin (obligatoire)","End (required)")}<Input name="end" type="date" required/></label></div><label className="grid gap-1 text-sm">{tr("Motif (obligatoire; sans identité de bénéficiaire)","Reason (required; no beneficiary identity)")}<Input name="reason" minLength={5} maxLength={500} required/></label><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Capturer","Capture")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setCreating(false)}>{tr("Retour","Back")}</Button></div></form>:null}
 {result.items.map(row=><article key={row.id} className="grid min-w-0 gap-1 rounded-lg border border-dtsc-border p-2"><p className="break-words text-sm font-semibold">{row.scopeReference} · {row.scopeName} · v{row.version}</p><p className="text-xs">{row.periodStart.slice(0,10)} — {row.periodEnd.slice(0,10)} · {tr("Capture UTC","Captured UTC")} {row.createdAt}</p><p className="text-xs break-words">{row.reason}</p><details><summary className="text-xs">{tr("Référence et empreinte","Reference and fingerprint")}</summary><p className="text-xs break-all">{row.reference}<br/>{row.fingerprint}</p></details><Button type="button" variant="outline" disabled={busy} onClick={()=>void download(row)}>{tr("Télécharger la version CSV","Download CSV version")}</Button></article>)}
 {!result.items.length?<p className="text-xs text-dtsc-muted">{tr("Aucune version figée.","No frozen versions.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
 </>}</div>;
}
