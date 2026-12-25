"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, CheckCircle2, ChevronRight, Eye, Pencil, Send, ShieldCheck, Undo2, XCircle } from "lucide-react";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import { LedgerLines } from "@/components/enterprise/professional/accounting-registers";
import { ledgerAmount, type JournalEntry } from "@/components/enterprise/professional/accounting-shared";
import { financeDate, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceDecisionDialog, FinanceRecordDialog, FinanceRefusalNote, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { ProfessionalError, ProfessionalLoading } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Input } from "@/components/ui/input";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { StatusBadge } from "@/components/workspace/status-badge";
import { formatAccountingNarrative } from "@/lib/enterprise/accounting/narrative-i18n";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Trace = { entry?: JournalEntry; sourceLink?: { labelFr: string; labelEn: string; href: string } | null };
type Step = "SUBMIT" | "APPROVE" | "REJECT" | "POST" | "REVERSE" | "CANCEL";
const NEXT_STEPS = ["SUBMIT", "APPROVE", "POST", "EDIT"];
const REVERSE_BLOCKS: Record<string, EnterpriseFinanceKey> = { JOURNAL_ENTRY_SELF_REVERSAL_FORBIDDEN: "reverseBySomeoneElse", CASH_VARIANCE_REVIEW_REQUIRED: "reverseFromCashSession" };
const DONE: Record<Step, EnterpriseFinanceKey> = { SUBMIT: "entrySubmitted", APPROVE: "entryApproved", REJECT: "entryRefused", POST: "entryPosted", REVERSE: "entryReversed", CANCEL: "entryCancelled" };

export async function fetchEntryTrace(organizationId: string, entryId: string): Promise<Trace> {
  const response = await fetch(`/api/enterprise/${organizationId}/accounting-query?view=entry-trace&entryId=${encodeURIComponent(entryId)}`, { cache: "no-store" });
  const body = await response.json().catch(() => ({})) as Trace & { message?: string; error?: string };
  if (!response.ok) throw Object.assign(new Error(body.message || body.error || "ENTRY_TRACE_FAILED"), { code: body.error, status: response.status });
  return body;
}

