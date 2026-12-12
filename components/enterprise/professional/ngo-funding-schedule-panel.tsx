"use client";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { ProfessionalError, ProfessionalLoading, professionalMutation, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { ProfessionalPager } from "@/components/enterprise/professional/professional-pager";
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
      <NgoBankCreditLinksPanel organizationId={organizationId} contractId={contractId} locale={locale} />
      <NgoProjectFundingAllocationsPanel organizationId={organizationId} contractId={contractId} locale={locale} refreshKey={refreshKey} />
    </div>
  </ModuleSection>;
}
