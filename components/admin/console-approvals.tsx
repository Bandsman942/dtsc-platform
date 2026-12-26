"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { ConsoleRecord } from "@/components/admin/console-record";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { consoleFetch } from "@/lib/client-console-fetch";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { ApprovalChange } from "@/lib/console/approvals/rule";
import type { ApprovalDecision, ApprovalItem } from "@/lib/console/approvals/service";
import { translate } from "@/lib/i18n";
import { formatUserDateTime } from "@/lib/user-format";

export type ApprovalView = Omit<ApprovalItem, "changes"> & { changes: Array<ApprovalChange & { beforeText: string | null; afterText: string | null }> };
type Kind = "decide" | "asked" | "closed";

const TONES: Record<ApprovalItem["status"], StatusBadgeTone> = { PENDING: "warning", APPROVED: "success", REJECTED: "danger", CANCELED: "neutral", EXPIRED: "neutral", OBSOLETE: "neutral" };

/** The requests of a second approval: one line each, then a record with what changes, why, and who asks. */
export function ConsoleApprovals({ items, kind, openId, timezone, label }: { items: ApprovalView[]; kind: Kind; openId?: string; timezone: string; label: string }) {
  const { locale } = useConsoleCopy();
  const router = useRouter();
  const t = useCallback((key: string, values: Record<string, string> = {}) => Object.entries(values).reduce((copy, [name, value]) => copy.replaceAll(`{${name}}`, value), translate(locale, `console.approvals.${key}`)), [locale]);
  const [selectedId, setSelectedId] = useState<string | null>(items.some((item) => item.id === openId) ? openId ?? null : null);
  const [sending, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = sending || refreshing;
  const [close] = useState(() => () => setSelectedId(null));
  const selected = items.find((item) => item.id === selectedId) || null;
  const date = (value: string) => formatUserDateTime(value, { locale, timezone });

  async function answer(item: ApprovalView, decision: ApprovalDecision) {
    if (busy) return;
    const copy = decision === "APPROVE"
      ? { title: t("approveTitle"), description: t("approveText"), confirmLabel: t("approve"), tone: "default" as const }
      : decision === "REJECT"
        ? { title: t("rejectTitle"), description: t("rejectText", { author: item.author }), confirmLabel: t("reject"), tone: "danger" as const, reason: { label: t("rejectReason"), minLength: 3 } }
        : { title: t("takeBackTitle"), description: t("takeBackText", { post: item.post || "CEO" }), confirmLabel: t("takeBack"), tone: "warning" as const };
    const confirmed = await confirmSensitiveAction({ ...copy, cancelLabel: t("cancel") });
    if (!confirmed.confirmed) return;
    setBusy(true);
    const response = await consoleFetch("/api/admin/access", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, decision, ...(confirmed.reason ? { note: confirmed.reason.slice(0, 500) } : {}) }),
    }).catch(() => null);
    const body = await response?.json().catch(() => null) as { ok?: boolean; reasonCode?: string; conflict?: string; message?: string } | null;
    setBusy(false);
    if (body?.reasonCode === "IDENTITY_NOT_CONFIRMED") { toastError(body.message || t("outcomes.ERROR")); return; }
    const key = body?.conflict === "LAST_ADMIN_PROTECTED" ? "LAST_ADMIN_PROTECTED" : body?.reasonCode || "ERROR";
    const known = ["APPROVED", "REJECTED", "CANCELED", "OBSOLETE", "EXPIRED", "CLOSED", "DENIED", "NOT_FOUND", "PENDING", "LAST_ADMIN_PROTECTED"].includes(key) ? key : "ERROR";
    if (body?.ok) toastSuccess(t(`outcomes.${known}`));
    else toastError(t(`outcomes.${known}`));
    if (known !== "ERROR" && known !== "PENDING" && known !== "LAST_ADMIN_PROTECTED") {
      // The answered request leaves the refreshed list, and its record closes with it. Closing first would go back in
      // the history and drop the refresh.
      startRefresh(() => router.refresh());
    }
  }

  return (
    <>
      <ul aria-label={label} data-console-approvals={kind} className="divide-y divide-dtsc-border">
        {items.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => setSelectedId(item.id)} className="flex min-h-14 w-full min-w-0 items-center gap-3 py-3 text-left transition-colors hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus">
              <span className="min-w-0 flex-1">
                <strong className="block break-words text-body font-semibold text-dtsc-ink">{t(`actions.${item.action}`)}</strong>
                <span className="block break-words text-meta text-dtsc-muted">{item.target} · {kind === "decide" ? t("askedBy", { author: item.author }) : kind === "asked" ? (item.post ? t("waitingFor", { post: item.post }) : t("nobody")) : date(item.decidedAt || item.expiresAt)}</span>
              </span>
              {kind === "closed" ? <StatusBadge tone={TONES[item.status]}>{t(`statuses.${item.status}`)}</StatusBadge> : null}
              <ChevronRight className="size-5 shrink-0 text-dtsc-muted" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <ConsoleRecord
        open={Boolean(selected)}
        title={selected ? t(`actions.${selected.action}`) : ""}
        subtitle={selected?.target}
        onClose={close}
        status={selected ? <StatusBadge tone={TONES[selected.status]}>{t(`statuses.${selected.status}`)}</StatusBadge> : null}
        facts={selected ? [
          { label: t("author"), value: selected.author },
          { label: t("askedOn"), value: date(selected.createdAt) },
          ...(selected.status === "PENDING" ? [{ label: t("expiresOn"), value: date(selected.expiresAt) }] : []),
          ...(selected.decidedBy ? [{ label: t("decidedBy"), value: selected.decidedBy }] : []),
          ...(selected.decidedAt ? [{ label: t("decidedOn"), value: date(selected.decidedAt) }] : []),
        ] : []}
      >
        {selected ? (
          <>
            <dl className="divide-y divide-dtsc-border border-y border-dtsc-border" data-approval-changes>
              {selected.changes.map((change) => (
                <div key={change.field} className="grid min-w-0 gap-1 py-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-meta text-dtsc-muted">{t(`fields.${change.field}`)}</dt>
                  <dd className="flex min-w-0 flex-wrap items-center gap-2 break-words text-body font-semibold text-dtsc-ink">
                    <span className="min-w-0 break-words font-normal text-dtsc-muted"><span className="sr-only">{t("before")} : </span>{change.beforeText ?? t("notSet")}</span>
                    <ArrowRight className="size-4 shrink-0 text-dtsc-muted" aria-hidden="true" />
                    <span className="min-w-0 break-words"><span className="sr-only">{t("after")} : </span>{change.afterText ?? t("notSet")}</span>
                  </dd>
                </div>
              ))}
              <div className="grid min-w-0 gap-1 py-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-4">
                <dt className="text-meta text-dtsc-muted">{t("reason")}</dt>
                <dd className="min-w-0 whitespace-pre-wrap break-words text-body text-dtsc-ink">{selected.reason}</dd>
              </div>
              {selected.note ? (
                <div className="grid min-w-0 gap-1 py-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-meta text-dtsc-muted">{t("note")}</dt>
                  <dd className="min-w-0 whitespace-pre-wrap break-words text-body text-dtsc-ink">{selected.note}</dd>
                </div>
              ) : null}
            </dl>
            {kind === "decide" ? (
              <>
                <p className="text-meta text-dtsc-muted">{t("nothingYet")}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" className="min-h-11" disabled={busy} onClick={() => void answer(selected, "APPROVE")}>{t("approve")}</Button>
                  <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void answer(selected, "REJECT")}>{t("reject")}</Button>
                </div>
              </>
            ) : null}
            {kind === "asked" ? <Button type="button" variant="outline" className="min-h-11 justify-self-start" disabled={busy} onClick={() => void answer(selected, "CANCEL")}>{t("takeBack")}</Button> : null}
          </>
        ) : null}
      </ConsoleRecord>
    </>
  );
}