/** One journal entry: its lines, where it comes from, who handled it, and the only next step this person can take. */
export function useJournalEntryRecord({ organizationId, locale, rawLocale, onChanged, onEdit, onClosed }: {
  organizationId: string; locale: FinanceLocale; rawLocale?: string | null; onChanged: (message: string) => void; onEdit: (entry: JournalEntry) => void; onClosed?: () => void;
}) {
  const t = useCallback((key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key), [locale]);
  const { context } = useEnterpriseBusinessContext(organizationId);
  const [entryId, setEntryId] = useState<string | null>(null);
  const [trace, setTrace] = useState<Trace | null>(null);
  const [traceError, setTraceError] = useState("");
  const [decision, setDecision] = useState<FinanceDecision | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setTrace(null); setTraceError("");
    if (!entryId) return;
    let active = true;
    fetchEntryTrace(organizationId, entryId).then((body) => { if (active) setTrace(body); })
      .catch((failure) => { if (active) setTraceError(safeFinanceError(failure, t("entryOpenFailed"), locale)); });
    return () => { active = false; };
  }, [entryId, locale, organizationId, t]);

  const close = () => { setEntryId(null); setError(""); onClosed?.(); };

  const run = useCallback(async (entry: JournalEntry, step: Step, form: FormData) => {
    setBusy(true); setError("");
    const reason = String(form.get("reason") || "").trim() || undefined;
    try {
      const base = `/api/enterprise/${organizationId}/journal-entries/${entry.id}`;
      if (step === "REVERSE") await financeMutation(`${base}/reverse`, { reason, accountingDate: String(form.get("accountingDate") || "") }, "POST");
      else await financeMutation(`${base}/transition`, { action: step, revision: entry.revision, ...(step === "SUBMIT" ? { approverUserId: String(form.get("approverUserId") || "") } : { reason }) }, "POST");
      setDecision(null); setEntryId(null); onClosed?.(); onChanged(t(DONE[step]));
    } catch (failure) { setError(safeFinanceError(failure, t("accountingActionFailed"), locale)); }
    finally { setBusy(false); }
  }, [locale, onChanged, onClosed, organizationId, t]);

  const actionsFor = (entry: JournalEntry): BusinessContextAction[] => {
    const name = String(entry.number || entry.reference || "");
    const summary = [formatAccountingNarrative(entry.description, locale), ledgerAmount(entry.totalDebit, entry.functionalCurrencyCode, locale)].filter(Boolean).join(" · ");
    const ask = (step: Step, title: EnterpriseFinanceKey, consequence: EnterpriseFinanceKey, more: Partial<FinanceDecision> = {}) => () => {
      setError("");
      setDecision({ title: `${t(title)} · ${name}`, description: summary, confirmLabel: t(title), consequence: t(consequence), submit: (form) => run(entry, step, form), ...more });
    };
    const can = entry.capabilities || {};
    return [
      { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => setEntryId(entry.id) },
      ...(can.canSubmit ? [{ id: "SUBMIT", label: t("actionSubmit"), icon: Send, onSelect: ask("SUBMIT", "actionSubmit", "entrySubmitHelp", { approver: "FINANCE_ACCOUNTING" }) }] : []),
      ...(can.canApprove ? [{ id: "APPROVE", label: t("actionApprove"), icon: CheckCircle2, onSelect: ask("APPROVE", "actionApprove", "entryApproveHelp", { reason: "optional" }) }] : []),
      ...(can.canPost ? [{ id: "POST", label: t("post"), icon: ShieldCheck, onSelect: ask("POST", "post", "entryPostHelp") }] : []),
      ...(can.canEdit ? [{ id: "EDIT", label: t("editEntry"), icon: Pencil, onSelect: () => onEdit(entry) }] : []),
      ...(can.canReject ? [{ id: "REJECT", label: t("actionReject"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: ask("REJECT", "actionReject", "entryRejectHelp", { reason: "required", destructive: true }) }] : []),
      ...(can.canCancel ? [{ id: "CANCEL", label: t("cancelEntry"), icon: Ban, destructive: true, separatorBefore: true, onSelect: ask("CANCEL", "cancelEntry", "entryCancelHelp", { reason: "required", destructive: true }) }] : []),
      ...(can.canReverse ? [{ id: "REVERSE", label: t("actionReverse"), icon: Undo2, destructive: true, separatorBefore: true, onSelect: ask("REVERSE", "actionReverse", "entryReverseHelp", {
        reason: "required", reasonMin: 8, destructive: true,
        fields: <Field label={t("reversalDate")}><Input name="accountingDate" type="date" required defaultValue={context?.businessDate || ""} /></Field>,
      }) }] : []),
    ];
  };

  const entry = trace?.entry;
  const actions = entry ? actionsFor(entry).filter((action) => action.id !== "open") : [];
  const refusedByRule = entry?.capabilities?.reverseBlockReason ? REVERSE_BLOCKS[entry.capabilities.reverseBlockReason] : undefined;
  const people = useMemo(() => entry ? [
    entry.preparedByName ? { label: t("preparedBy"), value: entry.preparedByName } : null,
    entry.approvedByName ? { label: t("approvedBy"), value: entry.approvedByName } : null,
    entry.postedByName ? { label: t("postedBy"), value: entry.postedByName } : null,
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact)) : [], [entry, t]);

  const dialogs = <>
    <FinanceRecordDialog wide open={Boolean(entryId)} locale={locale} title={entry ? String(entry.number || entry.reference || t("journalEntry")) : t("journalEntry")} description={entry ? formatAccountingNarrative(entry.description, locale) : undefined}
      actions={actions} next={NEXT_STEPS.find((id) => actions.some((action) => action.id === id))} busy={busy} error="" onClose={close}>
      {traceError ? <ProfessionalError message={traceError} notify={false} /> : !entry ? <ProfessionalLoading /> : <>
        <RegisterStanding inRecord amount={ledgerAmount(entry.totalDebit, entry.functionalCurrencyCode, locale)}>
          {entry.capabilities?.canApprove ? <StatusBadge tone="warning">{t("decisionRequired")}</StatusBadge> : <StatusBadge tone={financeStatusTone(entry.status)}>{financeStatusLabel(entry.status, locale)}</StatusBadge>}
        </RegisterStanding>
        <FinanceRefusalNote locale={locale} refusal={entry.refusal} />
        {entry.pendingApproverName && !entry.capabilities?.canApprove ? <p className="text-body text-dtsc-muted">{t("waitingFor")} {entry.pendingApproverName}</p> : null}
        <LedgerLines rows={entry.lines || []} locale={locale} currencyCode={entry.functionalCurrencyCode} />
        <RecordFacts facts={[
          { label: t("accountingDate"), value: financeDate(entry.accountingDate, locale) },
          ...(entry.documentDate ? [{ label: t("documentDate"), value: financeDate(entry.documentDate, locale) }] : []),
          { label: t("journal"), value: [entry.journal?.code, locale === "en" ? entry.journal?.nameEn : entry.journal?.nameFr].filter(Boolean).join(" · ") || "—" },
          { label: t("period"), value: entry.fiscalPeriod?.code || "—" },
          ...(entry.number && entry.reference ? [{ label: t("reference"), value: entry.reference }] : []),
          ...(trace?.sourceLink ? [{ label: t("entryOrigin"), value: <Link href={trace.sourceLink.href} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">{locale === "en" ? trace.sourceLink.labelEn : trace.sourceLink.labelFr}<ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" /></Link> }] : []),
          ...people,
        ]} />
        {refusedByRule ? <p className="text-meta text-dtsc-muted">{t(refusedByRule)}</p> : null}
      </>}
    </FinanceRecordDialog>
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} rawLocale={rawLocale} busy={busy} error={error} onClose={() => { if (!busy) { setDecision(null); setError(""); } }} />
  </>;
  return { open: (id: string) => { setError(""); setEntryId(id); }, actionsFor, dialogs };
}
