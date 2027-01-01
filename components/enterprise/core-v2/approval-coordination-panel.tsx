"use client";

import { SupplierReturnHistoricalFxCard } from "@/components/enterprise/core-v2/supplier-return-historical-fx-card";
import { ReasonNote } from "@/components/enterprise/professional/project-parts";
import { RecordSection } from "@/components/enterprise/professional/record-sections";
import { RecordFacts } from "@/components/enterprise/professional/register-parts";
import { professionalErpDate, professionalErpEnumLabel, professionalErpMoney, professionalErpNumber, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { priorityItems, workText } from "@/components/enterprise/professional/work-parts";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { ApprovalFamily } from "@/lib/enterprise/approval-facts";
import { readSupplierReturnHistoricalFxSnapshot } from "@/lib/enterprise/inventory/supplier-return-fx-display";
import { purchaseFormGuidance } from "@/lib/enterprise/purchase-form-i18n";
import { approvalSnapshotFieldLabel } from "@/lib/standard-work-coordination/approval-review-i18n";
import { requestTypeLabel } from "@/lib/standard-work-coordination/request-i18n";

export type ApprovalRow = {
  id: string; targetEntityType: string; status: string; revision: number; requestedAt: string; decidedAt: string | null; requesterName: string | null; approverName: string | null; waitingDays: number | null;
  family: ApprovalFamily; mine: boolean; yours: boolean; decidedElsewhere: boolean; /** This person may read what it bears on. */ detail: boolean;
  fact: { name: string | null; reference: string | null; amount?: string; currency?: string; from?: string | null; to?: string | null; count?: number; priority?: string | null } | null;
  comment: string | null; recordUrl: string | null;
};
type Version = { id: string; versionNumber: number; submittedAt: string; submissionComment: string | null; submittedByName: string | null; snapshotJson: Record<string, unknown> };
export type ApprovalRecord = {
  approval: ApprovalRow; versions: Version[];
  context: { budget?: { name: string; left: string; currency: string }; away?: number };
  decisions: Array<{ id: string; decision: string; reason: string | null; actorName: string | null; createdAt: string }>;
  delegates: Array<{ id: string; label: string }>;
  recoveryAssessment?: { status: string; withdrawnAt?: string | null; withdrawalReason?: string | null; stale: boolean } | null;
  supplierReturn?: { status: string; cancelledAfterApprovalAt: string | null; cancellationReason: string | null } | null;
  capabilities: { canApprove: boolean; canReject: boolean; canDecideElsewhere: boolean; approveNeedsIdentity: boolean; rejectNeedsIdentity: boolean; canRequestCorrection: boolean; canCancel: boolean; canDelegate: boolean; canResubmit: boolean };
};

const MONEY = ["unitCost", "stockValue", "recoverableTaxAmount", "settlementPayableAmount", "settlementClaimAmount", "historicalCostCeiling", "estimatedSellingAmount", "completionCost", "sellingCost", "estimatedNetValue", "subtotal", "discountTotal", "taxTotal", "grandTotal", "openingAmount", "expectedClosingAmount", "countedClosingAmount", "discrepancyAmount", "sourceAmount", "targetAmount"];
/** What helps to judge, in the order it is read. The codes, the identifiers and the revision numbers stay in the version. */
const READ = ["title", "article", "description", "reason", "requestType", "leaveType", "jobTitle", "agenda", "startAt", "endAt", "startDate", "endDate", "periodStart", "periodEnd", "dueAt", "invoiceDate", "dueDate", "operationDate", "priority", "warehouse", "location", "lotNumber", "quantity", "purchaseReference", "receiptReference", "supplierInvoiceReference", "returnReference", "evidenceReference",
  "openingAmount", "expectedClosingAmount", "countedClosingAmount", "discrepancyAmount", "closingReason", "subtotal", "discountTotal", "taxTotal", "grandTotal", "sourceAmount", "targetAmount", "unitCost", "stockValue", "recoverableTaxAmount", "settlementPayableAmount", "settlementClaimAmount", "historicalCostCeiling", "estimatedSellingAmount", "completionCost", "sellingCost", "estimatedNetValue", "totalDeclaredMinutes", "notes"];
const words = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value) : "";
const day = (locale: ProfessionalErpLocale, value: string) => professionalErpDate(value, locale);

