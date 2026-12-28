"use client";
import {useId,useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {ModuleSection} from "@/components/workspace/module-workspace";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {ProfessionalError,ProfessionalLoading,ProfessionalTabs,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
type RecordRow={id:string;revision:number;revokedAt:string|null;organizationName:string;partyName:string|null;partyEmail:string|null;partyPhone:string|null;partyStatus:string|null;affiliations:{kind:string;reference:string;status:string}[]};
export function NgoAssociationSelfPanel({locale}:{locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const contentId=useId();
 const [open,setOpen]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState(""),[rows,setRows]=useState<RecordRow[]>([]);
 async function load(){
  setLoading(true);setError("");setRows([]);
  try{const response=await fetch("/api/account/identity-links",{cache:"no-store"});if(!response.ok)throw new Error(tr("Lecture impossible.","Unable to load."));
    const data=await response.json();setRows(Array.isArray(data.associationAccounts)?data.associationAccounts:[]);
  }catch(e){setError(e instanceof Error?e.message:tr("Lecture impossible.","Unable to load."));}finally{setLoading(false);}
 }
 return <ModuleSection presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0 [&>[data-workspace-section-header]]:border-l-0 [&>[data-workspace-section-header]]:pl-0 [&>[data-workspace-section-header]_h2]:text-base" title={tr("Mes affiliations ONG / ASBL","My NGO / association affiliations")} description={tr("Consultez vos fiches associatives liées après consentement. Vos données personnelles ne sont pas modifiées.","Review your linked association records after consent. Personal account data is not changed.")}><div className="grid gap-2"><Button data-ngo-affiliation-toggle type="button" variant="outline" aria-expanded={open} aria-controls={contentId} disabled={loading} onClick={()=>{if(open){setOpen(false);setRows([]);}else{setOpen(true);void load();}}}>{open?tr("Fermer","Close"):tr("Mes fiches associatives","My association records")}</Button><div id={contentId} hidden={!open} className={open?"grid min-w-0 gap-2":"hidden"}>{open?<><Button type="button" variant="outline" disabled={loading} onClick={()=>void load()}>{tr("Actualiser","Refresh")}</Button>{error?<ProfessionalError message={error}/>:loading?<ProfessionalLoading/>:rows.length?rows.map(row=><div key={row.id} className="grid min-w-0 gap-1 border-b border-dtsc-border py-3"><p className="font-semibold break-words">{row.organizationName}</p>{row.revokedAt?<p className="text-sm font-medium">{tr("Synchronisation révoquée","Synchronization withdrawn")}</p>:<><p className="break-words text-sm">{row.partyName}</p><p className="break-all text-xs text-dtsc-muted">{row.partyEmail??"—"}</p><p className="break-words text-xs text-dtsc-muted">{row.partyPhone??"—"}</p>{row.affiliations.map(a=><p key={a.reference} className="break-words text-sm">{a.kind==="MEMBER"?tr("Membre","Member"):tr("Bénévole","Volunteer")} · {a.status==="ACTIVE"?tr("Actif","Active"):tr("Inactif","Inactive")} · {a.reference}</p>)}<AssociationDetails key={row.id} row={row} locale={locale}/></>}<AssociationDecision row={row} locale={locale} onChanged={load}/></div>):<p className="text-sm text-dtsc-muted">{tr("Aucune fiche associative liée à une invitation acceptée.","No association record linked to an accepted invitation.")}</p>}<p className="text-xs text-dtsc-muted">{tr("Demandez à l’administrateur de corriger la fiche. Vous pouvez retirer ou rétablir vous-même la synchronisation. Les informations affichées proviennent du registre ERP.","Ask the administrator to correct the record. You may withdraw or restore synchronization yourself. Displayed information comes from the ERP registry.")}</p></>:null}</div></div></ModuleSection>;
}

type Section="dues"|"mandates"|"assignments";
type Detail={qualifiedAmount?:string|null;remainingToVerify?:string|null;reconciliationReviewRequired?:boolean;reference:string;status:string;role?:string;periodStart?:string;periodEnd?:string;dueDate?:string;amount?:string;currencyCode?:string;attributedAmount?:string|null;matchedAmount?:string|null;creditReviewRequired?:boolean;unattributedAmount?:string|null;validFrom?:string;validUntil?:string;effectiveStatus?:string;assignedAt?:string;endedAt?:string|null;project?:{name:string;reference:string;archived:boolean}};
function AssociationDetails({row,locale}:{row:RecordRow;locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const detailId=useId();
 const [open,setOpen]=useState(false);
 const member=row.affiliations.some(a=>a.kind==="MEMBER"),volunteer=row.affiliations.some(a=>a.kind==="VOLUNTEER");
 const tabs:{id:Section;label:string}[]=[...(member?[{id:"dues" as const,label:tr("Cotisations","Dues")},{id:"mandates" as const,label:tr("Mandats","Mandates")}]:[]),...(volunteer?[{id:"assignments" as const,label:tr("Affectations","Assignments")}]:[])];
 const [section,setSection]=useState<Section>(member?"dues":"assignments");
 return <div className="grid min-w-0 gap-2"><Button type="button" variant="outline" aria-expanded={open} aria-controls={detailId} onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer le détail","Close details"):tr("Consulter mon dossier","View my record")}</Button><div id={detailId} hidden={!open} className={open?"grid min-w-0 gap-2":"hidden"}>{open&&tabs.length?<><ProfessionalTabs<Section> value={section} onChange={setSection} items={tabs} label={tr("Dossier associatif personnel","Personal association record")}/><DetailList key={row.id+":"+section} linkId={row.id} section={section} locale={locale}/></>:null}</div></div>;
}
function DetailList({linkId,section,locale}:{linkId:string;section:Section;locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const [page,setPage]=useState(1),[refresh,setRefresh]=useState(0);
 const params=useMemo(()=>new URLSearchParams({view:"association-detail",linkId,section,page:String(page)}),[linkId,section,page]);
 const result=useProfessionalCollection<Detail,{businessDate?:string}>({endpoint:"/api/account/identity-links",params,refreshKey:refresh});
 const roles:Record<string,string>={PRESIDENT:tr("Président","President"),VICE_PRESIDENT:tr("Vice-président","Vice president"),SECRETARY:tr("Secrétaire","Secretary"),TREASURER:tr("Trésorier","Treasurer"),BOARD_MEMBER:tr("Administrateur statutaire","Board member"),FIELD_SUPPORT:tr("Appui terrain","Field support"),TRAINING:tr("Formation","Training"),LOGISTICS:tr("Logistique","Logistics"),ADMIN_SUPPORT:tr("Appui administratif","Administrative support"),OTHER:tr("Autre","Other")};
 const states:Record<string,string>={PLANNED:tr("Planifiée","Planned"),CANCELLED:tr("Annulée","Cancelled"),CURRENT:tr("En cours","Current"),UPCOMING:tr("À venir","Upcoming"),EXPIRED:tr("Expiré","Expired"),REVOKED:tr("Révoqué","Revoked"),ACTIVE:tr("Active","Active"),CLOSED:tr("Clôturée","Closed")};
 const date=(value:string|undefined|null)=>value?.slice(0,10)??"—";
 return <section className="grid min-w-0 gap-2 border-t border-dtsc-border py-2">
 <p className="text-xs text-dtsc-muted">{section==="dues"?tr("Cotisations planifiées et montants bancaires attribués. Ce suivi ne constitue ni un reçu ni une preuve d’impayé.","Planned dues and attributed bank amounts. This is neither a receipt nor evidence of arrears."):section==="mandates"?tr("Mandats enregistrés selon la date métier; ils ne confèrent aucun droit DTSC.","Recorded mandates as of the business date; they confer no DTSC permission."):tr("Vos seules affectations bénévoles; aucun accès supplémentaire au projet n’est accordé.","Your own volunteer assignments; no extra project access is granted.")}</p>
 <Button type="button" variant="outline" disabled={result.loading} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser","Refresh")}</Button>
 {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
 {result.extra.businessDate?<p className="text-xs text-dtsc-muted">{tr("Date métier","Business date")} : {result.extra.businessDate}</p>:null}
 {result.items.map(item=><div key={item.reference} className="grid min-w-0 gap-1 border-b border-dtsc-border py-2"><p className="break-words font-medium">{section==="dues"?item.amount+" "+item.currencyCode:roles[item.role??""]??"—"} · {states[item.effectiveStatus??item.status]??"—"}</p><p className="break-all text-xs text-dtsc-muted">{item.reference}</p>{section==="dues"?<><p className="text-xs">{item.periodStart} — {item.periodEnd} · {tr("Échéance","Due")} {item.dueDate}</p>{item.reconciliationReviewRequired?<p role="status" className="text-caption text-dtsc-warning">{tr("Rapprochement complet à vérifier ; aucun reçu automatique.","Completed reconciliation to verify; no automatic receipt.")}</p>:null}{item.creditReviewRequired?<p role="status" className="text-xs text-amber-800 dark:text-amber-300">{tr("Attributions en cours de vérification. Contactez votre association.","Attributions under review. Contact your association.")}</p>:null}<div className="grid min-w-0 gap-1 sm:grid-cols-3">{[[tr("Attribué","Attributed"),item.attributedAmount],[tr("Signalé rapproché","Marked reconciled"),item.matchedAmount],[tr("Non attribué","Not attributed"),item.unattributedAmount],[tr("Crédits vérifiés","Verified credits"),item.qualifiedAmount],[tr("Reste à vérifier","Remaining to verify"),item.remainingToVerify]].map(([label,value])=><div key={label} className="min-w-0 border-l border-dtsc-border pl-2"><p className="break-words text-xs text-dtsc-muted">{label}</p><p className="break-words text-sm font-medium">{value==null?"—":value+" "+item.currencyCode}</p></div>)}</div></>:section==="mandates"?<p className="text-xs">{item.validFrom} — {item.validUntil}</p>:<><p className="break-words text-sm">{item.project?.name} · {item.project?.reference}{item.project?.archived?" · "+tr("Archivé","Archived"):""}</p><p className="text-xs">{date(item.assignedAt)} — {date(item.endedAt)}</p></>}</div>)}
 {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucun enregistrement dans cette section.","No records in this section.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
 </>}
 </section>;
}

function AssociationDecision({row,locale,onChanged}:{row:RecordRow;locale:"fr"|"en";onChanged:()=>Promise<void>}){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const guard=useRef(false);
 const withdrawn=!!row.revokedAt;
 async function decide(){
  if(!confirm||guard.current)return;guard.current=true;setBusy(true);setError("");
  try{
   await professionalMutation("/api/account/identity-links",{action:withdrawn?"RESTORE_ASSOCIATION_ACCOUNT":"REVOKE_ASSOCIATION_ACCOUNT",linkId:row.id,revision:row.revision,confirmed:true},"PATCH");
   await onChanged();
  }catch(e){setError(e instanceof Error?e.message:tr("Action impossible.","Unable to complete action."));}
  finally{guard.current=false;setBusy(false);setConfirm(false);}
 }
 return <div className="grid gap-2"><Button type="button" variant="outline" disabled={busy} aria-expanded={confirm} onClick={()=>setConfirm(v=>!v)}>{withdrawn?tr("Rétablir la synchronisation","Restore synchronization"):tr("Retirer la synchronisation","Withdraw synchronization")}</Button>{error?<ProfessionalError message={error}/>:null}{confirm?<div className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="text-sm">{withdrawn?tr("Je confirme que mon compte peut à nouveau être lié à ma fiche associative. La concordance des courriels sera vérifiée.","I confirm that my account may be linked to my association record again. Email matching will be checked."):tr("Je confirme le retrait de la synchronisation. Mon dossier ERP et mon accès à l’organisation ne seront pas supprimés. Seul mon compte pourra rétablir cette liaison.","I confirm withdrawal of synchronization. My ERP record and organization access will not be deleted. Only my account can restore this link.")}</p><div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void decide()}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setConfirm(false)}>{tr("Annuler","Cancel")}</Button></div></div>:null}</div>;
}
