"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { BookCheck, CheckCircle2, Eye, LockKeyhole, Plus, RotateCcw, Send, Unlock, XCircle } from "lucide-react";
import { FinanceAccountingReferenceSelect } from "@/components/enterprise/core-v2/finance-accounting-reference-select";
import type { FinanceWorkspaceProps } from "@/components/enterprise/professional/enterprise-finance-advanced-workspace";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceDecisionDialog, FinanceFormDialog, FinanceRecordDialog, FinanceRefusalNote, FinanceRegister, HeaderActionLabel, useFinanceLink, useFinanceRegister, useFinanceSaver, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalHelp } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { fetchOperationalFinanceRecord, useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { Button } from "@/components/ui/button";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Close = FinanceRecord & {
  fiscalPeriodId?: string;
  fiscalPeriod?: { id?: string; code?: string; label?: string | null; status?: string; startDate?: string; endDate?: string; fiscalYear?: { code?: string } | null } | null;
  blockersJson?: Record<string, number> | null;
  requestedByName?: string | null;
  pendingApproverName?: string | null;
  refusal?: { reason: string } | null;
  approvedAt?: string | null; closedAt?: string | null; reopenedAt?: string | null; reopenReason?: string | null;
  capabilities?: { canSubmit?: boolean; canApprove?: boolean; canReject?: boolean; canClose?: boolean; canReopen?: boolean; canPrepare?: boolean };
};
const STATUSES = ["DRAFT", "BLOCKED", "PENDING_APPROVAL", "APPROVED", "CLOSED", "REJECTED", "REOPENED"];
const NEXT_STEPS = ["SUBMIT", "APPROVE", "CLOSE", "PREPARE"];
/** Each blocker, with the screen that settles it. */
const BLOCKERS: Array<{ key: string; label: EnterpriseFinanceKey; href: string }> = [
  { key: "unbalancedPostedEntries", label: "unbalancedPostedEntries", href: "/enterprise-modules/FINANCE_ACCOUNTING?tab=entries" },
  { key: "criticalJournalDrafts", label: "criticalJournalDrafts", href: "/enterprise-modules/FINANCE_ACCOUNTING?tab=entries" },
  { key: "failedPostingBatches", label: "failedPostingBatches", href: "/enterprise-modules/FINANCE_ACCOUNTING?tab=anomalies" },
  { key: "openCashSessions", label: "openCashSessions", href: "/enterprise-modules/FINANCE_CASH?tab=open" },
  { key: "pendingReconciliations", label: "pendingReconciliations", href: "/enterprise-modules/FINANCE_RECONCILIATION" },
  { key: "unreconciledTreasuryTransactions", label: "unreconciledTreasuryTransactions", href: "/enterprise-modules/FINANCE_RECONCILIATION" },
  { key: "nonFinalSalesInvoices", label: "nonFinalSalesInvoices", href: "/enterprise-modules/FINANCE_RECEIVABLES" },
  { key: "nonFinalSupplierInvoices", label: "nonFinalSupplierInvoices", href: "/enterprise-modules/FINANCE_PAYABLES" },
  { key: "approvedPayrollRuns", label: "approvedPayrollRuns", href: "/enterprise-modules/PAYROLL_OPERATIONS?view=TO_POST" },
  { key: "unresolvedClearingAccounts", label: "unresolvedClearingAccounts", href: "/enterprise-modules/FINANCE_ACCOUNTING?tab=trial" },
];
const blockersOf = (close: Close) => ["CLOSED", "REOPENED", "REJECTED"].includes(String(close.status)) ? [] : BLOCKERS.map((blocker) => ({ ...blocker, count: Number(close.blockersJson?.[blocker.key] || 0) })).filter((blocker) => blocker.count > 0);

/** Closing a period: what still blocks it, who decides, and the only next step this person can take. */
export function EnterpriseFinanceCloseWorkspace({ organizationId, organizationName, definition, locale: rawLocale, canCreate, canApprove, canManage }: FinanceWorkspaceProps) {
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const register = useFinanceRegister();
  const { view } = register;
  const { busy, error, setError, save } = useFinanceSaver(locale);
  const [detail, setDetail] = useState<Close | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [decision, setDecision] = useState<FinanceDecision | null>(null);

  const endpoint = `/api/enterprise/${organizationId}/financial-close`;
  const scope = view === "TO_DECIDE" ? view : "";
  const status = scope ? "" : view;
  const filters = useMemo(() => ({ scope, dateFrom: register.from, dateTo: register.to }), [scope, register.from, register.to]);
  const collection = useOperationalFinanceCollection<Close>({ endpoint, page: register.page, search: register.search, status, filters, refreshKey: register.refreshKey });
  const missing = professionalErpT(locale, "common.recordUnavailable");
  const clearLink = useFinanceLink<Close>({ params: ["close", "closeId"], entityType: "EnterpriseFinancialClose", soleKind: true, load: (id) => fetchOperationalFinanceRecord<Close>(endpoint, id), onFound: setDetail, onMissing: (cause) => setError(cause ? safeFinanceError(cause, missing, locale) : missing) });
  const closeDetail = () => { setDetail(null); clearLink(); };

  const nameOf = (item: Close) => item.fiscalPeriod?.label || item.fiscalPeriod?.code || t("period");
  const done = (message: EnterpriseFinanceKey) => { setDecision(null); setPreparing(false); closeDetail(); register.refresh(); return t(message); };
  const transition = (item: Close, action: "SUBMIT" | "APPROVE" | "REJECT" | "CLOSE" | "REOPEN", success: EnterpriseFinanceKey) => (form: FormData) => save(
    () => financeMutation(`${endpoint}/${item.id}/transition`, { action, revision: item.revision, ...(action === "SUBMIT" ? { approverUserId: String(form.get("approverUserId") || "") } : { reason: String(form.get("reason") || "") || undefined }) }) as Promise<{ close?: { status?: string } }>,
    // The server checks the period again at each step: it may find something new to settle.
    (result) => done(result?.close?.status === "BLOCKED" ? "closeStillBlocked" : success), t("accountingActionFailed"));
  const prepare = (fiscalPeriodId: string) => save(() => financeMutation(endpoint, { fiscalPeriodId }), () => done("closePrepared"), t("accountingActionFailed"));

  const actionsFor = (item: Close): BusinessContextAction[] => {
    const can = item.capabilities || {};
    const ask = (next: FinanceDecision) => () => { setError(""); setDecision(next); };
    const count = blockersOf(item).length;
    return [
      { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => { setError(""); setDetail(item); } },
      ...(can.canSubmit ? [{ id: "SUBMIT", label: t(item.status === "BLOCKED" || count ? "recheckAndSubmit" : "actionSubmit"), icon: item.status === "BLOCKED" ? RotateCcw : Send, onSelect: ask({ title: `${t("submitClose")} · ${nameOf(item)}`, confirmLabel: t("actionSubmit"), consequence: t("closeSubmitHelp"), approver: "FINANCE_CLOSE", submit: transition(item, "SUBMIT", "closeSubmitted") }) }] : []),
      ...(can.canApprove ? [{ id: "APPROVE", label: t("actionApprove"), icon: CheckCircle2, onSelect: ask({ title: `${t("approveClose")} · ${nameOf(item)}`, confirmLabel: t("actionApprove"), consequence: t("closeApproveHelp"), reason: "optional", submit: transition(item, "APPROVE", "closeApproved") }) }] : []),
      ...(can.canClose ? [{ id: "CLOSE", label: t("closePeriod"), icon: LockKeyhole, onSelect: ask({ title: `${t("closePeriod")} · ${nameOf(item)}`, confirmLabel: t("closePeriod"), consequence: t("closePeriodHelp"), submit: transition(item, "CLOSE", "periodClosed") }) }] : []),
      ...(can.canPrepare ? [{ id: "PREPARE", label: t("prepareAgain"), icon: RotateCcw, onSelect: () => { void prepare(String(item.fiscalPeriodId || item.fiscalPeriod?.id || "")); } }] : []),
      ...(can.canReject ? [{ id: "REJECT", label: t("actionReject"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: ask({ title: `${t("actionReject")} · ${nameOf(item)}`, confirmLabel: t("actionReject"), consequence: t("closeRejectHelp"), reason: "required", destructive: true, submit: transition(item, "REJECT", "closeRefused") }) }] : []),
      ...(can.canReopen ? [{ id: "REOPEN", label: t("reopenPeriod"), icon: Unlock, destructive: true, separatorBefore: true, onSelect: ask({ title: `${t("reopenPeriod")} · ${nameOf(item)}`, confirmLabel: t("reopenPeriod"), consequence: t("reopenPeriodHelp"), reason: "required", reasonMin: 8, destructive: true, submit: transition(item, "REOPEN", "periodReopened") }) }] : []),
    ];
  };

  const viewName = (value: string) => value === "TO_DECIDE" ? t("toApprove") : value === "APPROVED" ? t("toCloseView") : value === "BLOCKED" ? t("blockedView") : financeStatusLabel(value, locale);
  const standing = (item: Close, inRecord = false) => <RegisterStanding inRecord={inRecord}>{item.capabilities?.canApprove ? <StatusBadge tone="warning">{t("decisionRequired")}</StatusBadge> : <StatusBadge tone={item.status === "BLOCKED" ? "danger" : financeStatusTone(item.status)}>{financeStatusLabel(item.status, locale)}</StatusBadge>}</RegisterStanding>;
  const waitingFor = (item: Close) => item.pendingApproverName && !item.capabilities?.canApprove ? `${t("waitingFor")} ${item.pendingApproverName}` : "";
  const dates = (item: Close) => item.fiscalPeriod?.startDate ? `${financeDate(item.fiscalPeriod.startDate, locale)} → ${financeDate(item.fiscalPeriod.endDate, locale)}` : "";
  const toSettle = (item: Close) => { const count = blockersOf(item).length; return count ? `${count} ${t(count === 1 ? "pointToSettle" : "pointsToSettle")}` : ""; };
  const columns: FinanceExportColumn[] = [
    { key: "period", labelFr: "Période", labelEn: "Period", get: (row) => nameOf(row as Close) },
    { key: "start", labelFr: "Début", labelEn: "Start", get: (row) => financeDate((row as Close).fiscalPeriod?.startDate, locale) },
    { key: "end", labelFr: "Fin", labelEn: "End", get: (row) => financeDate((row as Close).fiscalPeriod?.endDate, locale) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(String(row.status || ""), locale) },
    { key: "blockers", labelFr: "Points à régler", labelEn: "Points to settle", get: (row) => String(blockersOf(row as Close).length) },
    { key: "preparedBy", labelFr: "Préparée par", labelEn: "Prepared by", get: (row) => String(row.requestedByName || "") },
    { key: "closedAt", labelFr: "Clôturée le", labelEn: "Closed on", get: (row) => row.closedAt ? financeDate(row.closedAt, locale) : "" },
  ];
  const title = locale === "en" ? definition.labelEn : definition.labelFr;
  const detailActions = detail ? actionsFor(detail).filter((action) => action.id !== "open") : [];
  const blockers = detail ? blockersOf(detail) : [];

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title}
      secondaryActions={<Button asChild variant="outline"><Link href="/enterprise-modules/FINANCE_CLOSE/operations"><BookCheck aria-hidden="true" />{t("closingOperationsShort")}</Link></Button>}
      primaryAction={canCreate ? <Button className="min-w-11" aria-label={t("prepareClose")} disabled={busy} onClick={() => { setError(""); setPreparing(true); }}><Plus aria-hidden="true" /><HeaderActionLabel label={t("prepareClose")} /></Button> : undefined} />
    {error && !(detail || preparing || decision) ? <ProfessionalError message={error} notify={false} /> : null}

    <FinanceRegister<Close> id="finance-close-register" locale={locale} organizationName={organizationName} title={title} searchLabel={t("searchPeriods")}
      endpoint={endpoint} columns={columns} register={register} collection={collection} query={{ ...filters, status }}
      quickViews={[...(canApprove ? ["TO_DECIDE"] : []), ...(canManage ? ["APPROVED"] : []), "BLOCKED", "DRAFT"]} statuses={STATUSES} viewName={viewName} periodName={t("preparedPeriod")}
      empty={{ title: t("noCloseYet"), help: t("noCloseYetHelp") }} nameOf={nameOf} actionsFor={actionsFor} onOpen={(item) => { setError(""); setDetail(item); }}
      row={(item) => ({ title: nameOf(item), status: standing(item), meta: [dates(item), item.requestedByName].filter(Boolean).join(" · "), description: [toSettle(item), waitingFor(item)].filter(Boolean).join(" · ") || undefined })} />
    <ProfessionalHelp moduleCode="FINANCE_CLOSE" />

    <FinanceFormDialog open={preparing} locale={locale} title={t("prepareClose")} formId="finance-close-prepare" submitLabel={t("prepare")} busy={busy} error={error} editor={false} className="max-w-xl" onClose={() => setPreparing(false)}
      onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void prepare(String(new FormData(event.currentTarget).get("fiscalPeriodId") || "")); }}>
      <p className="text-meta text-dtsc-muted">{t("prepareCloseHelp")}</p>
      <div className="grid min-w-0 gap-1.5"><span className="text-meta font-medium text-dtsc-ink">{t("period")} <span aria-hidden="true">*</span></span>
        <FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_CLOSE" kind="fiscal-period" name="fiscalPeriodId" label={t("period")} locale={rawLocale} status="OPEN" required disabled={busy} /></div>
    </FinanceFormDialog>

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail ? nameOf(detail) : ""} description={detail ? dates(detail) : undefined} actions={detailActions} next={NEXT_STEPS.find((id) => detailActions.some((action) => action.id === id))} busy={busy} error={error} onClose={closeDetail}>
      {detail ? <>
        {standing(detail, true)}
        <FinanceRefusalNote locale={locale} refusal={detail.refusal} />
        {waitingFor(detail) ? <p className="text-body text-dtsc-muted">{waitingFor(detail)}</p> : null}
        {["CLOSED", "REOPENED", "REJECTED"].includes(String(detail.status)) ? null : blockers.length ? <section aria-label={t("blockersToResolve")} className="min-w-0">
          <h3 className="text-heading text-dtsc-ink">{t("blockersToResolve")}</h3>
          <ul className="mt-2 divide-y divide-dtsc-border border-y border-dtsc-border">{blockers.map((blocker) => <li key={blocker.key}>
            <Link href={blocker.href} className="flex min-h-11 min-w-0 items-center justify-between gap-3 py-2 text-body text-dtsc-ink hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><span className="min-w-0 break-words underline decoration-dtsc-border underline-offset-4">{t(blocker.label)}</span><StatusBadge tone="danger">{blocker.count.toLocaleString(locale)}</StatusBadge></Link>
          </li>)}</ul>
          <p className="mt-2 text-meta text-dtsc-muted">{t("blockersRecheckedHelp")}</p>
        </section> : <p className="rounded-control bg-dtsc-success-soft px-3 py-2 text-body text-dtsc-success">{t("noBlockerDetected")}</p>}
        <RecordFacts facts={[
          ...(detail.requestedByName ? [{ label: t("preparedBy"), value: detail.requestedByName }] : []),
          ...(detail.approvedAt ? [{ label: t("approvedOn"), value: financeDate(detail.approvedAt, locale) }] : []),
          ...(detail.closedAt ? [{ label: t("closedOn"), value: financeDate(detail.closedAt, locale) }] : []),
          ...(detail.reopenedAt ? [{ label: t("reopenedOn"), value: financeDate(detail.reopenedAt, locale) }] : []),
          ...(detail.reopenReason ? [{ label: t("reopenReason"), value: detail.reopenReason }] : []),
        ]} />
      </> : null}
    </FinanceRecordDialog>
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} rawLocale={rawLocale} busy={busy} error={error} onClose={() => { if (!busy) setDecision(null); }} />
  </ModuleWorkspace>;
}
