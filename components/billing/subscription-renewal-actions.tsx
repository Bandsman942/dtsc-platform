"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarClock, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { toastError, toastSuccess, toastInfo } from "@/lib/client-toast";
import { getBillingRenewalState } from "@/lib/billing/workspace-state";
import { getSupportUrl } from "@/lib/domains";
import { fillExperienceTemplate, getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";

export type RenewalRequestSummary = {
  id: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  resolution: string | null;
  canViewInSupport: boolean;
};

export function SubscriptionRenewalActions({ scope, expiresAt, status, paidPlan, canManage, paymentAvailable, nowMs, openRequest, latestRequest, onlineOffersId }: {
  scope: "PERSONAL" | "ORGANIZATION";
  expiresAt: string | null;
  status: string;
  paidPlan: string | null;
  canManage: boolean;
  paymentAvailable: boolean;
  nowMs: number;
  openRequest?: RenewalRequestSummary | null;
  latestRequest?: RenewalRequestSummary | null;
  onlineOffersId: string;
}) {
  const router = useRouter();
  const locale = useAppLocale();
  const copy = getExperienceCopy(locale).renewal;
  const intlLocale = getIntlLocale(locale);
  const [optimisticRequest, setOptimisticRequest] = useState<{ id: string; canViewInSupport: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const { expired, days, expiring } = getBillingRenewalState(expiresAt, status, nowMs);
  const defaultOpenDate = new Date(nowMs).toISOString();
  const optimisticPending = optimisticRequest && latestRequest?.id !== optimisticRequest.id && openRequest?.id !== optimisticRequest.id;
  const activeRequest = openRequest || (optimisticPending ? { id: optimisticRequest.id, status: "OPEN", createdAt: defaultOpenDate, updatedAt: defaultOpenDate, resolution: null, canViewInSupport: optimisticRequest.canViewInSupport } : null);
  const shownRequest = activeRequest || latestRequest;
  const openStatus = Boolean(activeRequest);
  const statusLabel = shownRequest?.status === "IN_PROGRESS" ? copy.statusInProgress : shownRequest?.status === "RESOLVED" ? copy.statusResolved : shownRequest?.status === "CLOSED" ? copy.statusClosed : copy.statusOpen;

  async function requestManualRenewal() {
    if (submitting.current || !canManage || !paidPlan || openStatus) return;
    submitting.current = true;
    setPending(true);
    try {
      const response = await fetch("/api/billing/renewal-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope }) });
      const body = await response.json().catch(() => null) as { ticketId?: string; existing?: boolean; notificationPending?: boolean; canViewInSupport?: boolean; message?: string } | null;
      if (!response.ok || !body?.ticketId) { toastError(body?.message || copy.requestFailure); return; }
      setOptimisticRequest({ id: body.ticketId, canViewInSupport: body.canViewInSupport === true });
      if (body.notificationPending) toastInfo(copy.requestNotificationPending);
      else toastSuccess(body.existing ? copy.requestDuplicate : copy.requestSuccess);
      router.refresh();
    } catch { toastError(copy.serviceUnavailable); }
    finally { submitting.current = false; setPending(false); }
  }

  return (
    <div className={`min-w-0 max-w-full border-l-2 pl-3 py-2 ${expired ? "border-red-500" : expiring ? "border-amber-500" : "border-cyan-500"}`}>
      <div className="flex min-w-0 items-start gap-3">
        {expired ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-300" aria-hidden="true" /> : <CalendarClock className={`mt-0.5 h-5 w-5 shrink-0 ${expiring ? "text-amber-600 dark:text-amber-300" : "text-cyan-600 dark:text-cyan-300"}`} aria-hidden="true" />}
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className="break-words text-sm font-black text-dtsc-ink sm:text-base">{expired ? copy.expiresTitle : expiring && days !== null ? fillExperienceTemplate(copy.expiresIn, { days }) : copy.followupTitle}</h3>
          <p className="break-words text-sm leading-5 text-dtsc-muted">
            {paidPlan ? <>{fillExperienceTemplate(copy.paidPlan, { plan: paidPlan })}{" "}{expiresAt && days !== null ? fillExperienceTemplate(copy.dateEnd, { date: new Date(expiresAt).toLocaleDateString(intlLocale) }) : copy.dateMissing}{" "}{expired ? copy.expiredHelp : copy.activeHelp}</> : copy.paidRequired}
          </p>
          <p className="text-xs leading-5 text-dtsc-muted">{paidPlan ? copy.oneTimeNotice : copy.newSubscriptionHelp}</p>
          {shownRequest ? (
            <div role="status" className="min-w-0 space-y-1 border-l-2 border-dtsc-border pl-3 text-sm text-dtsc-ink">
              <p className="flex flex-wrap items-center gap-2 font-bold"><MailCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />{copy.historyTitle} · {statusLabel}</p>
              <p className="text-xs text-dtsc-muted">{fillExperienceTemplate(copy.requestDate, { date: new Date(shownRequest.createdAt).toLocaleDateString(intlLocale) })} · {fillExperienceTemplate(copy.requestUpdated, { date: new Date(shownRequest.updatedAt).toLocaleDateString(intlLocale) })}</p>
              {shownRequest.resolution ? <p className="break-words text-xs text-dtsc-muted">{fillExperienceTemplate(copy.resolution, { resolution: shownRequest.resolution })}</p> : null}
              {shownRequest.canViewInSupport ? <Link href={getSupportUrl(`/support?ticketId=${encodeURIComponent(shownRequest.id)}#tickets`)} className="inline-flex min-h-11 items-center text-sm font-bold text-dtsc-blue underline underline-offset-2 hover:text-cyan-700 dark:hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60">{copy.viewRequest}</Link> : <p className="text-xs text-dtsc-muted">{copy.otherRequester}</p>}
            </div>
          ) : null}
          {!canManage && scope === "ORGANIZATION" ? <p className="text-sm font-semibold text-dtsc-muted">{copy.noManage}</p> : null}
          {!paymentAvailable && paidPlan ? <p className="text-xs font-semibold text-dtsc-muted">{copy.onlineUnavailable}</p> : null}
          <div data-responsive-actions className="flex min-w-0 flex-wrap gap-2 pt-1">
            {canManage && paidPlan && !openStatus ? <Button type="button" size="sm" disabled={pending} onClick={() => void requestManualRenewal()} className="h-auto min-h-11 whitespace-normal text-left">{pending ? copy.sending : copy.manualAction}</Button> : null}
            {paymentAvailable && canManage ? <a href={`#${onlineOffersId}`} className="inline-flex min-h-11 max-w-full items-center rounded-xl border border-dtsc-border px-3 text-sm font-bold text-dtsc-ink transition hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60">{copy.onlineAction}</a> : null}
            <Button asChild type="button" variant="outline" size="sm" className="min-h-11"><Link href={getSupportUrl("/support")}>{copy.contact}</Link></Button>
          </div>
        </div>
      </div>
    </div>
  );
}
