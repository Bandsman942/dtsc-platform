"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {ModuleSection} from "@/components/workspace/module-workspace";
import {ProfessionalError,ProfessionalLoading} from "@/components/enterprise/professional/professional-erp-ui";
type RecordRow={id:string;organizationName:string;partyName:string;partyEmail:string|null;partyPhone:string|null;partyStatus:string;affiliations:{kind:string;reference:string;status:string}[]};
export function NgoAssociationSelfPanel({locale}:{locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const [open,setOpen]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState(""),[rows,setRows]=useState<RecordRow[]>([]);
 async function load(){
  setLoading(true);setError("");setRows([]);
  try{const response=await fetch("/api/account/identity-links",{cache:"no-store"});if(!response.ok)throw new Error(tr("Lecture impossible.","Unable to load."));
    const data=await response.json();setRows(Array.isArray(data.associationAccounts)?data.associationAccounts:[]);
  }catch(e){setError(e instanceof Error?e.message:tr("Lecture impossible.","Unable to load."));}finally{setLoading(false);}
 }
 return <ModuleSection title={tr("Mes affiliations ONG / ASBL","My NGO / association affiliations")} description={tr("Consultez les informations professionnelles de votre fiche associative, après acceptation de l’invitation à l’organisation. Les données personnelles du compte ne sont pas modifiées.","View your association record's professional information after accepting the organization invitation. Personal account data is not changed.")}><div className="grid gap-2"><Button type="button" variant="outline" aria-expanded={open} disabled={loading} onClick={()=>{if(open){setOpen(false);setRows([]);}else{setOpen(true);void load();}}}>{open?tr("Fermer","Close"):tr("Mes fiches associatives","My association records")}</Button>{open?<><Button type="button" variant="outline" disabled={loading} onClick={()=>void load()}>{tr("Actualiser","Refresh")}</Button>{error?<ProfessionalError message={error}/>:loading?<ProfessionalLoading/>:rows.length?rows.map(row=><div key={row.id} className="grid min-w-0 gap-1 rounded-xl border border-dtsc-border p-3"><p className="font-semibold break-words">{row.organizationName}</p><p className="break-words text-sm">{row.partyName}</p><p className="break-all text-xs text-dtsc-muted">{row.partyEmail??"—"}</p><p className="break-words text-xs text-dtsc-muted">{row.partyPhone??"—"}</p>{row.affiliations.map(a=><p key={a.reference} className="break-words text-sm">{a.kind==="MEMBER"?tr("Membre","Member"):tr("Bénévole","Volunteer")} · {a.status==="ACTIVE"?tr("Actif","Active"):tr("Inactif","Inactive")} · {a.reference}</p>)}</div>):<p className="text-sm text-dtsc-muted">{tr("Aucune fiche associative liée à une invitation acceptée.","No association record linked to an accepted invitation.")}</p>}<p className="text-xs text-dtsc-muted">{tr("Demandez à l’administrateur de corriger ou délier la fiche. Les informations affichées proviennent du registre ERP.","Ask the administrator to correct or unlink the record. Displayed information comes from the ERP registry.")}</p></>:null}</div></ModuleSection>;
}
