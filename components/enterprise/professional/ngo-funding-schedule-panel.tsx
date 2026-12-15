"use client";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { ProfessionalError, ProfessionalLoading, professionalMutation, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { ProfessionalPager } from "@/components/enterprise/professional/professional-pager";
import {NgoInKindReceiptsPanel} from "@/components/enterprise/professional/ngo-in-kind-receipts-panel";
import {NgoBankReturnLinksPanel} from "@/components/enterprise/professional/ngo-bank-return-links-panel";
import { NgoBankCreditLinksPanel } from "@/components/enterprise/professional/ngo-bank-credit-links-panel";
import { NgoProjectFundingAllocationsPanel } from "@/components/enterprise/professional/ngo-project-funding-allocations-panel";
import { toastSuccess, toastError } from "@/lib/client-toast";

type Tranche = { id: string; reference: string; amount: string; dueDate: string; conditionNote: string | null; status: string; cancellationReason: string | null; revision: number };
type Totals = { restrictionType: string | null; restrictionNote: string | null; contractRevision: number; businessDate: string; pastScheduledCount: number; pastScheduledAmount: string; currency: string | null; contractualAmount: string | null; scheduledAmount: string; unscheduledAmount: string | null };
export function NgoFundingSchedulePanel({ organizationId, contractId, locale, onContractChanged }: { organizationId: string; contractId: string; locale: "fr" | "en"; onContractChanged: () => void }) {
  const tr = (fr: string, en: string) => locale === "en" ? en : fr;
  const endpoint = `/api/enterprise/${organizationId}/contracts`;
  const mutationEndpoint = `${endpoint}?${new URLSearchParams({ ngoOperation: "funding-tranches", contractId })}`;
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [pastOnly, setPastOnly] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [creating, setCreating] = useState(false);
  const [showSummary,setShowSummary]=useState(false);
  const [classifying, setClassifying] = useState(false);
  const [restrictionType, setRestrictionType] = useState("RESTRICTED");
  const [restrictionNote, setRestrictionNote] = useState("");
  const [classificationRevision, setClassificationRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Tranche | null>(null);
  const params = useMemo(() => new URLSearchParams({ ngoOperation: "funding-tranches", contractId, page: String(page), status, due: pastOnly ? "PAST" : "" }), [contractId, page, status, pastOnly]);
  const result = useProfessionalCollection<Tranche, Totals>({ endpoint, params, refreshKey });
  function changed() { setRefreshKey(value => value + 1); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busyRef.current) return;
    const form = new FormData(event.currentTarget);
    const payload = { amount: String(form.get("amount") || ""), dueDate: String(form.get("dueDate") || ""), conditionNote: String(form.get("conditionNote") || "").trim() || null };
    const fingerprint = JSON.stringify(payload);
    if (!attempt.current || attempt.current.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() };
    busyRef.current = true; setBusy(true);
    try {
      await professionalMutation(mutationEndpoint, { ...payload, idempotencyKey: attempt.current.key });
      attempt.current = null; setCreating(false); setPage(1); setStatus(""); setPastOnly(false); changed(); toastSuccess(tr("Tranche planifiée.", "Tranche scheduled."));
    } catch (error) { toastError(error instanceof Error ? error.message : tr("Enregistrement impossible.", "Unable to save.")); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function cancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busyRef.current || !cancelTarget) return;
    const form = new FormData(event.currentTarget);
    busyRef.current = true; setBusy(true);
    try {
      await professionalMutation(mutationEndpoint, { trancheId: cancelTarget.id, revision: cancelTarget.revision, reason: String(form.get("reason") || "") }, "PATCH");
      setCancelTarget(null); changed(); toastSuccess(tr("Tranche annulée.", "Tranche cancelled."));
    } catch (error) { toastError(error instanceof Error ? error.message : tr("Annulation impossible.", "Unable to cancel.")); changed(); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function classify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      await professionalMutation(mutationEndpoint, { action: "SET_RESTRICTION", revision: classificationRevision, restrictionType, restrictionNote: restrictionType === "RESTRICTED" ? restrictionNote.trim() : null }, "PATCH");
      setClassifying(false); changed(); onContractChanged(); toastSuccess(tr("Affectation contractuelle enregistrée.", "Contractual restriction saved."));
    } catch (error) { toastError(error instanceof Error ? error.message : tr("Enregistrement impossible.", "Unable to save.")); changed(); }
    finally { busyRef.current = false; setBusy(false); }
  }
  const restrictionLabel = result.extra.restrictionType === "RESTRICTED" ? tr("Affecté", "Restricted") : result.extra.restrictionType === "UNRESTRICTED" ? tr("Non affecté", "Unrestricted") : tr("Non qualifié", "Unclassified");
  const money = (amount: string | null | undefined) => amount == null ? "—" : `${amount} ${result.extra.currency ?? ""}`;
  return <ModuleSection title={tr("Échéancier de financement", "Funding schedule")} description={tr("Planification contractuelle uniquement. Aucun encaissement, solde bancaire, produit ou créance comptable n’est généré.", "Contractual planning only. No receipt, bank balance, revenue or receivable is generated.")}>
    <div className="grid min-w-0 gap-3">
      {!result.loading && !result.error ? <div className="grid gap-2 rounded-xl border border-dtsc-border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{tr("Nature contractuelle du financement", "Contractual funding restriction")} · {restrictionLabel}</p>{result.canWrite ? <Button type="button" variant="outline" disabled={busy} onClick={() => { setRestrictionType(result.extra.restrictionType === "UNRESTRICTED" ? "UNRESTRICTED" : "RESTRICTED"); setRestrictionNote(result.extra.restrictionNote || ""); setClassificationRevision(result.extra.contractRevision); setClassifying(true); }}>{tr("Qualifier", "Classify")}</Button> : null}</div>{result.extra.restrictionNote ? <p className="whitespace-pre-wrap break-words text-sm">{result.extra.restrictionNote}</p> : null}<p className="text-xs text-dtsc-muted">{tr("Qualification déclarative selon la convention, sans solde de fonds, allocation ou comptabilisation. Non qualifié ne signifie pas non affecté.", "Classification from the agreement only, without fund balances, allocations or posting. Unclassified does not mean unrestricted.")}</p>{classifying && result.canWrite ? <form onSubmit={classify} className="grid gap-2"><label className="grid gap-1 text-sm">{tr("Affectation", "Restriction")}<select className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3" value={restrictionType} onChange={event => setRestrictionType(event.target.value)}><option value="RESTRICTED">{tr("Affecté", "Restricted")}</option><option value="UNRESTRICTED">{tr("Non affecté", "Unrestricted")}</option></select></label>{restrictionType === "RESTRICTED" ? <label className="grid gap-1 text-sm">{tr("Restrictions contractuelles (obligatoire)", "Contractual restrictions (required)")}<textarea className="rounded-xl border border-dtsc-border bg-dtsc-surface p-2" required minLength={3} maxLength={4000} value={restrictionNote} onChange={event => setRestrictionNote(event.target.value)} /></label> : null}<div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{tr("Enregistrer", "Save")}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setClassifying(false)}>{tr("Retour", "Back")}</Button></div></form> : null}</div> : null}
      {!result.loading && !result.error ? <div className="grid gap-2 sm:grid-cols-3">{[[tr("Montant contractuel", "Contract amount"), result.extra.contractualAmount],[tr("Total planifié", "Scheduled total"), result.extra.scheduledAmount],[tr("Non planifié", "Unscheduled"), result.extra.unscheduledAmount]].map(([title, value]) => <div key={title} className="min-w-0 rounded-xl border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">{title}</p><p className="break-words font-semibold tabular-nums">{money(value)}</p></div>)}</div> : null}
      {!result.loading && !result.error ? <div className="rounded-xl border border-dtsc-border p-3 text-sm"><p className="font-semibold">{tr("Échéances planifiées dépassées", "Past scheduled dates")} : {result.extra.pastScheduledCount} · {money(result.extra.pastScheduledAmount)}</p><p className="text-xs text-dtsc-muted">{tr("Date métier :", "Business date:")} {result.extra.businessDate} · {tr("Ne prouve pas un impayé : les encaissements ne sont pas encore rapprochés.", "Not evidence of unpaid funding: receipts are not yet reconciled.")}</p></div> : null}
      <div className="flex flex-wrap gap-2"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={pastOnly} onChange={event => { setPastOnly(event.target.checked); if(event.target.checked) setStatus("PLANNED"); setPage(1); }} />{tr("Dates dépassées uniquement", "Past dates only")}</label><select aria-label={tr("Statut des tranches", "Tranche status")} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm" value={status} onChange={event => { setStatus(event.target.value); if(event.target.value !== "PLANNED") setPastOnly(false); setPage(1); }}><option value="">{tr("Tous les statuts", "All statuses")}</option><option value="PLANNED">{tr("Planifiées", "Scheduled")}</option><option value="CANCELLED">{tr("Annulées", "Cancelled")}</option></select>{result.canWrite ? <Button type="button" disabled={busy} onClick={() => setCreating(value => !value)}>{tr("Planifier une tranche", "Schedule tranche")}</Button> : null}</div>
      {creating && result.canWrite ? <form onSubmit={save} className="grid gap-2 rounded-xl border border-dtsc-border p-3 sm:grid-cols-2"><label className="grid gap-1 text-sm">{tr("Montant (obligatoire)", "Amount (required)")} · {result.extra.currency}<Input name="amount" inputMode="decimal" required pattern="(?:0|[1-9][0-9]*)(?:[.][0-9]{1,2})?" placeholder="1000.00" /></label><label className="grid gap-1 text-sm">{tr("Date prévue (obligatoire)", "Due date (required)")}<Input name="dueDate" type="date" required /></label><label className="grid gap-1 text-sm sm:col-span-2">{tr("Conditions de versement", "Disbursement conditions")}<textarea name="conditionNote" maxLength={2000} rows={2} className="rounded-xl border border-dtsc-border bg-dtsc-surface p-2" /></label><div><Button type="submit" disabled={busy}>{busy ? tr("Enregistrement…", "Saving…") : tr("Enregistrer", "Save")}</Button></div></form> : null}
      {result.error ? <ProfessionalError message={result.error} /> : result.loading ? <ProfessionalLoading /> : <div className="grid gap-2">{result.items.map(item => <div key={item.id} className="grid gap-2 rounded-xl border border-dtsc-border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{item.reference} · {money(item.amount)}</p><p className="text-sm text-dtsc-muted">{item.dueDate.slice(0, 10)} · {item.status === "PLANNED" ? tr("Planifiée", "Scheduled") : tr("Annulée", "Cancelled")}</p></div>{result.canManage && item.status === "PLANNED" ? <Button type="button" variant="outline" disabled={busy} onClick={() => setCancelTarget(item)}>{tr("Annuler", "Cancel")}</Button> : null}</div>{item.conditionNote ? <p className="whitespace-pre-wrap break-words text-sm">{item.conditionNote}</p> : null}{item.cancellationReason ? <p className="break-words text-sm text-dtsc-muted">{item.cancellationReason}</p> : null}{cancelTarget?.id === item.id ? <form onSubmit={cancel} className="grid gap-2"><label className="grid gap-1 text-sm">{tr("Motif obligatoire", "Required reason")}<Input name="reason" required minLength={3} maxLength={1000} /></label><div className="flex flex-wrap gap-2"><Button type="submit" variant="destructive" disabled={busy}>{tr("Confirmer l’annulation", "Confirm cancellation")}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setCancelTarget(null)}>{tr("Retour", "Back")}</Button></div></form> : null}</div>)}{!result.items.length ? <p className="text-sm text-dtsc-muted">{tr("Aucune tranche.", "No tranches.")}</p> : null}</div>}
      <ProfessionalPager pagination={result.pagination} onPageChange={setPage} locale={locale} />
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
        <Button type="button" variant="outline" aria-expanded={showSummary} onClick={()=>setShowSummary(v=>!v)}>{showSummary?tr("Masquer la synthèse","Hide summary"):tr("Synthèse financière de la convention","Funding agreement summary")}</Button>
        {showSummary?<FundingSummary key={contractId} organizationId={organizationId} contractId={contractId} locale={locale} parentRefresh={refreshKey}/>:null}
      </div>
      <NgoBankCreditLinksPanel organizationId={organizationId} contractId={contractId} locale={locale} />
      <NgoBankReturnLinksPanel organizationId={organizationId} contractId={contractId} locale={locale} />
      <NgoInKindReceiptsPanel organizationId={organizationId} contractId={contractId} locale={locale} />
      <NgoProjectFundingAllocationsPanel organizationId={organizationId} contractId={contractId} locale={locale} refreshKey={refreshKey} />
    </div>
  </ModuleSection>;
}

type FundingSummaryRow={verifiedCoverage:{status:"COMPARABLE"|"REVIEW_REQUIRED";netVerified:string|null;contractNotCovered:string|null;scheduledNotCovered:string|null};expenseMetrics:{totalCount:number;anomalyCount:number;otherCurrencyCount:number;attributedAmount:string|null;consistentAmount:string|null;disputedAmount:string|null;notAttributedAmount:string|null}|null;currency:string|null;restrictionType:string|null;contractualAmount:string|null;scheduledAmount:string;unscheduledAmount:string|null;projectAllocatedAmount:string;projectUnallocatedAmount:string|null;budgetAllocatedAmount:string;projectNotAssignedToLines:string;bankAnomalyCount:number;bankOverAttributed:boolean;bankLinkedAmount:string|null;bankMatchedAmount:string|null;bankNotMarkedMatchedAmount:string|null;contractNotAttributedAmount:string|null};
function FundingSummary({organizationId,contractId,locale,parentRefresh}:{organizationId:string;contractId:string;locale:"fr"|"en";parentRefresh:number}){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const [refresh,setRefresh]=useState(0),[exporting,setExporting]=useState(false);
  const params=useMemo(()=>new URLSearchParams({ngoOperation:"funding-tranches",contractId,view:"funding-summary"}),[contractId]);
  async function exportCsv(){
    if(exporting)return;setExporting(true);
    try{const response=await fetch(`/api/enterprise/${organizationId}/contracts?`+new URLSearchParams({ngoOperation:"funding-tranches",contractId,view:"funding-summary",format:"csv",locale}),{cache:"no-store"});
      if(!response.ok||!response.headers.get("content-type")?.includes("text/csv"))throw new Error(tr("Export indisponible.","Export unavailable."));
      const url=URL.createObjectURL(await response.blob());try{const link=document.createElement("a");link.href=url;link.download="dtsc-funding-summary.csv";document.body.appendChild(link);link.click();link.remove();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
    }catch(error){toastError(error instanceof Error?error.message:tr("Export impossible.","Unable to export."));}finally{setExporting(false);}
  }
  const result=useProfessionalCollection<FundingSummaryRow>({endpoint:`/api/enterprise/${organizationId}/contracts`,params,refreshKey:refresh+parentRefresh});
  const row=result.items[0];
  const groups=row?[
    {title:tr("Convention et échéances","Agreement and schedule"),entries:[[tr("Montant contractuel","Contract amount"),row.contractualAmount],[tr("Planifié","Scheduled"),row.scheduledAmount],[tr("Non planifié","Unscheduled"),row.unscheduledAmount]]},
    {title:tr("Ventilations prévisionnelles","Planned allocations"),entries:[[tr("Aux projets","To projects"),row.projectAllocatedAmount],[tr("Non ventilé aux projets","Not allocated to projects"),row.projectUnallocatedAmount],[tr("Aux lignes budgétaires","To budget lines"),row.budgetAllocatedAmount],[tr("Enveloppes projets non ventilées aux lignes","Project envelopes not allocated to lines"),row.projectNotAssignedToLines]]},
    {title:tr("Attributions bancaires","Bank attributions"),entries:[[tr("Crédits attribués","Attributed credits"),row.bankLinkedAmount],[tr("Signalés rapprochés","Marked reconciled"),row.bankMatchedAmount],[tr("Non signalés rapprochés","Not marked reconciled"),row.bankNotMarkedMatchedAmount],[tr("Montant contractuel non attribué","Contract amount not attributed"),row.contractNotAttributedAmount]]},
    {title:tr("Couverture vérifiée — convention entière","Verified coverage — whole agreement"),entries:[[tr("Net vérifié","Verified net"),row.verifiedCoverage?.netVerified],[tr("Montant contractuel non couvert","Contract amount not covered"),row.verifiedCoverage?.contractNotCovered],[tr("Planification non couverte","Scheduled amount not covered"),row.verifiedCoverage?.scheduledNotCovered]]},
    ...(row.expenseMetrics?[{title:tr("Imputations analytiques","Analytical attributions"),entries:[[tr("Dépenses imputées (snapshot)","Attributed expenses (snapshot)"),row.expenseMetrics.attributedAmount],[tr("Concordantes avec la source","Matching source"),row.expenseMetrics.consistentAmount],[tr("À vérifier","To review"),row.expenseMetrics.disputedAmount],[tr("Ventilation non imputée","Allocation not attributed"),row.expenseMetrics.notAttributedAmount]]}]:[]),
  ]:[];
  return <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border border-dtsc-border p-3">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">{tr("Synthèse de la convention","Agreement summary")}</h4><Button type="button" variant="outline" disabled={result.loading} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser","Refresh")}</Button>{row&&!result.loading&&!result.error?<Button type="button" variant="outline" disabled={exporting} onClick={()=>void exportCsv()}>{exporting?tr("Export…","Exporting…"):tr("Exporter CSV","Export CSV")}</Button>:null}</div>
    <p className="text-xs text-dtsc-muted">{tr("Lecture consolidée en une seule devise. Actualisez après une modification des ventilations ou des attributions bancaires. Les dimensions ne s’additionnent pas : aucun solde disponible, montant acquis à recevoir ou produit comptable n’est calculé.","Consolidated read in one currency. Refresh after changing allocations or bank attributions. Do not add dimensions together: no available balance, accrued receivable or accounting revenue is calculated.")}</p>
    {result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:row?<><p className="text-sm">{row.currency??"—"} · {row.restrictionType==="RESTRICTED"?tr("Affecté","Restricted"):row.restrictionType==="UNRESTRICTED"?tr("Non affecté","Unrestricted"):tr("Non qualifié","Unclassified")}</p>{row.bankAnomalyCount>0||row.bankOverAttributed?<p role="alert" className="text-sm text-amber-600 dark:text-amber-400">{tr("Crédits bancaires incohérents : montants bancaires indisponibles.","Inconsistent bank credits: bank amounts unavailable.")} ({row.bankAnomalyCount}){row.bankOverAttributed?" · "+tr("Plafond contractuel dépassé","Contractual ceiling exceeded"):""}</p>:null}<p className="text-xs text-dtsc-muted">{tr("Comparaison globale uniquement : aucune tranche n’est déclarée payée.","Whole-agreement comparison only: no tranche is marked paid.")}</p>{row.verifiedCoverage?.status==="REVIEW_REQUIRED"?<p role="status" className="text-xs text-amber-600 dark:text-amber-400">{tr("Couverture indisponible : rapprochez toutes les preuves et vérifiez le plafond.","Coverage unavailable: reconcile all evidence and check the ceiling.")}</p>:null}{row.expenseMetrics?<div className="grid gap-1 rounded-xl border border-dtsc-border p-2"><p className="text-sm font-medium">{tr("Imputations actives","Active attributions")} : {row.expenseMetrics.totalCount} · {tr("Anomalies","Anomalies")} : {row.expenseMetrics.anomalyCount}</p>{row.expenseMetrics.otherCurrencyCount>0?<p className="text-sm">{tr("Devises divergentes : montants indisponibles.","Mismatched currencies: amounts unavailable.")}</p>:null}<p className="text-xs text-dtsc-muted">{tr("Concordance technique des sources uniquement. Ni éligibilité certifiée par le bailleur ni décaissement.","Technical source consistency only. Neither donor-certified eligibility nor disbursement.")}</p></div>:null}{groups.map(group=><div key={group.title} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2"><p className="font-medium">{group.title}</p><div className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-3">{group.entries.map(([label,value])=><div key={label} className="min-w-0 rounded-xl border border-dtsc-border p-2"><p className="break-words text-xs text-dtsc-muted">{label}</p><p className="break-words font-semibold tabular-nums">{value==null?"—":value+" "+(row.currency??"")}</p></div>)}</div></div>)}</>:<p className="text-sm text-dtsc-muted">{tr("Aucune synthèse disponible.","No summary available.")}</p>}
  </section>;
}
