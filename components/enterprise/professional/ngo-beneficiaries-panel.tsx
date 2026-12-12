"use client";
import {useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {ModuleSection} from "@/components/workspace/module-workspace";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {NgoBeneficiaryGroupsPanel} from "@/components/enterprise/professional/ngo-beneficiary-groups-panel";
import {NgoAdmissionsAdminPanel} from "@/components/enterprise/professional/ngo-admissions-admin-panel";
import {NgoProgramEnrollmentsPanel} from "@/components/enterprise/professional/ngo-program-enrollments-panel";
import {NgoBeneficiaryEnrollmentsPanel} from "@/components/enterprise/professional/ngo-beneficiary-enrollments-panel";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Beneficiary={id:string;status:"ACTIVE"|"INACTIVE";revision:number;createdAt:string;party:{code:string}};
export function NgoBeneficiariesPanel({organizationId,locale}:{organizationId:string;locale:"fr"|"en"}){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const [expanded,setExpanded]=useState(false);
  return <ModuleSection title={tr("Bénéficiaires — registre pseudonymisé","Beneficiaries — pseudonymous registry")} description={tr("Dossiers individuels sans coordonnées ni identité réelle. Ne renseignez aucune donnée personnelle dans le répertoire commercial.","Individual records without contact details or real identity. Do not enter personal data in the commercial directory.")}><Button type="button" variant="outline" onClick={()=>setExpanded(v=>!v)}>{expanded?tr("Fermer le registre","Close registry"):tr("Ouvrir le registre","Open registry")}</Button>{expanded?<><NgoAdmissionsAdminPanel organizationId={organizationId} locale={locale}/><NgoBeneficiaryGroupsPanel organizationId={organizationId} locale={locale}/><Register organizationId={organizationId} locale={locale}/></>:null}</ModuleSection>;
}
function Register({organizationId,locale}:{organizationId:string;locale:"fr"|"en"}){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const endpoint=`/api/enterprise/${organizationId}/business-parties`,mutationEndpoint=endpoint+"?ngoOperation=beneficiaries";
  const [page,setPage]=useState(1),[search,setSearch]=useState(""),[status,setStatus]=useState(""),[refreshKey,setRefreshKey]=useState(0),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState<Beneficiary|null>(null),[newRecord,setNewRecord]=useState(false),[lastCode,setLastCode]=useState("");
  const guard=useRef(false),key=useRef<string|null>(null);
  const [enrollmentId,setEnrollmentId]=useState<string|null>(null);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"beneficiaries",page:String(page),search,status}),[page,search,status]);
  const result=useProfessionalCollection<Beneficiary>({endpoint,params,refreshKey});
  async function register(){
    if(guard.current)return;guard.current=true;setBusy(true);
    if(!key.current)key.current=crypto.randomUUID();
    try{
      const response=await professionalMutation(mutationEndpoint,{registrationKey:key.current});
      const body=response as {beneficiary?:Beneficiary};
      setLastCode(body.beneficiary?.party.code||"");key.current=null;setNewRecord(false);setSearch("");setStatus("");setPage(1);setRefreshKey(v=>v+1);toastSuccess(tr("Dossier enregistré.","Record registered."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Enregistrement impossible.","Unable to register."));}
    finally{guard.current=false;setBusy(false);}
  }
  async function change(){
    if(!confirm||guard.current)return;guard.current=true;setBusy(true);
    try{
      await professionalMutation(mutationEndpoint,{beneficiaryId:confirm.id,revision:confirm.revision,status:confirm.status==="ACTIVE"?"INACTIVE":"ACTIVE"},"PATCH");
      setConfirm(null);setRefreshKey(v=>v+1);toastSuccess(tr("Statut actualisé.","Status updated."));
    }catch(error){toastError(error instanceof Error?error.message:tr("Modification impossible.","Unable to update."));setRefreshKey(v=>v+1);}
    finally{guard.current=false;setBusy(false);}
  }
  return <div className="grid min-w-0 gap-3 pt-3">
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
      <div className="grid grid-cols-2 gap-2"><div className="rounded-xl border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">{tr("Dossiers actifs","Active records")}</p><p className="font-semibold">{result.metrics.active??0}</p></div><div className="rounded-xl border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">{tr("Dossiers inactifs","Inactive records")}</p><p className="font-semibold">{result.metrics.inactive??0}</p></div></div>
      <div className="grid gap-2 sm:grid-cols-3">{[[tr("Inscriptions actives aux programmes","Active program enrollments"),result.metrics.programEnrollments??0],[tr("Inscriptions actives aux projets","Active project enrollments"),result.metrics.projectEnrollments??0],[tr("Dossiers inscrits distincts","Distinct enrolled records"),result.metrics.distinctEnrolledProfiles??0]].map(([label,value])=><div key={label} className="min-w-0 rounded-xl border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}</div>
      <p className="text-xs text-dtsc-muted">{tr("Ces nombres sont des dossiers enregistrés, pas des personnes uniques vérifiées ni des bénéficiaires effectivement servis. Les dossiers inscrits distincts sont dédupliqués par identifiant entre programmes et projets.","These counts are registered records, not verified unique people or people actually served. Distinct enrolled records are deduplicated by record ID across programs and projects.")}</p>
      <div className="grid grid-cols-2 gap-2">{[[tr("Interventions vérifiées","Verified interventions"),result.metrics.verifiedInterventions??0],[tr("Dossiers avec intervention vérifiée","Records with verified intervention"),result.metrics.distinctServedProfiles??0]].map(([label,value])=><div key={label} className="rounded-xl border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}</div><p className="text-xs text-dtsc-muted">{tr("Compteurs historiques issus des déclarations validées, hors annulations. Ils ne mesurent ni des personnes uniques vérifiées ni l’impact.","Historical counts from internally verified declarations, excluding voided records. They do not measure verified unique people or impact.")}</p>
      <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher une référence BEN","Search BEN reference")}/>
      <div className="flex flex-wrap items-center gap-2"><select aria-label={tr("Statut","Status")} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3" value={status} onChange={event=>{setStatus(event.target.value);setPage(1);}}><option value="">{tr("Tous les statuts","All statuses")}</option><option value="ACTIVE">{tr("Actif","Active")}</option><option value="INACTIVE">{tr("Inactif","Inactive")}</option></select>{result.canWrite?<Button type="button" disabled={busy} onClick={()=>setNewRecord(true)}>{tr("Nouveau dossier","New record")}</Button>:null}</div>
      {newRecord&&result.canWrite?<div className="grid gap-2 rounded-xl border border-dtsc-border p-3"><p className="text-sm">{tr("Une référence aléatoire sera créée. Vérifiez d’abord que la personne ne possède pas déjà un dossier.","A random reference will be created. First check that the person does not already have a record.")}</p><div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void register()}>{tr("Confirmer l’enregistrement","Confirm registration")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setNewRecord(false)}>{tr("Retour","Back")}</Button></div></div>:null}
      {lastCode?<p role="status" className="break-all rounded-xl border border-dtsc-border p-3 text-sm">{tr("Dernière référence créée :","Last registered reference:")} {lastCode}</p>:null}
      {result.items.map(item=><div key={item.id} className="grid gap-2 rounded-xl border border-dtsc-border p-3"><p className="break-all font-semibold">{item.party.code}</p><p className="text-sm text-dtsc-muted">{item.status==="ACTIVE"?tr("Actif","Active"):tr("Inactif","Inactive")}</p>{result.canManage?<Button type="button" variant="outline" disabled={busy} onClick={()=>setConfirm(item)}>{item.status==="ACTIVE"?tr("Désactiver","Deactivate"):tr("Réactiver","Reactivate")}</Button>:null}<Button type="button" variant="outline" onClick={()=>setEnrollmentId(v=>v===item.id?null:item.id)}>{tr("Inscriptions aux programmes et projets","Program and project enrollments")}</Button>{enrollmentId===item.id?<><NgoBeneficiaryEnrollmentsPanel key={"project:"+item.id+":"+item.revision} organizationId={organizationId} beneficiaryId={item.id} locale={locale}/><NgoProgramEnrollmentsPanel key={"program:"+item.id+":"+item.revision} organizationId={organizationId} beneficiaryId={item.id} locale={locale}/></>:null}{confirm?.id===item.id?<div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void change()}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setConfirm(null)}>{tr("Retour","Back")}</Button></div>:null}</div>)}
      {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucun dossier.","No records.")}</p>:null}
      <ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
    </>}
  </div>;
}
