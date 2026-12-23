"use client";

import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock3, Eye, RotateCcw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ListControls } from "@/components/ui/list-controls";
import { InternalFullScreenSurface } from "@/components/admin/internal-full-screen-surface";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import type { ToastNotice } from "@/lib/client-toast";
import { BusinessDetail, BusinessDetailField, BusinessDetailGrid, BusinessDetailHeader, BusinessDetailSection } from "@/components/workspace/business-detail";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import type { PayrollWorkflowItem } from "@/components/admin/payroll-workflow-types";
import { translate } from "@/lib/i18n";

type Decision = "APPROVED" | "CHANGES_REQUESTED" | "REJECTED";

export function PayrollApprovalPanel({ approverRole, locale, embedded = false }: { approverRole: "CEO" | "COO"; locale?: string | null; embedded?: boolean }) {
  const { tr } = useConsoleCopy();
  const t = useCallback((key: string) => translate(locale, `payrollWorkflow.${key}`), [locale]);
  const endpoint = approverRole === "CEO" ? "/api/admin/ceo/payroll-approvals" : "/api/admin/coo/payroll-approvals";
  const [payrolls, setPayrolls] = useState<PayrollWorkflowItem[]>([]);
  const [selected, setSelected] = useState<PayrollWorkflowItem | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [comment, setComment] = useState("");
  const [securityPassword, setSecurityPassword] = useState("");
  const [securityCode, setSecurityCode] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("PENDING_APPROVAL");
  const [dateStart, setDateStart] = useState("");
  const [dateEnd, setDateEnd] = useState("");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<ToastNotice | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  useToastMessage(notice);

  const [counts, setCounts] = useState<Record<string, number>>({});
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const sequence = useRef(0);
  const load = useCallback(async () => {
    const request = ++sequence.current;
    const filters = new URLSearchParams({ search: query, status, start: dateStart, end: dateEnd, page: String(page) });

    setLoading(true);
    try {
      const response = await fetch(endpoint + "?" + filters, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as { counts: Record<string, number>; pagination: typeof pagination; payrolls?: PayrollWorkflowItem[] } | null;
      if (request !== sequence.current) return;
      if (!response.ok) {
        setNotice({ tone: "error", description: payrollFeedbackForStatus(response.status, t, "approvalLoadError") });
        return;
      }
      if (!Array.isArray(body?.payrolls)) {
        setNotice({ tone: "error", description: t("approvalUnexpectedResponse") });
        return;
      }
      setCounts(body.counts); setPagination(body.pagination); setPayrolls(body.payrolls);
    } catch {
      setNotice({ tone: "error", description: t("approvalNetworkError") });
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, [endpoint, t, query, status, dateStart, dateEnd, page]);

  useEffect(() => {
    const invalidate = () => { sequence.current += 1; };
    const timer = setTimeout(() => void load(), 180);
    return () => { clearTimeout(timer); invalidate(); };
  }, [load]);
  const pageCount = pagination.totalPages;
  const currentPage = pagination.page;
  const paginated = payrolls;
  const all = Object.values(counts).reduce((sum, n) => sum + n, 0);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const decisionId = params.get("decision");
    if (!decisionId || params.get("panel") !== "payroll-approvals") return;
    const controller = new AbortController();
    void fetch(endpoint + "?decision=" + encodeURIComponent(decisionId), { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error();
        const body = await response.json();
        const item = body.payrolls?.[0];
        if (item?.id !== decisionId) throw new Error();
        if (!controller.signal.aborted) setSelected(item);
      }).catch(() => { if (!controller.signal.aborted) setNotice({ tone: "error", description: t("approvalLoadError") }); });
    return () => controller.abort();
  }, [endpoint,t]);
  const closeSelected = useCallback(() => { setSelected(null); setDecision(null); setComment(""); setSecurityPassword(""); setSecurityCode(""); }, []);

  async function review() {
    if (!selected || !decision || saving) return;
    if (!securityPassword) {
      setNotice({ tone: "error", description: locale === "en" ? "Confirm your password before this financial decision." : "Confirmez votre mot de passe avant cette décision financière." });
      return;
    }
    setSaving(true);
    try {
      const elevated = await fetch("/api/auth/step-up", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: securityPassword, ...(securityCode.trim() ? { code: securityCode.trim() } : {}) }),
      });
      const elevatedBody = await elevated.json().catch(() => null);
      if (!elevated.ok) {
        setNotice({ tone: "error", description: elevatedBody?.error || (locale === "en" ? "Security verification failed." : "Impossible de vérifier votre identité.") });
        return;
      }
      const response = await fetch(`${endpoint}/${selected.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: decision, comment }),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; payroll?: PayrollWorkflowItem } | null;
      if (!response.ok) {
        setNotice({ tone: "error", description: payrollFeedbackForStatus(response.status, t, "reviewError") });
        return;
      }
      if (body?.ok !== true || !body.payroll) {
        setNotice({ tone: "error", description: t("approvalUnexpectedResponse") });
        return;
      }
      setNotice({
        tone: "success",
        description: decision === "APPROVED" ? t("approved") : decision === "CHANGES_REQUESTED" ? t("changesRequested") : t("rejected"),
      });
      setDecision(null);
      setComment("");
      setSecurityPassword("");
      setSecurityCode("");
      setSelected(null);
      await load();
    } catch {
      setNotice({ tone: "error", description: t("approvalNetworkError") });
    } finally {
      setSaving(false);
    }
  }

  const pending = (counts["PENDING_APPROVAL"] || 0);
  const validated = payrolls.filter((item) => item.status === "VALIDATED" || item.status === "PAID").length;
  const changes = (counts["CHANGES_REQUESTED"] || 0);
  const rejected = (counts["REJECTED"] || 0);

  return <ModuleWorkspace>
    {!embedded ? (
      <ModuleHeader eyebrow={approverRole} title={t("approvalTitle")} count={`${pagination.total}/${all}`} description={approverRole === "CEO" ? t("approvalDescriptionCeo") : t("approvalDescriptionCoo")} />
      ) : null}
    <div className="flex min-w-0 flex-wrap gap-x-5 gap-y-2 border-b border-dtsc-border py-3 text-xs">{[[t("metricPending"), pending], [t("metricValidated"), validated], [t("metricChanges"), changes], [t("metricRejected"), rejected]].map(([label, value]) => <span key={label} className="text-dtsc-muted">{label} <strong className="ml-1 text-base font-black tabular-nums text-dtsc-ink">{value}</strong></span>)}</div>
    <div className="flex min-w-0 flex-wrap items-end gap-2 border-y border-dtsc-border py-2"><label className="grid min-w-0 flex-1 gap-1 text-xs font-bold text-dtsc-muted sm:max-w-48">{tr("Période du")}<Input type="date" value={dateStart} onChange={(event) => { setDateStart(event.target.value); setPage(1); }} className="h-11 rounded-lg" /></label><label className="grid min-w-0 flex-1 gap-1 text-xs font-bold text-dtsc-muted sm:max-w-48">{tr("Au")}<Input type="date" value={dateEnd} onChange={(event) => { setDateEnd(event.target.value); setPage(1); }} className="h-11 rounded-lg" /></label>{dateStart || dateEnd ? <Button type="button" variant="outline" onClick={() => { setDateStart(""); setDateEnd(""); }}>{tr("Effacer")}</Button> : null}</div>
    <nav aria-label={t("filters")} className="flex min-w-0 gap-1.5 overflow-x-auto py-1">{["ALL", "PENDING_APPROVAL", "CHANGES_REQUESTED", "VALIDATED", "PAID", "REJECTED"].map((value) => <button type="button" key={value} aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1); }} className={`min-h-11 shrink-0 rounded-full border px-3 text-xs font-bold ${status === value ? "border-cyan-400 bg-cyan-400/15 text-dtsc-blue" : "border-dtsc-border text-dtsc-muted"}`}>{value === "ALL" ? t("allStatuses") : statusLabel(t, value)} · {value === "ALL" ? all : (counts[value] || 0)}</button>)}</nav>
    <ListControls query={query} onQueryChange={(value) => { setQuery(value); setPage(1); }} page={currentPage} pageCount={pageCount} totalCount={all} filteredCount={pagination.total} onPageChange={setPage} placeholder={t("searchPlaceholder")} />
    <section className="min-w-0 space-y-2" aria-label={t("approvalQueue")}>
        {loading ? <p className="py-6 text-sm text-dtsc-muted">{t("loading")}</p> : pagination.total ? <BusinessList ariaLabel={t("approvalQueue")}>
          {paginated.map((payroll) => <BusinessListItem
            key={payroll.id}
            title={payroll.employee.fullName}
            meta={`${payroll.employee.jobTitle} · ${formatDate(payroll.periodStart, locale)} → ${formatDate(payroll.periodEnd, locale)}`}
            className="!py-2"
            status={<StatusBadge tone={statusTone(payroll.status)}>{statusLabel(t, payroll.status)}</StatusBadge>}
            onOpen={() => setSelected(payroll)}
            openLabel={`${t("review")} ${payroll.employee.fullName}`}
            actions={<ContextActions label={t("actions")} actions={[{ id: "review", label: t("review"), icon: Eye, onSelect: () => setSelected(payroll) }]} />}
          />)}
        </BusinessList> : <EmptyState compact title={t("approvalEmpty")} description={t("approvalEmptyDescription")} icon={CheckCircle2} />}
    </section>

    <InternalFullScreenSurface
      open={Boolean(selected)}
      title={selected ? `${selected.employee.fullName} · ${formatDate(selected.periodStart, locale)} → ${formatDate(selected.periodEnd, locale)}` : t("review")}
      subtitle={t("approvalDetailDescription")}
      onClose={closeSelected}
      level={2}
    >
      {selected ? <ApprovalDetail payroll={selected} locale={locale} t={t} /> : null}
      {selected?.status === "PENDING_APPROVAL" ? <div data-responsive-actions className="mt-4 flex flex-wrap gap-2 border-t border-dtsc-border pt-4">
        <Button type="button" variant="outline" onClick={() => setDecision("CHANGES_REQUESTED")} className="rounded-xl border-amber-500/40 text-amber-700 dark:text-amber-300"><RotateCcw className="h-4 w-4" />{t("requestChanges")}</Button>
        <Button type="button" variant="outline" onClick={() => setDecision("REJECTED")} className="rounded-xl border-red-500/40 text-red-700 dark:text-red-300"><XCircle className="h-4 w-4" />{t("reject")}</Button>
        <Button type="button" onClick={() => setDecision("APPROVED")} className="rounded-xl bg-dtsc-action text-dtsc-action-text"><CheckCircle2 className="h-4 w-4" />{t("approve")}</Button>
      </div> : null}
    </InternalFullScreenSurface>

    <Dialog open={Boolean(decision)} title={decision === "APPROVED" ? t("approveTitle") : decision === "CHANGES_REQUESTED" ? t("changesTitle") : t("rejectTitle")} description={decision === "APPROVED" ? t("approveDescription") : t("reviewReasonDescription")} onClose={() => { if (saving) return; setDecision(null); setComment(""); setSecurityPassword(""); setSecurityCode(""); }} footer={<>
      <Button type="button" variant="outline" onClick={() => { setDecision(null); setComment(""); setSecurityPassword(""); setSecurityCode(""); }} disabled={saving} className="rounded-xl">{t("close")}</Button>
      <Button type="button" onClick={() => void review()} disabled={saving || !securityPassword || ((decision === "CHANGES_REQUESTED" || decision === "REJECTED") && !comment.trim())} className="rounded-xl bg-dtsc-action text-dtsc-action-text">{decision === "APPROVED" ? t("approve") : decision === "CHANGES_REQUESTED" ? t("requestChanges") : t("reject")}</Button>
    </>}>
      {decision === "APPROVED" ? <div className="flex gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200"><CheckCircle2 className="h-5 w-5 shrink-0" />{t("approveFinancialConfirmation")}</div> : <label className="grid gap-2 text-xs font-black uppercase tracking-[0.08em] text-dtsc-muted"><span>{t("comment")}</span><textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={1800} rows={6} className="min-h-32 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm normal-case tracking-normal text-dtsc-ink" /></label>}
      {decision ? (
        <div className="mt-4 grid gap-3 border-t border-dtsc-border pt-4">
          <p className="text-sm font-semibold text-dtsc-ink">{locale === "en"
            ? "Security verification required before this payroll decision."
            : "Vérification de sécurité requise avant cette décision de paie."}</p>
          <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
            {locale === "en" ? "Current DTSC password" : "Mot de passe DTSC actuel"}
            <PasswordInput value={securityPassword} onChange={event => setSecurityPassword(event.target.value)}
              required autoComplete="current-password" />
          </label>
          <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
            {locale === "en" ? "TOTP or recovery code (if enabled)" : "Code TOTP ou de secours (si activé)"}
            <Input value={securityCode} onChange={event => setSecurityCode(event.target.value.slice(0, 30))}
              autoComplete="one-time-code" />
          </label>
        </div>
      ) : null}
    </Dialog>
  </ModuleWorkspace>;
}

function ApprovalDetail({ payroll, locale, t }: { payroll: PayrollWorkflowItem; locale?: string | null; t: (key: string) => string }) {
  const incompleteCoverage = payroll.workCoverage !== "COMPLETE";
  return <BusinessDetail>
    <BusinessDetailHeader eyebrow={t("financialApproval")} title={payroll.employee.fullName} summary={`${payroll.employee.jobTitle} · ${payroll.employee.department}`} status={<StatusBadge tone={statusTone(payroll.status)}>{statusLabel(t, payroll.status)}</StatusBadge>} />
    <BusinessDetailSection title={t("financialSummary")} description={t("approvalFinancialDescription")}>
      <BusinessDetailGrid>
        <BusinessDetailField label={t("period")} value={`${formatDate(payroll.periodStart, locale)} → ${formatDate(payroll.periodEnd, locale)}`} />
        <BusinessDetailField label={t("baseSalary")} value={formatMoney(payroll.grossAmount)} />
        <BusinessDetailField label={t("bonus")} value={formatMoney(payroll.bonusAmount)} />
        <BusinessDetailField label={t("deduction")} value={formatMoney(payroll.deductionAmount)} />
        <BusinessDetailField label={t("net")} value={formatMoney(payroll.netAmount)} />
        <BusinessDetailField label={t("budget")} value={payroll.budget?.name || t("notAvailable")} />
        <BusinessDetailField label={t("account")} value={payroll.account?.name || t("notAvailable")} />
        <BusinessDetailField label={t("preparedBy")} value={payroll.preparedBy?.fullName || t("notAvailable")} />
      </BusinessDetailGrid>
      {payroll.bonusReason ? <p className="mt-3 text-sm"><strong>{t("bonusReason")}:</strong> {payroll.bonusReason}</p> : null}
      {payroll.deductionReason ? <p className="mt-2 text-sm"><strong>{t("deductionReason")}:</strong> {payroll.deductionReason}</p> : null}
      {payroll.baseAmountOverrideReason ? <p className="mt-2 text-sm"><strong>{t("baseOverrideReason")}:</strong> {payroll.baseAmountOverrideReason}</p> : null}
      {payroll.adjustmentEvidenceUrl ? <a href={payroll.adjustmentEvidenceUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-sm font-bold text-dtsc-blue underline underline-offset-4">{t("openAdjustmentEvidence")}</a> : null}
    </BusinessDetailSection>
    <BusinessDetailSection title={t("workEvidence")} description={t("approvalEvidenceDescription")}>
      <BusinessDetailGrid>
        <BusinessDetailField label={t("approvedTime")} value={formatMinutes(payroll.approvedWorkMinutes || 0)} />
        <BusinessDetailField label={t("approvedEntries")} value={String(payroll.approvedWorkEntryCount || 0)} />
        <BusinessDetailField label={t("approvedSubmissions")} value={String(payroll.approvedSubmissionCount || 0)} />
        <BusinessDetailField label={t("coverage")} value={coverageLabel(t, payroll.workCoverage)} />
      </BusinessDetailGrid>
      {incompleteCoverage ? <div className="mt-3 flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200"><AlertTriangle className="h-5 w-5 shrink-0" /><span>{payroll.workCoverageExceptionReason || t("coverageExceptionMissing")}</span></div> : null}
      {payroll.workEntries.length ? <BusinessList ariaLabel={t("workEvidence")}>{payroll.workEntries.map((entry) => <BusinessListItem key={entry.id} title={entry.summary} meta={`${formatDate(entry.workDate, locale)} · ${formatMinutes(entry.approvedMinutes)}`} description={workTypeLabel(t, entry.workType)} />)}</BusinessList> : <EmptyState compact title={t("noWorkEvidence")} description={t("noWorkEvidenceDescription")} icon={Clock3} />}
    </BusinessDetailSection>
    <BusinessDetailSection title={t("history")} description={t("historyDescription")}>
      {payroll.reviewHistory.length ? <BusinessList ariaLabel={t("history")}>{payroll.reviewHistory.map((item) => <BusinessListItem key={item.id} title={reviewActionLabel(t, item.action)} meta={`${item.actorName} · ${formatDateTime(item.createdAt, locale)}`} description={item.comment || t("noComment")} />)}</BusinessList> : <EmptyState compact title={t("noHistory")} description={t("noHistoryDescription")} icon={Clock3} />}
    </BusinessDetailSection>
  </BusinessDetail>;
}

function payrollFeedbackForStatus(status: number, t: (key: string) => string, fallbackKey: string): string {
  if (status === 401) return t("approvalSessionExpired");
  if (status === 403) return t("approvalForbidden");
  if (status === 409) return t("approvalConflict");
  if (status === 429) return t("approvalRateLimited");
  if (status === 400 || status === 422) return t("approvalInvalidDecision");
  if (status >= 500) return t("approvalServiceUnavailable");
  return t(fallbackKey);
}

function formatMoney(value: number) { return new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value) + " USD"; }
function formatMinutes(minutes: number) { const safe = Math.max(0, Math.round(minutes || 0)); const hours = Math.floor(safe / 60); const rest = safe % 60; return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`; }
function formatDate(value: string, locale?: string | null) { return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00.000Z`)); }
function formatDateTime(value: string, locale?: string | null) { return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }
function statusTone(status: string): StatusBadgeTone { if (status === "PAID" || status === "VALIDATED") return "success"; if (status === "PENDING_APPROVAL") return "info"; if (status === "CHANGES_REQUESTED") return "warning"; if (status === "REJECTED" || status === "CANCELLED") return "danger"; return "neutral"; }
function statusLabel(t: (key: string) => string, status: string) { return t(`status_${status}`); }
function coverageLabel(t: (key: string) => string, coverage: string | null) { return coverage ? t(`coverage_${coverage}`) : t("coverageLegacy"); }
function workTypeLabel(t: (key: string) => string, workType: string) { return t(`workType_${workType}`); }
function reviewActionLabel(t: (key: string) => string, action: string) { return t(`review_${action}`); }
