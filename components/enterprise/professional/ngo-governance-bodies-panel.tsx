"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,ProfessionalSearch,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Props={organizationId:string;locale:"fr"|"en"};
export type GovernanceBodyOption={id:string;reference:string;name:string;status:"ACTIVE"|"ARCHIVED"};
type Body=GovernanceBodyOption&{statutoryReference:string;revision:number};
function useBodies(organizationId:string,page:number,search:string,status:string,refreshKey=0){
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind:"MEMBER",view:"governance-bodies",page:String(page),search,bodyStatus:status}),[page,search,status]);
 return useProfessionalCollection<Body>({endpoint:`/api/enterprise/${organizationId}/business-parties`,params,refreshKey});
}
export function NgoGovernanceBodyPicker({organizationId,locale,initial=null}:{organizationId:string;locale:"fr"|"en";initial?:GovernanceBodyOption|null}){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [selected,setSelected]=useState<GovernanceBodyOption|null>(initial),[open,setOpen]=useState(false),[search,setSearch]=useState(""),[page,setPage]=useState(1);
 return <div className="grid min-w-0 gap-2">
  <input type="hidden" name="governanceBodyId" value={selected?.id??""}/>
  <p className="text-sm font-medium">{tr("Organe statutaire (facultatif)","Statutory body (optional)")}</p>
  <p className="break-words text-sm">{selected?selected.name+(selected.status==="ARCHIVED"?" · "+tr("Archivé","Archived"):""):tr("Aucun organe associé","No linked body")}</p>
  <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Sélectionner un organe","Select a body")}</Button>{selected?<Button type="button" variant="outline" onClick={()=>setSelected(null)}>{tr("Retirer","Clear")}</Button>:null}</div>
  {open?<BodyOptions {...{organizationId,locale,page,search,setSearch,setPage}} onPick={row=>{setSelected(row);setOpen(false);}}/>:null}
 </div>;
}
function BodyOptions({organizationId,locale,page,search,setSearch,setPage,onPick}:Props&{page:number;search:string;setSearch:(s:string)=>void;setPage:(n:number)=>void;onPick:(row:GovernanceBodyOption)=>void}){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const result=useBodies(organizationId,page,search,"ACTIVE");
 return <div className="grid min-w-0 gap-2"><ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher un organe","Search a body")}/>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.length?result.items.map(row=><Button key={row.id} type="button" variant="outline" className="h-auto whitespace-normal break-words" onClick={()=>onPick(row)}>{row.name} · {row.reference}</Button>):<p className="text-xs text-dtsc-muted">{tr("Aucun organe actif. Configurez le registre des organes statutaires.","No active body. Configure the statutory body register.")}</p>}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></div>;
}
export function NgoGovernanceBodiesPanel({organizationId,locale}:Props){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [search,setSearch]=useState(""),[page,setPage]=useState(1),[status,setStatus]=useState(""),[refresh,setRefresh]=useState(0),[editing,setEditing]=useState<Body|null|false>(false),[busy,setBusy]=useState(false);
 const guard=useRef(false),result=useBodies(organizationId,page,search,status,refresh);
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(guard.current||editing===false)return;
  const form=new FormData(event.currentTarget);guard.current=true;setBusy(true);
  try{
   await professionalMutation(`/api/enterprise/${organizationId}/business-parties?ngoOperation=association`,{action:"SET_NGO_GOVERNANCE_BODY",id:editing?.id??null,revision:editing?.revision??0,name:String(form.get("name")??""),statutoryReference:String(form.get("reference")??""),status:editing?String(form.get("status")):"ACTIVE",reason:String(form.get("reason")??"")},"PATCH");
   setEditing(false);setPage(1);setRefresh(v=>v+1);toastSuccess(tr("Organe enregistré.","Body saved."));
  }catch(error){toastError(error instanceof Error?error.message:tr("Enregistrement impossible.","Unable to save."));}
  finally{guard.current=false;setBusy(false);}
 }
 return <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border border-dtsc-border p-3">
  <h4 className="font-semibold">{tr("Organes statutaires","Statutory bodies")}</h4><p className="text-xs text-dtsc-muted">{tr("Registre propre à vos statuts : assemblée, conseil, comité ou autre organe. Les liens aux mandats et réunions restent documentaires et ne confèrent aucun droit DTSC, droit de vote ou pouvoir juridique automatique.","Register defined by your bylaws: assembly, board, committee or another body. Links to mandates and meetings are documentary and confer no automatic DTSC permissions, voting rights or legal authority.")}</p>
  <ProfessionalSearch value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tr("Rechercher nom ou référence","Search name or reference")}/>
  <div className="flex flex-wrap gap-2"><select aria-label={tr("Statut","Status")} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface p-2" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">{tr("Tous","All")}</option><option value="ACTIVE">{tr("Actifs","Active")}</option><option value="ARCHIVED">{tr("Archivés","Archived")}</option></select><Button type="button" variant="outline" disabled={busy} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser","Refresh")}</Button>{result.canManage?<Button type="button" disabled={busy} onClick={()=>setEditing(null)}>{tr("Nouvel organe","New body")}</Button>:null}</div>
  {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>{result.items.map(row=><div key={row.id} className="grid min-w-0 gap-1 border-b border-dtsc-border py-2"><p className="break-words font-medium">{row.name} · {row.status==="ACTIVE"?tr("Actif","Active"):tr("Archivé","Archived")}</p><p className="break-words text-xs text-dtsc-muted">{row.reference} · {row.statutoryReference}</p>{result.canManage?<Button type="button" variant="outline" disabled={busy} onClick={()=>setEditing(row)}>{tr("Modifier / archiver","Edit / archive")}</Button>:null}</div>)}{!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucun organe dans ce périmètre.","No bodies in this scope.")}</p>:null}<ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/></>}
  {editing!==false&&result.canManage?<form key={editing?.id??"new"} className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-2" onSubmit={save}>
   <label className="grid min-w-0 gap-1 text-sm">{tr("Nom statutaire (obligatoire)","Statutory name (required)")}<Input name="name" required minLength={2} maxLength={160} defaultValue={editing?.name??""}/></label>
   <label className="grid min-w-0 gap-1 text-sm">{tr("Article ou référence des statuts (obligatoire)","Bylaw article or reference (required)")}<Input name="reference" required minLength={3} maxLength={160} defaultValue={editing?.statutoryReference??""}/></label>
   {editing?<label className="grid gap-1 text-sm">{tr("Statut","Status")}<select name="status" defaultValue={editing.status} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface p-2"><option value="ACTIVE">{tr("Actif","Active")}</option><option value="ARCHIVED">{tr("Archivé","Archived")}</option></select><span className="text-xs text-dtsc-muted">{tr("Les mandats actuels et futurs bloquent l’archivage. Les liens historiques restent conservés.","Current and future mandates block archival. Historical links remain retained.")}</span></label>:null}
   <label className="grid gap-1 text-sm">{tr("Motif de la décision (obligatoire)","Decision reason (required)")}<Input name="reason" required minLength={5} maxLength={500}/></label>
   <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Enregistrer","Save")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setEditing(false)}>{tr("Retour","Back")}</Button></div>
  </form>:null}
 </section>;
}
