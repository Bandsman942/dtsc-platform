"use client";
import {NgoGovernanceBodiesPanel} from "@/components/enterprise/professional/ngo-governance-bodies-panel";
import {useMemo,useRef,useState} from "react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import {ModuleSection} from "@/components/workspace/module-workspace";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {NgoStatutoryMeetingsPanel} from "@/components/enterprise/professional/ngo-statutory-meetings-panel";
import {NgoAssociationAccountPanel} from "@/components/enterprise/professional/ngo-association-account-panel";
import {NgoMembershipRenewalsPanel} from "@/components/enterprise/professional/ngo-membership-renewals-panel";
import {NgoMembershipDuesPanel} from "@/components/enterprise/professional/ngo-membership-dues-panel";
import {NgoVolunteerAssignmentsPanel} from "@/components/enterprise/professional/ngo-volunteer-assignments-panel";
import {NgoAssociationMandatesPanel,NgoMandateRegisterPanel} from "@/components/enterprise/professional/ngo-association-mandates-panel";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Kind="MEMBER"|"VOLUNTEER";
type Party={id:string;code:string;legalName:string;displayName:string|null;status:string;archivedAt:string|null};
type Affiliation={id:string;businessPartyId:string;kind:Kind;reference:string;status:"ACTIVE"|"INACTIVE";revision:number;endReason:string|null;statutoryCategory:string|null;renewalDueOn:string|null;lastRenewalOn:string|null;party:Party};
type Props={organizationId:string;locale:"fr"|"en"};
const reasons=[{id:"RESIGNED",fr:"Retrait / démission",en:"Withdrawal / resignation"},{id:"TERM_ENDED",fr:"Fin de mandat ou mission",en:"Term or mission ended"},{id:"SUSPENDED",fr:"Suspension",en:"Suspension"},{id:"OTHER",fr:"Autre motif",en:"Other reason"}];
export function NgoAssociationRosterPanel({organizationId,locale}:Props){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const [open,setOpen]=useState(false);
  return <ModuleSection title={tr("Membres et bénévoles","Members and volunteers")} description={tr("Registre associatif à partir des personnes du référentiel des tiers. Une affiliation ne crée ni emploi, ni salaire, ni compte DTSC, ni droit d’administration.","Association roster from existing individual business parties. Affiliation creates no employment, salary, DTSC account or administrative rights.")}><Button type="button" variant="outline" onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Ouvrir le registre associatif","Open association roster")}</Button>{open?<Roster organizationId={organizationId} locale={locale}/>:null}</ModuleSection>;
}
function Roster({organizationId,locale}:Props){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/business-parties`;
  const [kind,setKind]=useState<Kind>("MEMBER"),[page,setPage]=useState(1),[status,setStatus]=useState(""),[search,setSearch]=useState(""),[refreshKey,setRefresh]=useState(0),[choosing,setChoosing]=useState(false),[busy,setBusy]=useState(false),[reason,setReason]=useState("");
  const [target,setTarget]=useState<{party:Party;revision:number;status:"ACTIVE"|"INACTIVE"}|null>(null);
  const guard=useRef(false);
  const [renewalId,setRenewalId]=useState<string|null>(null);
  const [profileId,setProfileId]=useState<string|null>(null);
  const [mandateId,setMandateId]=useState<string|null>(null);
  const [showRegister,setShowRegister]=useState(false);
  const [showStatutory,setShowStatutory]=useState(false);
  const [showBodies,setShowBodies]=useState(false);
  const [showDues,setShowDues]=useState(false),[duesId,setDuesId]=useState<string|null>(null);
  const [accountPartyId,setAccountPartyId]=useState<string|null>(null);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind,page:String(page),search,status}),[kind,page,search,status]);
  const result=useProfessionalCollection<Affiliation,{businessDate:string;statutoryCategories:string[];statutoryCategoriesLimited:boolean}>({endpoint,params,refreshKey});
  async function save(){
    if(!target||guard.current||(target.status==="INACTIVE"&&!reason))return;
    guard.current=true;setBusy(true);
    try{
      await professionalMutation(endpoint+"?ngoOperation=association",{businessPartyId:target.party.id,kind,revision:target.revision,status:target.status,endReason:target.status==="INACTIVE"?reason:null},"PATCH");
      setTarget(null);setChoosing(false);setPage(1);setRefresh(v=>v+1);toastSuccess(tr("Affiliation enregistrée.","Affiliation saved."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to update."));setRefresh(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  function switchKind(value:Kind){setKind(value);setPage(1);setSearch("");setStatus("");setChoosing(false);setTarget(null);setMandateId(null);setDuesId(null);setShowDues(false);setAccountPartyId(null);setProfileId(null);setRenewalId(null);}
  return <div className="grid gap-3 pt-3"><div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} variant={kind==="MEMBER"?"default":"outline"} onClick={()=>switchKind("MEMBER")}>{tr("Membres statutaires","Statutory members")}</Button><Button type="button" disabled={busy} variant={kind==="VOLUNTEER"?"default":"outline"} onClick={()=>switchKind("VOLUNTEER")}>{tr("Bénévoles","Volunteers")}</Button></div>
    {kind==="MEMBER"?<><Button type="button" variant="outline" aria-expanded={showBodies} onClick={()=>setShowBodies(v=>!v)}>{tr("Organes statutaires","Statutory bodies")}</Button>{showBodies?<NgoGovernanceBodiesPanel key={organizationId} organizationId={organizationId} locale={locale}/>:null}<Button type="button" variant="outline" aria-expanded={showStatutory} onClick={()=>setShowStatutory(v=>!v)}>{tr("Assemblées et réunions statutaires","Assemblies and statutory meetings")}</Button>{showStatutory?<NgoStatutoryMeetingsPanel key={organizationId} organizationId={organizationId} locale={locale}/>:null}<Button type="button" variant="outline" aria-expanded={showRegister} onClick={()=>setShowRegister(v=>!v)}>{showRegister?tr("Fermer la vue consolidée","Close consolidated view"):tr("Voir tous les mandats","View all mandates")}</Button>{showRegister?<NgoMandateRegisterPanel key={organizationId} organizationId={organizationId} locale={locale}/>:null}<Button type="button" variant="outline" aria-expanded={showDues} onClick={()=>setShowDues(v=>!v)}>{tr("Synthèse des cotisations planifiées","Planned dues summary")}</Button>{showDues?<NgoMembershipDuesPanel key={organizationId} organizationId={organizationId} locale={locale}/>:null}</>:null}
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <div className="grid grid-cols-2 gap-2"><div className="rounded-xl border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">{tr("Membres actifs","Active members")}</p><p className="font-semibold">{result.metrics.members??0}</p></div><div className="rounded-xl border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">{tr("Bénévoles actifs","Active volunteers")}</p><p className="font-semibold">{result.metrics.volunteers??0}</p></div></div>
      <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher une personne","Search people")}/>
      <div className="flex flex-wrap gap-2"><select aria-label={tr("Statut","Status")} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">{tr("Tous","All")}</option><option value="ACTIVE">{tr("Actifs","Active")}</option><option value="INACTIVE">{tr("Inactifs","Inactive")}</option></select>{result.canManage?<Button type="button" disabled={busy} onClick={()=>{setChoosing(v=>!v);setTarget(null);}}>{tr("Ajouter depuis les tiers","Add from parties")}</Button>:null}</div>
      {result.items.map(item=><div key={item.id} className="grid gap-2 rounded-xl border border-dtsc-border p-3"><p className="font-semibold break-words">{item.party.displayName||item.party.legalName}</p><p className="text-xs break-all text-dtsc-muted">{item.reference}</p><p className="text-sm">{item.status==="ACTIVE"?tr("Actif","Active"):tr("Inactif","Inactive")}{item.endReason?" · "+(reasons.find(r=>r.id===item.endReason)?.[locale]??""):""}</p>{result.canManage&&(item.status==="ACTIVE"||(item.party.status==="ACTIVE"&&!item.party.archivedAt))?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setChoosing(false);setReason("");setTarget({party:item.party,revision:item.revision,status:item.status==="ACTIVE"?"INACTIVE":"ACTIVE"});}}>{item.status==="ACTIVE"?tr("Terminer / suspendre","End / suspend"):tr("Réactiver","Reactivate")}</Button>:null}{result.canManage?<Button type="button" variant="outline" aria-expanded={accountPartyId===item.businessPartyId} onClick={()=>setAccountPartyId(v=>v===item.businessPartyId?null:item.businessPartyId)}>{tr("Compte DTSC associé","Linked DTSC account")}</Button>:null}{accountPartyId===item.businessPartyId?<NgoAssociationAccountPanel key={item.businessPartyId} organizationId={organizationId} businessPartyId={item.businessPartyId} kind={kind} locale={locale}/>:null}{item.kind==="MEMBER"?<><p className="text-xs break-words">{tr("Catégorie statutaire","Statutory category")} : {item.statutoryCategory??tr("Non renseignée","Not recorded")} · {tr("Dernier renouvellement","Last renewal")} : {item.lastRenewalOn??"—"}</p><p className={item.renewalDueOn&&item.renewalDueOn<result.extra.businessDate?"text-xs text-amber-600 dark:text-amber-400":"text-xs text-dtsc-muted"}>{tr("Échéance de renouvellement","Renewal due")} : {item.renewalDueOn??"—"}{item.renewalDueOn&&item.renewalDueOn<result.extra.businessDate?" · "+tr("Échue","Overdue"):""}</p>{result.canManage&&item.status==="ACTIVE"?<Button type="button" variant="outline" onClick={()=>setProfileId(v=>v===item.id?null:item.id)}>{tr("Catégorie et renouvellement","Category and renewal")}</Button>:null}{profileId===item.id?<StatutoryProfile key={item.id+":"+item.revision} item={item} endpoint={endpoint} locale={locale} categories={result.extra.statutoryCategories??[]} categoriesLimited={Boolean(result.extra.statutoryCategoriesLimited)} onSaved={()=>{setProfileId(null);setRefresh(v=>v+1);}}/>:null}<Button type="button" variant="outline" onClick={()=>setRenewalId(v=>v===item.id?null:item.id)}>{tr("Demandes de renouvellement","Renewal requests")}</Button>{renewalId===item.id?<NgoMembershipRenewalsPanel key={item.id+":"+item.revision} organizationId={organizationId} affiliationId={item.id} affiliationRevision={item.revision} locale={locale} onChanged={()=>setRefresh(v=>v+1)}/>:null}<Button type="button" variant="outline" onClick={()=>setMandateId(v=>v===item.id?null:item.id)}>{tr("Mandats statutaires","Statutory mandates")}</Button>{mandateId===item.id?<NgoAssociationMandatesPanel key={item.id+":"+item.revision} organizationId={organizationId} affiliationId={item.id} locale={locale}/>:null}<Button type="button" variant="outline" aria-expanded={duesId===item.id} onClick={()=>setDuesId(v=>v===item.id?null:item.id)}>{tr("Cotisations planifiées","Planned dues")}</Button>{duesId===item.id?<NgoMembershipDuesPanel key={item.id+":"+item.revision} organizationId={organizationId} affiliationId={item.id} locale={locale}/>:null}</>:<><Button type="button" variant="outline" onClick={()=>setMandateId(v=>v===item.id?null:item.id)}>{tr("Affectations aux projets","Project assignments")}</Button>{mandateId===item.id?<NgoVolunteerAssignmentsPanel key={item.id+":"+item.revision} organizationId={organizationId} affiliationId={item.id} locale={locale}/>:null}</>}</div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucune affiliation.","No affiliations.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
      {choosing&&result.canManage?<PartyPicker key={kind} organizationId={organizationId} locale={locale} kind={kind} onPick={party=>{setTarget({party,revision:0,status:"ACTIVE"});setChoosing(false);setReason("");}}/>:null}
      {target&&result.canManage?<div className="grid gap-2 rounded-xl border border-dtsc-border p-3"><p className="font-medium">{target.party.displayName||target.party.legalName}</p>{target.status==="INACTIVE"?<label className="grid gap-1 text-sm">{tr("Motif obligatoire","Required reason")}<select className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface" value={reason} onChange={e=>setReason(e.target.value)}><option value="">{tr("Sélectionner","Select")}</option>{reasons.map(r=><option key={r.id} value={r.id}>{r[locale]}</option>)}</select></label>:null}<div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||(target.status==="INACTIVE"&&!reason)} onClick={()=>void save()}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Retour","Back")}</Button></div></div>:null}
    </>}
  </div>;
}
function PartyPicker({organizationId,locale,kind,onPick}:Props&{kind:Kind;onPick:(party:Party)=>void}){
  const [page,setPage]=useState(1),[search,setSearch]=useState("");
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",view:"candidates",kind,page:String(page),search}),[kind,page,search]);
  const result=useProfessionalCollection<Party>({endpoint:`/api/enterprise/${organizationId}/business-parties`,params});
  return <div className="grid gap-2"><p className="text-xs text-dtsc-muted">{locale==="en"?"Create an individual party in the directory first if needed, then select it here.":"Créez d’abord une personne dans le référentiel des tiers si nécessaire, puis sélectionnez-la ici."}</p><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={locale==="en"?"Search eligible people":"Rechercher les personnes admissibles"}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.length?result.items.map(p=><Button type="button" key={p.id} variant="outline" onClick={()=>onPick(p)}>{p.code} · {p.displayName||p.legalName}</Button>):<p className="text-sm text-dtsc-muted">{locale==="en"?"No eligible person.":"Aucune personne admissible."}</p>}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></div>;
}

function StatutoryProfile({item,endpoint,locale,categories,categoriesLimited,onSaved}:{item:Affiliation;endpoint:string;locale:"fr"|"en";categories:string[];categoriesLimited:boolean;onSaved:()=>void}){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [busy,setBusy]=useState(false);const guard=useRef(false);
 const options=Array.from(new Set([...(item.statutoryCategory?[item.statutoryCategory]:[]),...categories]));
 const [selection,setSelection]=useState(item.statutoryCategory?"existing:"+item.statutoryCategory:"");
 const [newLabel,setNewLabel]=useState("");
 const category=selection==="new"?newLabel.trim():selection.startsWith("existing:")?selection.slice(9):"";
 const validCategory=category.length>=2&&category.length<=100;
 return <form className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded border border-dtsc-border p-2" onSubmit={async event=>{
  event.preventDefault();if(guard.current||!validCategory)return;guard.current=true;setBusy(true);const form=new FormData(event.currentTarget);
  try{await professionalMutation(endpoint+"?ngoOperation=association",{action:"SET_STATUTORY_PROFILE",affiliationId:item.id,revision:item.revision,category,renewalDueOn:String(form.get("due")??"")||null,lastRenewalOn:String(form.get("last")??"")||null,reason:String(form.get("reason")??"")},"PATCH");toastSuccess(tr("Profil statutaire enregistré.","Statutory profile saved."));onSaved();}
  catch(error){toastError(error instanceof Error?error.message:tr("Échec de l’enregistrement.","Save failed."));}finally{guard.current=false;setBusy(false);}
 }}>
 <p className="text-xs text-dtsc-muted">{tr("Catégorie selon les statuts propres à l’association. Les dates documentent le renouvellement; elles ne modifient automatiquement ni les droits de vote, ni l’affiliation, ni les cotisations.","Category under the association’s own statutes. Dates document renewal; they do not automatically change voting rights, affiliation or dues.")}</p>
 <label className="grid min-w-0 gap-1 text-xs">{tr("Catégorie statutaire (obligatoire)","Statutory category (required)")}<select required disabled={busy} className="min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3" value={selection} onChange={e=>setSelection(e.target.value)}><option value="">{tr("Sélectionner une catégorie","Select a category")}</option>{options.map(label=><option key={label} value={"existing:"+label}>{label}</option>)}<option value="new">{tr("Saisir un nouveau libellé statutaire","Enter a new statutory label")}</option></select></label>
 {categoriesLimited?<p className="text-xs text-dtsc-muted">{tr("Les 100 premiers libellés existants sont affichés. Vous pouvez saisir un autre libellé exact prévu par les statuts.","The first 100 existing labels are shown. You can enter another exact label defined by the statutes.")}</p>:null}
 {selection==="new"?<label className="grid min-w-0 gap-1 text-xs">{tr("Libellé prévu dans les statuts (obligatoire)","Label defined in the statutes (required)")}<Input name="newLabel" required minLength={2} maxLength={100} disabled={busy} value={newLabel} onChange={e=>setNewLabel(e.target.value)}/></label>:null}
 <label className="grid gap-1 text-xs">{tr("Dernier renouvellement effectif","Last actual renewal")}<Input name="last" type="date" defaultValue={item.lastRenewalOn??""}/></label>
 <label className="grid gap-1 text-xs">{tr("Prochaine échéance","Next renewal due")}<Input name="due" type="date" defaultValue={item.renewalDueOn??""}/></label>
 <label className="grid gap-1 text-xs">{tr("Motif et référence de la décision","Reason and decision reference")}<Input name="reason" required minLength={5} maxLength={1000}/></label>
 <Button type="submit" disabled={busy||!validCategory}>{tr("Enregistrer","Save")}</Button></form>;
}
