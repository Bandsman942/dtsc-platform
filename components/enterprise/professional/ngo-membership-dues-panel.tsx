"use client";
import {useMemo,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";
import {currencyChoices} from "@/lib/forms/reference-catalog";
import {ProfessionalError,ProfessionalLoading,professionalMutation,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
import {NgoMembershipDueCreditsPanel} from "@/components/enterprise/professional/ngo-membership-due-credits-panel";
import {ProfessionalPager} from "@/components/enterprise/professional/professional-pager";
import {toastError,toastSuccess} from "@/lib/client-toast";
const MEMBERSHIP_CURRENCIES = new Set(["CDF","USD"]);
function MembershipCurrencySelect({locale}:{locale:"fr"|"en"}){
 const label=locale==="en"?"Currency":"Devise";
 const options=currencyChoices(locale).filter(choice=>MEMBERSHIP_CURRENCIES.has(choice.id));
 return <div className="grid min-w-0 gap-1 text-sm"><span>{label}</span><Select name="currencyCode" required defaultValue=""><SelectTrigger aria-label={label} className="min-h-11 w-full"><SelectValue placeholder={locale==="en"?"Select currency":"Sélectionner la devise"}/></SelectTrigger><SelectContent>{options.map(choice=><SelectItem key={choice.id} value={choice.id}>{choice.label}</SelectItem>)}</SelectContent></Select></div>;
}
type Due={id:string;reference:string;periodStart:string;periodEnd:string;dueDate:string;amount:string;currencyCode:string;status:"PLANNED"|"CANCELLED";revision:number;cancellationReason:string|null;affiliation:{reference:string}};
type Totals={currencyCode:string;plannedAmount:string;plannedCount:number;pastAmount:string;pastCount:number};
export function NgoMembershipDuesPanel({organizationId,affiliationId,locale}:{organizationId:string;affiliationId?:string;locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const endpoint=`/api/enterprise/${organizationId}/business-parties`,mutation=endpoint+"?ngoOperation=association";
 const [page,setPage]=useState(1),[status,setStatus]=useState(""),[currency,setCurrency]=useState(""),[refreshKey,setRefresh]=useState(0),[creating,setCreating]=useState(false),[busy,setBusy]=useState(false),[target,setTarget]=useState<Due|null>(null);
 const [creditsId,setCreditsId]=useState<string|null>(null),[schedule,setSchedule]=useState(false);
 const scheduleAttempt=useRef<{fingerprint:string;keys:string[]}|null>(null);
 const guard=useRef(false),attempt=useRef<{fingerprint:string;key:string}|null>(null);
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"association",kind:"MEMBER",view:"membership-dues",page:String(page),dueStatus:status,currency,...(affiliationId?{affiliationId}:{})}),[affiliationId,page,status,currency]);
 const result=useProfessionalCollection<Due,{totals:Totals[];businessDate:string;firstDate:string|null}>({endpoint,params,refreshKey});
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!affiliationId||!result.canWrite||guard.current)return;
  const form=new FormData(event.currentTarget),payload={action:"PLAN_MEMBERSHIP_DUE",affiliationId,periodStart:String(form.get("periodStart")||""),periodEnd:String(form.get("periodEnd")||""),dueDate:String(form.get("dueDate")||""),currencyCode:String(form.get("currencyCode")||""),amount:String(form.get("amount")||"")};
  if(!MEMBERSHIP_CURRENCIES.has(payload.currencyCode)){toastError(tr("Choisissez une devise.","Choose a currency."));return;}
  if(payload.periodEnd<payload.periodStart||payload.dueDate<payload.periodStart){toastError(tr("Dates invalides.","Invalid dates."));return;}
  const fingerprint=JSON.stringify(payload);if(attempt.current?.fingerprint!==fingerprint)attempt.current={fingerprint,key:crypto.randomUUID()};
  guard.current=true;setBusy(true);
  try{await professionalMutation(mutation,{...payload,idempotencyKey:attempt.current.key},"PATCH");attempt.current=null;setCreating(false);setPage(1);setStatus("");setCurrency("");setRefresh(v=>v+1);toastSuccess(tr("Cotisation planifiée.","Contribution planned."));}
  catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to save."));}finally{guard.current=false;setBusy(false);}
 }
 async function saveSchedule(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!affiliationId||!result.canWrite||guard.current)return;
  const form=new FormData(event.currentTarget),start=String(form.get("month")||""),count=Number(form.get("count")),dueDay=Number(form.get("day"));
  const [year,month]=start.split("-").map(Number);
  if(!/^\d{4}-\d{2}$/.test(start)||year<1900||year>9999||month<1||month>12||!Number.isInteger(count)||count<1||count>12||!Number.isInteger(dueDay)||dueDay<1||dueDay>28){toastError(tr("Calendrier invalide.","Invalid schedule."));return;}
  const periods=Array.from({length:count},(_,i)=>{
   const offset=month-1+i,y=year+Math.floor(offset/12),m=offset%12+1;
   const leap=y%4===0&&(y%100!==0||y%400===0);
   const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
   const prefix=String(y).padStart(4,"0")+"-"+String(m).padStart(2,"0")+"-";
   return {periodStart:prefix+"01",periodEnd:prefix+String(days),dueDate:prefix+String(dueDay).padStart(2,"0")};
  });
  if(periods.some(p=>!/^\d{4}-\d{2}-\d{2}$/.test(p.periodEnd))||periods[0].periodStart<(result.extra.firstDate??"")){toastError(tr("Périodes hors limites de l’adhésion.","Periods outside membership bounds."));return;}
  const currencyCode=String(form.get("currencyCode")||"");
  if(!MEMBERSHIP_CURRENCIES.has(currencyCode)){toastError(tr("Choisissez une devise.","Choose a currency."));return;}
  const payload={action:"PLAN_MEMBERSHIP_DUE_SCHEDULE",affiliationId,currencyCode,amount:String(form.get("amount")||"")};
  const fingerprint=JSON.stringify([payload,periods]);if(scheduleAttempt.current?.fingerprint!==fingerprint)scheduleAttempt.current={fingerprint,keys:periods.map(()=>crypto.randomUUID())};
  const keys=scheduleAttempt.current.keys;
  guard.current=true;setBusy(true);
  try{await professionalMutation(mutation,{...payload,periods:periods.map((p,i)=>({...p,idempotencyKey:keys[i]}))},"PATCH");scheduleAttempt.current=null;setSchedule(false);setPage(1);setStatus("");setCurrency("");setRefresh(v=>v+1);toastSuccess(tr("Échéancier enregistré.","Schedule saved."));}
  catch(error){toastError(error instanceof Error?error.message:tr("Échéancier refusé.","Schedule rejected."));}
  finally{guard.current=false;setBusy(false);}
 }
 async function cancel(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!target||!result.canManage||guard.current)return;guard.current=true;setBusy(true);
  const form=new FormData(event.currentTarget);
  try{await professionalMutation(mutation,{action:"CANCEL_MEMBERSHIP_DUE",dueId:target.id,revision:target.revision,reason:String(form.get("reason")||"")},"PATCH");setTarget(null);setRefresh(v=>v+1);toastSuccess(tr("Planification annulée.","Plan cancelled."));}
  catch(error){toastError(error instanceof Error?error.message:tr("Opération impossible.","Unable to cancel."));setRefresh(v=>v+1);}finally{guard.current=false;setBusy(false);}
 }
 return <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border border-dtsc-border p-3">
  <h4 className="font-semibold">{affiliationId?tr("Cotisations du membre — prévision","Member dues — planning"):tr("Synthèse des cotisations planifiées","Planned dues summary")}</h4>
  <p className="text-xs text-dtsc-muted">{tr("Planification déclarative des appels de cotisations. Aucun encaissement, impayé, créance, droit de vote ou produit comptable n’est généré. Les périodes actives d’un membre ne peuvent pas se chevaucher. Les devises restent séparées.","Declarative dues planning. No receipt, arrears, receivable, voting right or accounting revenue is generated. Active member periods cannot overlap. Currencies remain separate.")}</p>
  <div className="flex flex-wrap gap-2"><select aria-label={tr("Statut","Status")} value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Tous","All")}</option><option value="PLANNED">{tr("Planifiées","Planned")}</option><option value="CANCELLED">{tr("Annulées","Cancelled")}</option></select><select aria-label={tr("Devise","Currency")} value={currency} onChange={e=>{setCurrency(e.target.value);setPage(1);}} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="">{tr("Toutes les devises","All currencies")}</option><option>CDF</option><option>USD</option></select><Button type="button" variant="outline" disabled={busy||result.loading} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser","Refresh")}</Button></div>
  {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:<>
   <p className="text-xs text-dtsc-muted">{tr("Date métier","Business date")} : {result.extra.businessDate} · {tr("Totaux planifiés toutes pages, par devise, indépendants du filtre de statut.","Planned totals across pages, per currency, independent of status filter.")}</p>
   {(result.extra.totals??[]).map(row=><div key={row.currencyCode} className="grid min-w-0 grid-cols-2 gap-2 rounded-xl border border-dtsc-border p-2"><div><p className="text-xs text-dtsc-muted">{tr("Planifié","Planned")} · {row.plannedCount}</p><p className="break-words font-semibold tabular-nums">{row.plannedAmount} {row.currencyCode}</p></div><div><p className="text-xs text-dtsc-muted">{tr("Dates dépassées (pas impayés)","Past dates (not arrears)")} · {row.pastCount}</p><p className="break-words font-semibold tabular-nums">{row.pastAmount} {row.currencyCode}</p></div></div>)}
   {affiliationId&&result.canWrite?<Button type="button" disabled={busy} onClick={()=>{setCreating(v=>!v);setTarget(null);setSchedule(false);}}>{tr("Planifier une cotisation","Plan a contribution")}</Button>:null}
   {affiliationId&&result.canWrite?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setSchedule(v=>!v);setCreating(false);setTarget(null);}}>{tr("Planifier un échéancier mensuel","Plan monthly schedule")}</Button>:null}
   {schedule&&affiliationId&&result.canWrite?<form onSubmit={saveSchedule} className="grid gap-2 rounded-xl border border-dtsc-border p-3">
    <p className="text-xs text-dtsc-muted">{tr("Crée de 1 à 12 périodes mensuelles entières en une seule opération. En cas de conflit, aucun nouvel appel n’est enregistré. Aucun encaissement automatique.","Creates 1 to 12 full monthly periods in one operation. On conflict no new due is saved. No automatic collection.")}</p>
    <div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm">{tr("Premier mois","First month")}<Input name="month" type="month" required/></label><label className="grid gap-1 text-sm">{tr("Nombre de mois","Months")}<Input name="count" type="number" min={1} max={12} defaultValue={12} required/></label><label className="grid gap-1 text-sm">{tr("Jour d’échéance (1–28)","Due day (1–28)")}<Input name="day" type="number" min={1} max={28} defaultValue={1} required/></label><MembershipCurrencySelect locale={locale}/></div>
    <label className="grid gap-1 text-sm">{tr("Montant mensuel","Monthly amount")}<Input name="amount" inputMode="decimal" required pattern="(?:0|[1-9][0-9]{0,15})(?:[.][0-9]{1,2})?"/></label>
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Créer les échéances","Create dues")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setSchedule(false)}>{tr("Retour","Back")}</Button></div>
   </form>:null}
   {creating&&affiliationId&&result.canWrite?<form onSubmit={save} className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3"><div className="grid min-w-0 gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm">{tr("Début de période","Period start")}<Input name="periodStart" type="date" required min={result.extra.firstDate??undefined}/></label><label className="grid gap-1 text-sm">{tr("Fin de période inclusive","Inclusive period end")}<Input name="periodEnd" type="date" required min={result.extra.firstDate??undefined}/></label><label className="grid gap-1 text-sm">{tr("Échéance prévue","Planned due date")}<Input name="dueDate" type="date" required min={result.extra.firstDate??undefined}/></label><MembershipCurrencySelect locale={locale}/></div><label className="grid gap-1 text-sm">{tr("Montant obligatoire","Required amount")}<Input name="amount" inputMode="decimal" required pattern="(?:0|[1-9][0-9]{0,15})(?:[.][0-9]{1,2})?" placeholder="25.00"/></label><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Enregistrer","Save")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setCreating(false)}>{tr("Retour","Back")}</Button></div></form>:null}
   {result.items.map(row=><div key={row.id} className="grid min-w-0 gap-1 rounded-xl border border-dtsc-border p-2"><p className="font-semibold break-words tabular-nums">{row.amount} {row.currencyCode} · {row.status==="PLANNED"?tr("Planifiée","Planned"):tr("Annulée","Cancelled")}</p><p className="text-xs text-dtsc-muted">{row.periodStart} — {row.periodEnd} · {tr("Échéance","Due")} {row.dueDate}</p><p className="break-all text-xs text-dtsc-muted">{row.reference}{!affiliationId?" · "+row.affiliation.reference:""}</p>{row.cancellationReason?<p className="break-words text-xs">{row.cancellationReason}</p>:null}<Button type="button" variant="outline" aria-expanded={creditsId===row.id} onClick={()=>setCreditsId(v=>v===row.id?null:row.id)}>{tr("Crédits bancaires attribués","Attributed bank credits")}</Button>{creditsId===row.id?<NgoMembershipDueCreditsPanel key={row.id+":"+row.revision} organizationId={organizationId} dueId={row.id} locale={locale}/>:null}{affiliationId&&result.canManage&&row.status==="PLANNED"?<Button type="button" variant="outline" disabled={busy} onClick={()=>{setTarget(row);setCreating(false);setSchedule(false);}}>{tr("Annuler la planification","Cancel plan")}</Button>:null}</div>)}
   {!result.items.length?<p className="text-sm text-dtsc-muted">{tr("Aucune cotisation planifiée dans ce périmètre.","No dues in this scope.")}</p>:null}
   <ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale}/>
   {target&&affiliationId&&result.canManage?<form key={target.id} onSubmit={cancel} className="grid gap-2 rounded-xl border border-dtsc-border p-2"><p className="text-sm">{target.amount} {target.currencyCode} · {target.dueDate}</p><label className="grid gap-1 text-sm">{tr("Motif obligatoire","Required reason")}<Input name="reason" required minLength={3} maxLength={1000}/></label><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Confirmer l’annulation","Confirm cancellation")}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setTarget(null)}>{tr("Retour","Back")}</Button></div></form>:null}
  </>}
 </section>;
}