/** The version that is judged, exactly as it was sent: the decision names it. */
function Submitted({ version, known, locale }: { version: Version; /** Said above already. */ known: string | null | undefined; locale: ProfessionalErpLocale }) {
  const t = workText(locale);
  const { snapshotJson: held } = version;
  const account = held.financialAccount && typeof held.financialAccount === "object" ? held.financialAccount as Record<string, unknown> : null;
  const currency = words(held.currency) || words(held.currencyCode) || words(account?.currencyCode);
  const money = (value: unknown, of = currency) => of ? professionalErpMoney(words(value), of, locale) : professionalErpNumber(words(value), locale, 2);
  const say = (field: string) => {
    const value = words(held[field]);
    if (field === "sourceAmount") return money(value, words(held.sourceCurrencyCode));
    if (field === "targetAmount") return money(value, words(held.targetCurrencyCode));
    if (MONEY.includes(field)) return money(value);
    if (field === "priority") return priorityItems(locale).find((priority) => priority.id === value)?.label || value;
    if (field === "requestType") return requestTypeLabel(locale, value);
    if (field === "leaveType") return professionalErpEnumLabel(locale, "leaveType", value);
    if (field === "quantity") return professionalErpNumber(value, locale, 6);
    if (field === "totalDeclaredMinutes") return `${Math.floor(Number(value) / 60)} h ${String(Number(value) % 60).padStart(2, "0")}`;
    return /^\d{4}-\d{2}-\d{2}(T|$)/.test(value) ? day(locale, value) : value;
  };
  const rows = (name: string) => Array.isArray(held[name]) ? (held[name] as unknown[]).filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object") : [];
  // Each kind keeps its lines under its own name.
  const lines = [
    ...rows("items").map((row) => ({ title: words(row.description), meta: `${professionalErpNumber(words(row.quantity), locale, 6)} × ${money(row.unitPrice)}`, amount: money(row.totalAmount) })),
    ...rows("lines").filter((row) => row.plannedAmount !== undefined).map((row) => ({ title: words(row.name), meta: "", amount: money(row.plannedAmount) })),
    ...rows("counts").map((row) => ({ title: `${professionalErpNumber(words(row.denomination), locale, 2)} × ${words(row.quantity)}`, meta: "", amount: money(row.amount) })),
    ...rows("batchAllocations").map((row) => ({ title: words(row.lotNumber), meta: ["productionDate", "expiryDate"].filter((field) => words(row[field])).map((field) => `${approvalSnapshotFieldLabel(locale, field)} ${day(locale, words(row[field]))}`).join(" · "), amount: professionalErpNumber(words(row.quantity), locale, 6) })),
  ];
  const shown = lines.slice(0, 50);
  const historicalFx = readSupplierReturnHistoricalFxSnapshot(held);
  return <RecordSection title={t("a.submitted")}>
    <p className="text-meta text-dtsc-muted">{t("a.versionOf", { count: version.versionNumber, date: day(locale, version.submittedAt) })}</p>
    <RecordFacts facts={READ.filter((field) => words(held[field]) !== "" && !(field === "title" && words(held.title) === known)).map((field) => ({ label: approvalSnapshotFieldLabel(locale, field), value: say(field) }))} />
    {historicalFx && words(held.currency) ? <SupplierReturnHistoricalFxCard value={historicalFx} currencyCode={words(held.currency)} locale={locale} /> : null}
    {shown.length ? <BusinessList ariaLabel={t("a.lines")}>{shown.map((line, index) => <BusinessListItem key={index} title={line.title || "—"} meta={line.meta || undefined} status={<span className="text-body font-semibold tabular-nums text-dtsc-ink">{line.amount}</span>} />)}</BusinessList> : null}
    {lines.length > shown.length ? <p className="text-meta text-dtsc-muted">{t("a.moreLines", { count: lines.length - shown.length })}</p> : null}
    {version.submissionComment ? <ReasonNote title={t("a.whatChanged")}>{version.submissionComment}</ReasonNote> : null}
  </RecordSection>;
}

