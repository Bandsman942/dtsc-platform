"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Eye, LockKeyhole, Plus, RotateCcw, ShieldCheck, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceReferenceSelect } from "@/components/enterprise/core-v2/finance-reference-select";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import { CashHandoverPanel } from "@/components/enterprise/professional/cash-handover-panel";
import { CashPhysicalCountFields, cashCountsFromForm } from "@/components/enterprise/professional/cash-physical-count-fields";
import { FinanceAmountsDialog } from "@/components/enterprise/professional/finance-amounts-dialog";
import { FinanceCriticalStepUpFields, performFinanceCriticalStepUp } from "@/components/enterprise/professional/finance-critical-step-up";
import { formatAnalyticsAmount, type FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeMoney, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { FinanceCollaboration, financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FINANCE_TEXTAREA, FinanceFormDialog, FinanceRecordDialog, FinanceRefusalNote, FinanceRegister, useFinanceLink, useFinanceRegister } from "@/components/enterprise/professional/finance-register";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { fetchOperationalFinanceRecord, useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";
import { inventoryQuantityExportValue as exactDecimalExportValue } from "@/lib/enterprise/inventory/quantity-display";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type CashSession = FinanceRecord & {
  number: string;
  financialAccountId: string;
  financialAccount?: { id: string; code: string; name: string; currencyCode: string };
  siteName?: string | null;
  openingAmount: string | number;
  inboundAmount?: string | null;
  outboundAmount?: string | null;
  expectedCurrentAmount?: string | null;
  theoreticalClosingAmount?: string | number | null;
  countedClosingAmount?: string | number | null;
  discrepancyAmount?: string | number | null;
  varianceQualificationPending?: boolean;
  varianceReviews?: Array<{ id: string; status: string; amount: string | number; reason: string; journalEntryId?: string | null; canonicalSourceHref?: string | null; canReview?: boolean; updatedAt: string }>;
  canLinkCanonical?: boolean;
  canReviewVariance?: boolean;
  canViewHandover?: boolean;
  openedAt: string;
  openedByLabel?: string;
  submittedAt?: string | null;
  submittedByLabel?: string | null;
  validatedAt?: string | null;
  closedByLabel?: string | null;
  closedAt?: string | null;
  revision: number;
  refusal?: { reason: string } | null;
  approval?: { assigned: boolean; status: string | null; approverLabel: string | null };
  capabilities?: { canClose?: boolean; canRecount?: boolean; canAssignApprover?: boolean; canApprove?: boolean; canReject?: boolean };
};
type Variance = NonNullable<CashSession["varianceReviews"]>[number];

const STATUSES = ["OPEN", "PENDING_VALIDATION", "REJECTED", "CLOSED"];
const SCOPES = ["TO_DECIDE", "TO_REVIEW"];
/** The links of the other screens name a tab. */
const VIEW_OF_TAB: Record<string, string> = { open: "OPEN", pending: "PENDING_VALIDATION", closed: "CLOSED" };
const REVIEWABLE = ["PENDING_QUALIFICATION", "APPROVED", "POSTED", "RESOLVED_CANONICAL"];
const VARIANCE_STATE: Record<string, EnterpriseFinanceKey> = {
  RESOLVED_CANONICAL: "cashVarianceCanonicalResolved", PENDING_QUALIFICATION: "cashVarianceAwaitingReview", APPROVED: "cashVarianceLegacy",
  POSTED: "cashVariancePosted", LEGACY_REVERSED: "cashVarianceLegacyReversed", REAL_REVERSED: "cashVarianceRealReversed",
};

export function EnterpriseFinanceCashWorkspace({ organizationId, organizationName, definition, locale: requestedLocale, canManage, canApprove = false }: {
  organizationId: string;
  organizationName: string;
  definition: EnterpriseModuleDefinition;
  locale?: string | null;
  canManage: boolean;
  canApprove?: boolean;
}) {
  const locale: FinanceLocale = requestedLocale === "en" ? "en" : "fr";
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const searchParams = useSearchParams();
  const register = useFinanceRegister(VIEW_OF_TAB[searchParams.get("tab") || ""] || "");
  const { view } = register;
  const [detail, setDetail] = useState<CashSession | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [closeTarget, setCloseTarget] = useState<CashSession | null>(null);
  const [validateTarget, setValidateTarget] = useState<CashSession | null>(null);
  const [assignTarget, setAssignTarget] = useState<CashSession | null>(null);
  const [amountsOpen, setAmountsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cashDecision, setCashDecision] = useState("true");
  const [varianceTarget, setVarianceTarget] = useState<{ session: CashSession; variance: Variance } | null>(null);
  const [varianceDecision, setVarianceDecision] = useState("CORRECT_COUNT");
  const [canonicalCandidates, setCanonicalCandidates] = useState<Array<{ id: string; number: string; amount: string; currencyCode: string }>>([]);
  const [canonicalPage, setCanonicalPage] = useState(1);
  const [canonicalHasMore, setCanonicalHasMore] = useState(false);
  const [canonicalLoading, setCanonicalLoading] = useState(false);
  const [canonicalTransaction, setCanonicalTransaction] = useState("");
  useEffect(() => {
    if (!varianceTarget || varianceDecision !== "LINK_CANONICAL") return;
    const controller = new AbortController();
    setCanonicalLoading(true); setCanonicalTransaction(""); setCanonicalCandidates([]);
    void fetch(`/api/enterprise/${organizationId}/cash-sessions/${varianceTarget.session.id}/variance-review?page=${canonicalPage}`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("CASH_VARIANCE_CANONICAL_PROOF_REQUIRED");
      const data = await response.json();
      if (!controller.signal.aborted) { setCanonicalCandidates(data.items); setCanonicalHasMore(data.hasMore); }
    }).catch((canonicalError) => { if (!controller.signal.aborted) setError(safeFinanceError(canonicalError, translateEnterpriseFinance(locale, "cashVarianceReviewFailed"), locale)); })
      .finally(() => { if (!controller.signal.aborted) setCanonicalLoading(false); });
    return () => controller.abort();
  }, [varianceTarget, varianceDecision, canonicalPage, organizationId, locale]);
  useToastMessage(message, "success");
  useToastMessage(error, "error");

  const endpoint = `/api/enterprise/${organizationId}/cash-sessions`;
  const scope = SCOPES.includes(view) ? view : "";
  const status = scope ? "" : view;
  const filters = useMemo(() => ({ scope, dateFrom: register.from, dateTo: register.to }), [register.from, register.to, scope]);
  const collection = useOperationalFinanceCollection<CashSession>({ endpoint, page: register.page, search: register.search, status, filters, refreshKey: register.refreshKey });
  const currencyOf = (record: CashSession) => record.financialAccount?.currencyCode || "";
  const cashAmount = (amount: unknown, record: CashSession) =>
    amount != null && currencyOf(record) ? formatAnalyticsAmount({ amount: String(amount), currencyCode: currencyOf(record) }, locale) : "—";
  const at = (value?: string | null) => value ? new Date(value).toLocaleString(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium", timeStyle: "short" }) : "—";
  const exportColumns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.number ?? "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(String(row.status || ""), locale) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode ?? "") },
    { key: "opened", labelFr: "Ouverture", labelEn: "Opened on", get: (row) => String(row.openedAt || "") },
    { key: "closed", labelFr: "Clôture", labelEn: "Closed on", get: (row) => String(row.closedAt || "") },
    { key: "opening", labelFr: "Solde d’ouverture", labelEn: "Opening balance", get: (row) => exactDecimalExportValue(String(row.openingAmount ?? "")) },
    { key: "inbound", labelFr: "Entrées", labelEn: "Inflow", get: (row) => exactDecimalExportValue(String(row.inboundAmount ?? "")) },
    { key: "outbound", labelFr: "Sorties", labelEn: "Outflow", get: (row) => exactDecimalExportValue(String(row.outboundAmount ?? "")) },
    { key: "theoretical", labelFr: "Théorique", labelEn: "Expected", get: (row) => exactDecimalExportValue(String(row.theoreticalClosingAmount ?? "")) },
    { key: "counted", labelFr: "Compté", labelEn: "Counted", get: (row) => exactDecimalExportValue(String(row.countedClosingAmount ?? "")) },
    { key: "difference", labelFr: "Écart", labelEn: "Difference", get: (row) => exactDecimalExportValue(String(row.discrepancyAmount ?? "")) },
    { key: "movementEvidence", labelFr: "État des mouvements", labelEn: "Movement evidence", get: (row) => row.expectedCurrentAmount === null ? t("cashMovementEvidenceUnavailable") : "" },
  ];

  const missing = professionalErpT(locale, "common.recordUnavailable");
  const clearLink = useFinanceLink<CashSession>({ params: ["session", "cashSessionId"], entityType: "EnterpriseCashSession", soleKind: true,
    load: (id) => fetchOperationalFinanceRecord<CashSession>(endpoint, id), onFound: setDetail,
    onMissing: (linkError) => setError(linkError ? safeFinanceError(linkError, missing, locale) : missing) });
  const closeDetail = () => { setDetail(null); clearLink(); };
  const openDetail = (record: CashSession) => { setError(""); setDetail(record); };

  /** Every write ends the same way: what was done, or why it could not be. */
  async function save(write: () => Promise<unknown>, success: string, failure: EnterpriseFinanceKey) {
    if (busy) return;
    setBusy(true); setMessage(""); setError("");
    try {
      await write();
      setCreateOpen(false); setCloseTarget(null); setAssignTarget(null); setValidateTarget(null); setVarianceTarget(null); closeDetail();
      register.refresh(); setMessage(success);
    } catch (cashError) { setError(safeFinanceError(cashError, t(failure), locale)); }
    finally { setBusy(false); }
  }

  function openCashSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save(() => financeMutation(endpoint, {
      financialAccountId: String(form.get("financialAccountId") || ""),
      siteId: String(form.get("siteId") || "") || undefined,
      openingAmount: String(form.get("openingAmount") || "0"),
    }), t("cashSessionOpened"), "openingFailed");
  }

  function closeCashSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!closeTarget) return;
    const form = new FormData(event.currentTarget);
    void save(() => financeMutation(`/api/enterprise/${organizationId}/cash-sessions/${closeTarget.id}/close`, {
      countedClosingAmount: String(form.get("countedClosingAmount") || "0"),
      closingReason: String(form.get("closingReason") || "") || undefined,
      counts: cashCountsFromForm(form, currencyOf(closeTarget)),
      revision: closeTarget.revision,
      approverUserId: String(form.get("approverUserId") || ""),
    }), t("cashCloseSubmitted"), "closeFailed");
  }

  function assignCashSessionApprover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assignTarget) return;
    const form = new FormData(event.currentTarget);
    void save(() => financeMutation(`/api/enterprise/${organizationId}/cash-sessions/${assignTarget.id}/approver`, {
      revision: assignTarget.revision,
      approverUserId: String(form.get("approverUserId") || ""),
    }), t("cashApproverAssigned"), "cashApproverAssignmentFailed");
  }

  function validateCashSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateTarget) return;
    const form = new FormData(event.currentTarget);
    const approve = form.get("approve") === "true";
    void save(async () => {
      await performFinanceCriticalStepUp(form, "APPROVE");
      await financeMutation(`/api/enterprise/${organizationId}/cash-sessions/${validateTarget.id}/validate`, {
        approve,
        reason: String(form.get("reason") || "") || undefined,
        revision: validateTarget.revision,
      });
    }, t(approve ? "cashCloseApproved" : "cashCloseRejected"), "validationFailed");
  }

  async function submitVarianceReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!varianceTarget || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setMessage(""); setError("");
    try {
      await performFinanceCriticalStepUp(form, "APPROVE");
      await financeMutation(`/api/enterprise/${organizationId}/cash-sessions/${varianceTarget.session.id}/variance-review`, { discrepancyId: varianceTarget.variance.id, revision: varianceTarget.session.revision, decision: varianceDecision, ...(varianceDecision === "LINK_CANONICAL" ? { canonicalTreasuryTransactionId: canonicalTransaction } : {}), verifiedCount: String(form.get("verifiedCount") || ""), evidenceReference: String(form.get("evidenceReference") || ""), reason: String(form.get("reason") || ""), attest: form.get("attest") === "on" });
      const fresh = await fetchOperationalFinanceRecord<CashSession>(endpoint, varianceTarget.session.id);
      setVarianceTarget(null); setDetail(fresh); register.refresh(); setMessage(t("cashVarianceReviewed"));
    } catch (varianceError) { setError(safeFinanceError(varianceError, t("cashVarianceReviewFailed"), locale)); }
    finally { setBusy(false); }
  }

  function reviewVariance(session: CashSession, variance: Variance) {
    setError(""); setCanonicalPage(1); setCanonicalTransaction("");
    setVarianceDecision(variance.status === "RESOLVED_CANONICAL" ? "UNLINK_CANONICAL" : variance.status === "POSTED" ? "REVERSE_REAL" : "CORRECT_COUNT");
    setVarianceTarget({ session, variance }); closeDetail();
  }
  const reviewable = (record: CashSession) => record.canReviewVariance ? (record.varianceReviews || []).filter((variance) => variance.canReview !== false && REVIEWABLE.includes(variance.status)) : [];
  const decide = (record: CashSession, approve: "true" | "false") => { setError(""); setCashDecision(approve); setValidateTarget(record); };
  const actionsFor = (record: CashSession): BusinessContextAction[] => {
    const toExplain = reviewable(record).find((variance) => variance.status === "PENDING_QUALIFICATION");
    return [
      { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => openDetail(record) },
      ...(record.capabilities?.canClose ? [{ id: "CLOSE", label: t("closeCashSession"), icon: LockKeyhole, onSelect: () => { setError(""); setCloseTarget(record); } }] : []),
      ...(record.capabilities?.canRecount ? [{ id: "RECOUNT", label: t("recountCash"), icon: RotateCcw, onSelect: () => { setError(""); setCloseTarget(record); } }] : []),
      ...(record.capabilities?.canApprove ? [{ id: "APPROVE", label: t("validateClose"), icon: ShieldCheck, onSelect: () => decide(record, "true") }] : []),
      ...(record.capabilities?.canAssignApprover ? [{ id: "ASSIGN", label: t("assignCashApprover"), icon: ShieldCheck, onSelect: () => { setError(""); setAssignTarget(record); } }] : []),
      ...(toExplain ? [{ id: "EXPLAIN", label: t("explainVariance"), icon: ShieldCheck, onSelect: () => reviewVariance(record, toExplain) }] : []),
      ...(record.capabilities?.canReject ? [{ id: "REJECT", label: t("rejectRequestCorrection"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: () => decide(record, "false") }] : []),
    ];
  };
  const nextStep = (record: CashSession) => ["CLOSE", "RECOUNT", "APPROVE", "ASSIGN", "EXPLAIN"].find((id) => actionsFor(record).some((action) => action.id === id));

  const viewName = (value: string) => value === "TO_DECIDE" ? t("toApprove") : value === "TO_REVIEW" ? t("variancesToExplain") : value === "OPEN" ? t("openSessions") : value === "PENDING_VALIDATION" ? t("awaitingValidation") : value === "CLOSED" ? t("closedSessions") : t("toRecount");
  const quickViews = [...(canApprove ? ["TO_DECIDE"] : []), "OPEN", "PENDING_VALIDATION", ...(canApprove ? ["TO_REVIEW"] : []), "REJECTED"];
  /** What the till holds: the expected amount while it is open, the counted one afterwards. */
  const held = (record: CashSession) => record.status === "OPEN" ? record.expectedCurrentAmount : record.countedClosingAmount;
  const hasVariance = (record: CashSession) => record.status !== "OPEN" && record.discrepancyAmount != null && Number(record.discrepancyAmount) !== 0;
  const standing = (record: CashSession, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={held(record) == null ? undefined : cashAmount(held(record), record)}>
    {record.capabilities?.canApprove ? <StatusBadge tone="warning">{t("decisionRequired")}</StatusBadge>
      : record.varianceQualificationPending ? <StatusBadge tone="warning">{t("varianceToExplain")}</StatusBadge>
        : <StatusBadge tone={record.status === "OPEN" ? "info" : financeStatusTone(record.status)}>{record.status === "REJECTED" ? t("toRecount") : financeStatusLabel(record.status, locale)}</StatusBadge>}
  </RegisterStanding>;
  const waitingFor = (record: CashSession) => record.status !== "PENDING_VALIDATION" || record.capabilities?.canApprove ? ""
    : record.approval?.assigned ? record.approval.approverLabel ? `${t("waitingFor")} ${record.approval.approverLabel}` : t("cashAwaitingAssignedApprover") : t("noApproverYet");

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={t("cashTitle")}
      primaryAction={canManage ? <Button className="min-w-11" disabled={busy} onClick={() => { setError(""); setCreateOpen(true); }}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{t("openCashSession")}</span></Button> : undefined} />
    {error && !(detail || createOpen || closeTarget || assignTarget || validateTarget || varianceTarget) ? <ProfessionalError message={error} notify={false} /> : null}

    <FinanceRegister<CashSession> id="finance-cash-register" locale={locale} organizationName={organizationName} title={locale === "en" ? definition.labelEn : definition.labelFr} searchLabel={t("cashSearchPlaceholder")}
      endpoint={endpoint} columns={exportColumns} register={register} collection={collection} query={{ ...filters, status }}
      quickViews={quickViews} statuses={STATUSES} viewName={viewName} periodName={t("opening")} onAmounts={() => setAmountsOpen(true)}
      empty={{ title: t("noCashSessionYet"), help: t("noCashSessionYetHelp") }}
      nameOf={(record) => record.number} actionsFor={actionsFor} onOpen={openDetail}
      row={(record) => ({
        title: record.financialAccount?.name || record.number, status: standing(record),
        meta: [`${at(record.openedAt)}`, record.openedByLabel].filter(Boolean).join(" · "),
        description: [record.number, record.siteName, hasVariance(record) ? `${t("variance")} ${cashAmount(record.discrepancyAmount, record)}` : "", waitingFor(record)].filter(Boolean).join(" · "),
      })} />

    <FinanceAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={locale} rows={collection.filteredTotals} />
    <p className="text-meta text-dtsc-muted">{t("cashSectionDescription")} {t("cashSummaryBasis")}</p>
    <ProfessionalHelp moduleCode="FINANCE_CASH" />

    <FinanceFormDialog open={createOpen} locale={locale} title={t("openCashSessionTitle")} formId="finance-cash-open" submitLabel={t("confirmOpening")} busy={busy} error={error} className="max-w-3xl" onClose={() => setCreateOpen(false)} onSubmit={openCashSession}>
      <ProfessionalFormSection title={t("opening")}>
        <Field label={t("cashAccount")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_CASH" kind="financial-account" name="financialAccountId" label={t("cashAccount")} locale={locale} required disabled={busy} autoSelectSingle emptyStateLabel={t("noCashAccountYet")} /></Field>
        <Field label={t("site")} help={t("cashSiteHelp")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_CASH" kind="site" name="siteId" label={t("site")} locale={locale} disabled={busy} /></Field>
        <Field label={t("openingAmount")}><Input name="openingAmount" type="number" inputMode="decimal" min="0" step="0.01" required disabled={busy} /></Field>
      </ProfessionalFormSection>
    </FinanceFormDialog>

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail?.financialAccount?.name || detail?.number || ""} description={detail ? [detail.number, detail.siteName].filter(Boolean).join(" · ") : undefined} busy={busy} error={error} onClose={closeDetail}
      actions={detail ? actionsFor(detail).filter((action) => action.id !== "open") : []} next={detail ? nextStep(detail) : undefined}>
      {detail ? <>
        {standing(detail, true)}
        <FinanceRefusalNote locale={locale} refusal={detail.status === "REJECTED" || detail.status === "PENDING_VALIDATION" ? detail.refusal : null} />
        {waitingFor(detail) ? <p className="text-body text-dtsc-muted">{detail.approval?.assigned ? waitingFor(detail) : t("cashApproverMissing")}</p> : null}
        {detail.expectedCurrentAmount === null ? <p role="status" className="text-body text-dtsc-muted">{t("cashMovementEvidenceUnavailable")}</p> : null}
        {detail.varianceQualificationPending ? <p role="status" className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t("cashVarianceQualificationPending")}</p> : null}
        <RecordFacts facts={[
          { label: t("openingAmount"), value: cashAmount(detail.openingAmount, detail) },
          ...(detail.inboundAmount != null ? [{ label: t("cashIn"), value: cashAmount(detail.inboundAmount, detail) }] : []),
          ...(detail.outboundAmount != null ? [{ label: t("cashOut"), value: cashAmount(detail.outboundAmount, detail) }] : []),
          ...(detail.theoreticalClosingAmount != null ? [{ label: t("theoretical"), value: cashAmount(detail.theoreticalClosingAmount, detail) }] : []),
          ...(detail.countedClosingAmount != null ? [{ label: t("counted"), value: cashAmount(detail.countedClosingAmount, detail) }] : []),
          ...(detail.status !== "OPEN" && detail.discrepancyAmount != null ? [{ label: t("variance"), value: cashAmount(detail.discrepancyAmount, detail) }] : []),
          { label: t("openedOn"), value: `${at(detail.openedAt)} · ${detail.openedByLabel || "—"}` },
          ...(detail.submittedAt ? [{ label: t("closingSubmittedOn"), value: `${at(detail.submittedAt)} · ${detail.submittedByLabel || "—"}` }] : []),
          ...(detail.validatedAt ? [{ label: t("closingApprovedOn"), value: `${at(detail.validatedAt)} · ${detail.closedByLabel || "—"}` }] : []),
        ]} />
        {(detail.varianceReviews || []).map((variance) => <section key={variance.id} className="grid min-w-0 gap-1.5 border-t border-dtsc-border pt-4" aria-label={t("cashVarianceReviewTitle")}>
          <h3 className="text-heading text-dtsc-ink">{t("cashVarianceReviewTitle")}</h3>
          <p className="text-body text-dtsc-ink">{cashAmount(variance.amount, detail)} · {t(VARIANCE_STATE[variance.status] || "cashVarianceCountCorrected")}</p>
          <p className="min-w-0 break-words text-meta text-dtsc-muted">{variance.reason}</p>
          {variance.canonicalSourceHref ? <a href={variance.canonicalSourceHref} className="inline-flex min-h-11 items-center break-words text-body font-semibold text-dtsc-blue underline">{t("cashVarianceCanonicalSource")}</a> : null}
          {variance.status !== "PENDING_QUALIFICATION" && reviewable(detail).includes(variance) ? <div><Button variant="outline" disabled={busy} onClick={() => reviewVariance(detail, variance)}>{t("cashVarianceReviewTitle")}</Button></div> : null}
        </section>)}
        {detail.canViewHandover ? <CashHandoverPanel key={detail.id} organizationId={organizationId} sessionId={detail.id} locale={locale} onChanged={async () => { setDetail(await fetchOperationalFinanceRecord<CashSession>(endpoint, detail.id)); register.refresh(); }} /> : null}
        <FinanceCollaboration organizationId={organizationId} moduleCode="FINANCE_CASH" record={detail} locale={locale} />
      </> : null}
    </FinanceRecordDialog>

    <FinanceFormDialog open={Boolean(closeTarget)} locale={locale} title={closeTarget ? `${t(closeTarget.status === "REJECTED" ? "recountCash" : "cashCloseAssistant")} · ${closeTarget.financialAccount?.name || closeTarget.number}` : ""} formId="finance-cash-close" submitLabel={t("submitClose")} busy={busy} error={error} className="max-w-5xl" onClose={() => setCloseTarget(null)} onSubmit={closeCashSession}>
      {closeTarget ? <>
        <FinanceRefusalNote locale={locale} refusal={closeTarget.status === "REJECTED" ? closeTarget.refusal : null} />
        <CashPhysicalCountFields
          organizationId={organizationId}
          currencyCode={currencyOf(closeTarget)}
          expectedAmount={Number(closeTarget.theoreticalClosingAmount ?? closeTarget.openingAmount ?? 0)}
          locale={locale}
          disabled={busy}
        />
        <p className="text-meta text-dtsc-muted">{t(closeTarget.status === "REJECTED" ? "recountCashHelp" : "cashCloseSod")}</p>
      </> : null}
    </FinanceFormDialog>

    <FinanceFormDialog open={Boolean(assignTarget)} locale={locale} title={t("assignCashApprover")} formId="finance-cash-assign" submitLabel={t("confirmCashApproverAssignment")} busy={busy} error={error} editor={false} className="max-w-xl" onClose={() => setAssignTarget(null)} onSubmit={assignCashSessionApprover}>
      {assignTarget ? <>
        <p className="text-meta text-dtsc-muted">{t("cashApproverRecoveryHelp")}</p>
        <EnterpriseApproverSelect
          organizationId={organizationId}
          moduleCode="FINANCE_CASH"
          locale={locale}
          label={t("independentApproval")}
          candidatesEndpoint={`/api/enterprise/${organizationId}/cash-sessions/${assignTarget.id}/approver`}
          disabled={busy}
        />
      </> : null}
    </FinanceFormDialog>

    <FinanceFormDialog open={Boolean(varianceTarget)} locale={locale} title={varianceTarget ? `${t(varianceTarget.variance.status === "PENDING_QUALIFICATION" ? "explainVariance" : "cashVarianceReviewTitle")} · ${cashAmount(varianceTarget.variance.amount, varianceTarget.session)}` : ""} formId="finance-cash-variance" submitLabel={t("saveDecision")} busy={busy} error={error} disabled={varianceDecision === "LINK_CANONICAL" && (canonicalLoading || !canonicalTransaction)} className="max-w-xl" onClose={() => setVarianceTarget(null)} onSubmit={submitVarianceReview}>
      {varianceTarget ? <>
        <p className="text-meta text-dtsc-muted">{t("cashVarianceReviewHelp")}</p>
        <Field label={t("decision")}><NativeSelect name="decision" value={varianceDecision} onChange={setVarianceDecision} disabled={busy} required items={varianceTarget.variance.status === "RESOLVED_CANONICAL" ? [{ id: "UNLINK_CANONICAL", label: t("cashVarianceCanonicalUnlink") }] : varianceTarget.variance.status === "POSTED" ? [{ id: "REVERSE_REAL", label: t("cashVarianceReverseReal") }] : [{ id: "CORRECT_COUNT", label: t("cashVarianceCorrectCount") }, ...(varianceTarget.variance.status === "PENDING_QUALIFICATION" ? [...(varianceTarget.session.canLinkCanonical ? [{ id: "LINK_CANONICAL", label: t("cashVarianceCanonicalLink") }] : []), { id: "REAL_VARIANCE", label: t("cashVarianceReal") }] : [])]} /></Field>
        {varianceDecision === "LINK_CANONICAL" ? <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          <p className="text-meta text-dtsc-muted">{t("cashVarianceCanonicalHelp")}</p>
          <Field label={t("cashVarianceCanonicalSource")}><NativeSelect name="canonicalTreasuryTransactionId" value={canonicalTransaction} onChange={setCanonicalTransaction} disabled={busy || canonicalLoading} required items={[{ id: "", label: t(canonicalLoading ? "cashVarianceCanonicalLoading" : "cashVarianceCanonicalChoose") }, ...canonicalCandidates.map((item) => ({ id: item.id, label: `${item.number} · ${financeMoney(item.amount, item.currencyCode, locale)}` }))]} /></Field>
          {!canonicalLoading && !canonicalCandidates.length ? <p className="text-meta text-dtsc-muted">{t("cashVarianceCanonicalEmpty")}</p> : null}
          {canonicalPage > 1 || canonicalHasMore ? <div data-responsive-actions><Button type="button" variant="outline" disabled={busy || canonicalLoading || canonicalPage === 1} onClick={() => setCanonicalPage((page) => page - 1)}>{t("previous")}</Button><Button type="button" variant="outline" disabled={busy || canonicalLoading || !canonicalHasMore} onClick={() => setCanonicalPage((page) => page + 1)}>{t("next")}</Button></div> : null}
        </div> : null}
        <Field label={t("cashVarianceVerifiedCount")}><Input name="verifiedCount" type="number" min="0" step="0.000001" required disabled={busy} /></Field>
        <Field label={t("cashVarianceEvidence")}><Input name="evidenceReference" minLength={3} maxLength={200} required disabled={busy} /></Field>
        <Field label={t("decisionReasonComment")}><textarea name="reason" minLength={10} maxLength={1000} required rows={4} disabled={busy} className={FINANCE_TEXTAREA} /></Field>
        <p className="text-meta text-dtsc-muted">{t(["LINK_CANONICAL", "UNLINK_CANONICAL"].includes(varianceDecision) ? "cashVarianceCanonicalNoEffect" : varianceDecision === "CORRECT_COUNT" ? "cashVarianceNoCashEffect" : varianceDecision === "REVERSE_REAL" ? "cashVarianceReverseRealEffect" : "cashVarianceRealEffect")}</p>
        <label className="flex min-h-11 items-center gap-3 text-body"><input type="checkbox" name="attest" required disabled={busy} />{t("cashVarianceAttest")}</label>
        <FinanceCriticalStepUpFields action="APPROVE" locale={locale} />
      </> : null}
    </FinanceFormDialog>

    <FinanceFormDialog open={Boolean(validateTarget)} locale={locale} title={validateTarget ? `${t("independentValidation")} · ${validateTarget.financialAccount?.name || validateTarget.number}` : ""} formId="finance-cash-validate" submitLabel={t("saveDecision")} busy={busy} error={error} editor={false} className="max-w-xl" onClose={() => setValidateTarget(null)} onSubmit={validateCashSession}>
      {validateTarget ? <>
        <RecordFacts facts={[
          { label: t("theoretical"), value: cashAmount(validateTarget.theoreticalClosingAmount, validateTarget) },
          { label: t("counted"), value: cashAmount(validateTarget.countedClosingAmount, validateTarget) },
          { label: t("variance"), value: cashAmount(validateTarget.discrepancyAmount, validateTarget) },
        ]} />
        <Field label={t("decision")}><NativeSelect name="approve" value={cashDecision} onChange={setCashDecision} required disabled={busy} items={[{ id: "true", label: t("approveClose") }, { id: "false", label: t("rejectRequestCorrection") }]} /></Field>
        <Field label={t("decisionReasonComment")}>
          <textarea name="reason" rows={4} minLength={cashDecision === "false" ? 4 : undefined} required={cashDecision === "false"} disabled={busy} className={FINANCE_TEXTAREA} />
          <p className="mt-2 text-meta text-dtsc-muted">{t(cashDecision === "false" ? "rejectionReasonMinimumHint" : "decisionCommentOptionalHint")}</p>
        </Field>
        <FinanceCriticalStepUpFields action="APPROVE" locale={locale} />
      </> : null}
    </FinanceFormDialog>
  </ModuleWorkspace>;
}
