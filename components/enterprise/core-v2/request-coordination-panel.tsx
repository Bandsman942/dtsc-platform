"use client";

import { professionalErpDate, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { RecordSection } from "@/components/enterprise/professional/record-sections";
import { dayAndHour } from "@/components/enterprise/professional/time-parts";
import { workStatus, workText, type RequestRecord } from "@/components/enterprise/professional/work-parts";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { StatusBadge } from "@/components/workspace/status-badge";

const TONES = { APPROVED: "success", REJECTED: "danger", PENDING: "warning", CORRECTION_REQUESTED: "warning" } as const;
export const approvalStatus = (locale: ProfessionalErpLocale, status: string) => {
  const t = workText(locale);
  return status === "APPROVED" || status === "REJECTED" || status === "CANCELLED" || status === "CORRECTION_REQUESTED" ? t(`a.status.${status}`) : status === "RETURNED" ? t("a.status.CORRECTION_REQUESTED") : t("a.waiting");
};
export const approvalTone = (status: string) => TONES[status as keyof typeof TONES] || "neutral";

/** What was said about a request, and what came out of it: the tasks, then the decisions. */
export function RequestCoordinationPanel({ request, locale }: { request: RequestRecord; locale: ProfessionalErpLocale }) {
  const t = workText(locale);
  return <>
    <RecordSection title={t("r.exchange")} count={request.comments.length}>
      {request.comments.length ? <ol className="grid min-w-0 gap-2" data-request-exchange>{request.comments.map((comment) => <li key={comment.id} className={`min-w-0 max-w-[92%] rounded-group px-3 py-2 ${comment.mine ? "ml-auto bg-dtsc-selected" : "mr-auto bg-dtsc-soft"}`}>
        <p className="whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{comment.content}</p>
        <p className="mt-0.5 text-meta text-dtsc-muted">{[comment.mine ? t("r.you") : comment.author, dayAndHour(locale, comment.at)].filter(Boolean).join(" · ")}</p>
      </li>)}</ol> : <p className="text-meta text-dtsc-muted">{t("r.exchangeNone")}</p>}
    </RecordSection>
    {request.tasks.length ? <RecordSection title={t("r.tasks")} count={request.tasks.length}>
      <BusinessList ariaLabel={t("r.tasks")}>{request.tasks.map((task) => <BusinessListItem key={task.id} title={task.title} href={`/enterprise-modules/TASKS_OPERATIONS?task=${encodeURIComponent(task.id)}`} openLabel={t("open", { name: task.title })} meta={task.assigneeName || t("nobody")} status={<StatusBadge tone={task.status === "DONE" ? "success" : task.status === "BLOCKED" ? "danger" : "neutral"}>{workStatus(locale, task.status)}</StatusBadge>} />)}</BusinessList>
    </RecordSection> : null}
    {request.approvals.length ? <RecordSection title={t("r.approvals")} count={request.approvals.length}>
      <BusinessList ariaLabel={t("r.approvals")}>{request.approvals.map((approval) => { const name = t("r.approvalBy", { name: approval.approverName || "" }).trim(); return <BusinessListItem key={approval.id} title={name} href={`/enterprise-modules/VALIDATIONS?approval=${encodeURIComponent(approval.id)}`} openLabel={t("open", { name })} meta={professionalErpDate(approval.requestedAt, locale)} description={approval.comment || undefined} status={<StatusBadge tone={approvalTone(approval.status)}>{approvalStatus(locale, approval.status)}</StatusBadge>} />; })}</BusinessList>
    </RecordSection> : null}
  </>;
}