/** What is asked, by whom, with what helps to decide, then the version to judge and what was already decided. */
export function ApprovalCoordinationPanel({ record, locale }: { record: ApprovalRecord; locale: ProfessionalErpLocale }) {
  const t = workText(locale);
  const { approval, context, versions, decisions, recoveryAssessment, supplierReturn } = record;
  const { fact } = approval;
  const [latest, ...former] = versions;
  const dates = [fact?.from, fact?.to].flatMap((value) => value ? [day(locale, value)] : []).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const asked = approval.status === "CORRECTION_REQUESTED" ? decisions.find((decision) => decision.decision === "REQUEST_CORRECTION" || decision.decision === "CORRECTION_REQUESTED")?.reason || approval.comment : null;
  return <>
    {asked ? <ReasonNote title={t("a.correctionAsked")}>{asked}</ReasonNote> : null}
    {approval.detail ? null : <ReasonNote title={t("a.hidden")} />}
    {record.capabilities.canDecideElsewhere ? <ReasonNote title={t("a.elsewhere")} /> : null}
    {recoveryAssessment ? <div data-recovery-review className="grid min-w-0 gap-2">
      <ReasonNote title={purchaseFormGuidance(locale, recoveryAssessment.status === "EXECUTED" ? "recoveryExecuted" : "recoveryReviewOnly")} />
      {recoveryAssessment.withdrawnAt ? <ReasonNote title={`${purchaseFormGuidance(locale, "recoveryWithdrawn")} · ${day(locale, recoveryAssessment.withdrawnAt)}`}>{recoveryAssessment.withdrawalReason || ""}</ReasonNote> : null}
      {recoveryAssessment.stale ? <p role="alert" className="text-body text-dtsc-warning">{purchaseFormGuidance(locale, "recoveryReviewStale")}</p> : null}
    </div> : null}
    {supplierReturn?.cancelledAfterApprovalAt ? <div data-supplier-return-withdrawal className="grid min-w-0 gap-1">
      <ReasonNote title={`${purchaseFormGuidance(locale, "returnWithdrawn")} · ${day(locale, supplierReturn.cancelledAfterApprovalAt)}`}>{supplierReturn.cancellationReason || ""}</ReasonNote>
      <p className="text-meta text-dtsc-muted">{purchaseFormGuidance(locale, "returnWithdrawHistory")}</p>
    </div> : null}
    <RecordFacts facts={[
      { label: t("a.requester"), value: approval.requesterName || "" }, { label: t("a.approver"), value: approval.approverName || "" }, { label: t("a.askedOn"), value: day(locale, approval.requestedAt) },
      { label: t("a.reference"), value: fact?.reference || "" }, { label: t("a.dates"), value: dates },
      { label: t(approval.targetEntityType === "EnterprisePayrollRun" ? "a.count.EnterprisePayrollRun" : "a.count.other"), value: fact?.count ? String(fact.count) : "" },
      ...(context.budget ? [{ label: t("a.budget", { name: context.budget.name }), value: t("a.budgetLeft", { amount: professionalErpMoney(context.budget.left, context.budget.currency, locale) }) }] : []),
      ...(context.away !== undefined ? [{ label: t("a.away"), value: context.away ? String(context.away) : t("a.awayNone") }] : []),
    ].filter((entry) => entry.value)} />
    {latest ? <Submitted version={latest} known={fact?.name} locale={locale} /> : null}
    {decisions.length ? <RecordSection title={t("a.decisions")} count={decisions.length}>
      <BusinessList ariaLabel={t("a.decisions")}>{decisions.map((decision) => <BusinessListItem key={decision.id} title={approvalDecisionLabel(locale, decision.decision)} meta={[decision.actorName, day(locale, decision.createdAt)].filter(Boolean).join(" · ")} description={decision.reason || undefined} />)}</BusinessList>
    </RecordSection> : null}
    {former.length ? <RecordSection title={t("a.former")} count={former.length} open={false}>
      <BusinessList ariaLabel={t("a.former")}>{former.map((version) => <BusinessListItem key={version.id} title={t("a.versionOf", { count: version.versionNumber, date: day(locale, version.submittedAt) })} meta={version.submittedByName || undefined} description={version.submissionComment || undefined} status={<StatusBadge>v{version.versionNumber}</StatusBadge>} />)}</BusinessList>
    </RecordSection> : null}
  </>;
}

const DECISIONS = { APPROVE: "a.status.APPROVED", APPROVED: "a.status.APPROVED", REJECT: "a.status.REJECTED", REJECTED: "a.status.REJECTED", REQUEST_CORRECTION: "a.correctionAsked", CORRECTION_REQUESTED: "a.correctionAsked", DELEGATE: "a.act.DELEGATE", RESUBMIT: "a.act.RESUBMIT", CANCEL: "a.status.CANCELLED" } as const;
function approvalDecisionLabel(locale: ProfessionalErpLocale, decision: string) {
  const key = DECISIONS[decision as keyof typeof DECISIONS];
  return workText(locale)(key || "ev.other");
}
