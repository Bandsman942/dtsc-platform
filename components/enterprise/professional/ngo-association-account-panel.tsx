"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ProfessionalError,ProfessionalLoading,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {toastError,toastSuccess} from "@/lib/client-toast";
type Props={organizationId:string;businessPartyId:string;kind:"MEMBER"|"VOLUNTEER";locale:"fr"|"en"};
type Account={revision:number;state:string;party:{name:string;email:string|null;phone:string|null};account:{name:string;email:string}|null;emailMatches:boolean|null};
type Candidate={id:string;state:string;name:string;email:string};
export function NgoAssociationAccountPanel({organizationId,businessPartyId,kind,locale}:Props){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const endpoint=`/api/enterprise/${organizationId}/business-parties`;
 const [refresh,setRefresh]=useState(0),[choosing,setChoosing]=useState(false),[target,setTarget]=useState<Candidate|null|false>(false),[busy,setBusy]=useState(false);
 const guard=useRef(false);
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind,businessPartyId,view:"association-account"}),[kind,businessPartyId]);
 const result=useProfessionalCollection<Account>({endpoint,params,refreshKey:refresh});
 const row=result.items[0];
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!row||!result.canManage||target===false||guard.current)return;guard.current=true;setBusy(true);
  const form=new FormData(event.currentTarget);
  try{await professionalMutation(endpoint+"?ngoOperation=association",{action:"SET_ASSOCIATION_ACCOUNT",businessPartyId,organizationMemberId:target?.id??null,revision:row.revision,reason:String(form.get("reason")||"")},"PATCH");setTarget(false);setChoosing(false);setRefresh(v=>v+1);toastSuccess(tr("Liaison actualisée.","Link updated."));}
  catch(error){toastError(error instanceof Error?error.message:tr("Liaison impossible.","Unable to update link."));setTarget(false);setRefresh(v=>v+1);}finally{guard.current=false;setBusy(false);}
 }
 const labels:Record<string,string>={UNLINKED:tr("Sans compte lié","Not linked"),PENDING:tr("Invitation à accepter","Invitation pending"),ACTIVE:tr("Compte actif","Active account"),UNAVAILABLE:tr("Compte indisponible","Account unavailable"),REVOKED:tr("Synchronisation révoquée par l’utilisateur","Synchronization withdrawn by user")};
 return <section className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3"><h4 className="font-semibold">{tr("Identité et compte DTSC","Identity and DTSC account")}</h4><p className="text-xs text-dtsc-muted">{tr("Invitez d’abord la personne via l’administration des collaborateurs. Le courriel principal du tiers doit correspondre au compte lors de la liaison. Aucun droit, emploi ni salaire n’est créé; le nom de compte et la fiche ERP restent des sources distinctes.","Invite the person through collaborator administration first. The party primary email must match the account when linking. No permission, employment or salary is created; account name and ERP record remain distinct sources.")}</p>
 <Button type="button" variant="outline" disabled={busy||result.loading} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser","Refresh")}</Button>
 {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:row?<><p className="font-medium">{labels[row.state]??"—"}</p><div className="grid min-w-0 gap-2 sm:grid-cols-2"><div className="min-w-0 rounded-xl border border-dtsc-border p-2"><p className="text-xs text-dtsc-muted">{tr("Fiche ERP","ERP record")}</p><p className="break-words text-sm">{row.party.name}</p><p className="break-all text-xs">{row.party.email??"—"}</p><p className="break-words text-xs">{row.party.phone??"—"}</p></div>{row.account?<div className="min-w-0 rounded-xl border border-dtsc-border p-2"><p className="text-xs text-dtsc-muted">{tr("Compte DTSC (lecture actuelle)","DTSC account (live read)")}</p><p className="break-words text-sm">{row.account.name}</p><p className="break-all text-xs">{row.account.email}</p></div>:null}</div>{row.emailMatches===false?<p className="text-xs font-medium">{tr("Les courriels divergent. Vérifiez la fiche sans écraser le compte personnel.","Emails differ. Review the record without overwriting the personal account.")}</p>:null}
 {row.state==="REVOKED"?<p className="text-xs text-dtsc-muted">{tr("Seul l’utilisateur peut rétablir cette liaison depuis ses relations entreprises.","Only the user can restore this link from their company relationships.")}</p>:row.state==="UNLINKED"?<Button type="button" disabled={!result.canWrite||busy} onClick={()=>{setChoosing(v=>!v);setTarget(false);}}>{tr("Sélectionner un compte invité","Select invited account")}</Button>:<Button type="button" variant="outline" disabled={busy} onClick={()=>{setTarget(null);setChoosing(false);}}>{tr("Délier le compte","Unlink account")}</Button>}
 {choosing&&result.canWrite?<Candidates {...{organizationId,businessPartyId,kind,locale}} onPick={candidate=>{setTarget(candidate);setChoosing(false);}}/>:null}
 {target!==false?<form onSubmit={save} className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="break-words text-sm">{target?target.name+" · "+target.email:tr("Délier sans supprimer la fiche ou l’accès à l’organisation.","Unlink without deleting the record or organization access.")}</p><label className="grid gap-1 text-sm">{tr("Justification obligatoire","Required reason")}<Input name="reason" minLength={3} maxLength={1000} required/></label><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Confirmer","Confirm")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(false)}>{tr("Retour","Back")}</Button></div></form>:null}
 </>:null}</section>;
}
function Candidates({organizationId,businessPartyId,kind,locale,onPick}:Props&{onPick:(candidate:Candidate)=>void}){
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind,businessPartyId,view:"association-account-candidates"}),[kind,businessPartyId]);
 const result=useProfessionalCollection<Candidate>({endpoint:`/api/enterprise/${organizationId}/business-parties`,params});
 return <div className="grid gap-2">{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:result.items.length?result.items.map(candidate=><Button key={candidate.id} type="button" variant="outline" onClick={()=>onPick(candidate)}>{candidate.name} · {candidate.email}</Button>):<p className="text-sm text-dtsc-muted">{locale==="en"?"No matching invited account. Check the party email and invitation.":"Aucun compte invité correspondant. Vérifiez le courriel du tiers et l’invitation."}</p>}</div>;
}
