"use client";

import { Eye, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AssistanceStateBadge, AssistanceSubjectChoice } from "@/components/assistance/shared";
import { Button } from "@/components/ui/button";
import { ChoiceChip } from "@/components/workspace/view-switch";
import { ASSISTANCE_CONSENT, ASSISTANCE_CONSENT_VERSION, ASSISTANCE_HOURS, ASSISTANCE_SUBJECTS, isAssistanceSubject } from "@/lib/assistance/catalog";
import type { CompanyAssistance } from "@/lib/assistance/lists";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { formatUserDateTime } from "@/lib/user-format";
import { assistanceText } from "./assistance-copy";

type Props = { assistance: CompanyAssistance; organizationId: string; locale: "fr" | "en"; timezone: string; fromDtsc: boolean };
type Access = CompanyAssistance["accesses"][number];
const page = (access: string, number?: number) => `/enterprise-admin?section=assistance&assistance=${access}${number && number > 1 ? `&assistancePage=${number}` : ""}#enterprise-admin-assistance`;
const link = "inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";

/** At the top of the administration while a request waits, or while DTSC can see something. */
export function AssistanceBanner({ assistance, locale, timezone }: Pick<Props, "assistance" | "locale" | "timezone">) {
  const text = assistanceText(locale);
  const current = assistance.accesses.filter(({ state }) => state === "OPEN" || state === "WAITING");
  if (!current.length) return null;
  return (
    <div className="grid min-w-0 gap-2">
      {current.map((access) => (
        <p key={access.id} role="status" data-assistance-notice={access.state} className={`flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-group border px-4 py-2 text-sm text-dtsc-ink ${access.state === "OPEN" ? "border-dtsc-warning/25 bg-dtsc-warning-soft" : "border-dtsc-info/25 bg-dtsc-info-soft"}`}>
          <Eye className={`size-4 shrink-0 ${access.state === "OPEN" ? "text-dtsc-warning" : "text-dtsc-info"}`} aria-hidden="true" />
          <span className="min-w-0 flex-1 basis-56 break-words">{access.state === "OPEN" ? text("bannerOpen", access.person, formatUserDateTime(access.endsAt!, { locale, timezone })) : text("bannerAsk", access.person)}</span>
          <Link href={page(access.id)} prefetch={false} className={link}>{text("see")}</Link>
        </p>
      ))}
    </div>
  );
}

/** Where the company answers DTSC, stops an access, and reads again what was opened. */
export function AssistancePanel({ assistance, organizationId, locale, timezone, fromDtsc }: Props) {
  const text = assistanceText(locale);
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const when = (value: string) => formatUserDateTime(value, { locale, timezone });
  const { accesses, canAnswer, report } = assistance;
  const waiting = accesses.filter(({ state }) => state === "WAITING");
  const past = accesses.filter(({ state }) => state !== "WAITING");

  async function send(id: string, body: Record<string, unknown>, done: "accepted" | "declined" | "stopped") {
    if (pending) return;
    setPending(id);
    const response = await fetch(`/api/enterprise/${organizationId}/assistance`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) }).catch(() => null);
    const code = response?.ok ? null : (await response?.json().catch(() => null) as { reasonCode?: string } | null)?.reasonCode;
    setPending(null);
    if (response?.ok) toastSuccess(text(done));
    else toastError(text(code === "ALREADY_ANSWERED" ? "answered" : "failed"));
    if (response?.ok || code === "ALREADY_ANSWERED") router.refresh();
  }
  function accept(event: FormEvent<HTMLFormElement>, access: Access) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const subjects = data.getAll("subjects").filter(isAssistanceSubject);
    if (!subjects.length) { toastError(text("choose")); return; }
    void send(access.id, { action: "accept", subjects, hours: Number(data.get("hours")), locale }, "accepted");
  }
  async function stop(access: Access) {
    const { confirmed } = await confirmSensitiveAction({ title: text("stopTitle"), description: text("stopText", access.person), confirmLabel: text("stop"), cancelLabel: text("cancel"), tone: "warning" });
    if (confirmed) await send(access.id, { action: "end" }, "stopped");
  }

  if (!accesses.length) return <p className="text-body text-dtsc-muted">{text("none")}</p>;
  return (
    <div data-assistance-panel className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
      {waiting.map((access) => (
        <form key={access.id} data-assistance-request={access.id} onSubmit={(event) => accept(event, access)} className="grid min-w-0 gap-5 rounded-group border border-dtsc-border bg-dtsc-surface p-4 sm:p-5">
          <div className="min-w-0 space-y-2">
            <h3 className="break-words text-heading text-dtsc-ink">{text("asks", access.person)}</h3>
            <p className="max-w-[68ch] whitespace-pre-wrap break-words text-body text-dtsc-ink [overflow-wrap:anywhere]">{access.reason}</p>
            {access.ticket ? <p className="break-words text-meta text-dtsc-muted">{text("ticket", access.ticket)}</p> : null}
            <p className="text-meta text-dtsc-muted">{text("answerBy", when(access.answerBy))}</p>
          </div>
          {canAnswer ? <>
            <AssistanceSubjectChoice subjects={access.subjects} checked={access.subjects} locale={locale} legend={text("subjects")} />
            <Hours locale={locale} />
            <p className="flex max-w-[68ch] items-start gap-2 text-sm text-dtsc-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span className="min-w-0">{ASSISTANCE_CONSENT[ASSISTANCE_CONSENT_VERSION][locale === "en" ? 1 : 0]}</span></p>
            <div data-responsive-actions className="flex flex-wrap gap-2">
              <Button type="submit" disabled={Boolean(pending)}>{text("accept")}</Button>
              <Button type="button" variant="outline" disabled={Boolean(pending)} onClick={() => void send(access.id, { action: "decline" }, "declined")}>{text("decline")}</Button>
            </div>
          </> : <p className="text-sm text-dtsc-warning">{text(fromDtsc ? "onlyCompany" : "onlyAdministrator")}</p>}
        </form>
      ))}
      {past.length ? <ul aria-label={text("requests")} className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
        {past.map((access) => {
          const shown = report?.accessId === access.id ? report : null;
          const decided = access.decidedBy && access.decidedAt ? text(access.state === "DECLINED" ? "declinedBy" : "acceptedBy", access.decidedBy, when(access.decidedAt)) : null;
          return (
            <li key={access.id} data-assistance-access={access.state} className="min-w-0 space-y-2 py-4">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="break-words text-body font-semibold text-dtsc-ink">{access.person} · {access.subjects.map((subject) => ASSISTANCE_SUBJECTS[subject].label[locale === "en" ? 1 : 0]).join(", ")}</p>
                  <p className="max-w-[68ch] break-words text-meta text-dtsc-ink [overflow-wrap:anywhere]">{access.reason}</p>
                  <p className="break-words text-meta text-dtsc-muted">{[when(access.createdAt), decided, access.state === "OPEN" ? text("openUntil", when(access.endsAt!)) : access.closedBy && access.closedAt ? text("closedBy", access.closedBy, when(access.closedAt)) : null].filter(Boolean).join(" · ")}</p>
                  <AssistanceStateBadge state={access.state} locale={locale} />
                </div>
                {access.state === "OPEN" && canAnswer ? <Button type="button" variant="outline" disabled={Boolean(pending)} onClick={() => void stop(access)}>{text("stop")}</Button> : null}
              </div>
              {access.decidedAt && access.state !== "DECLINED" ? (
                shown ? <Link href="/enterprise-admin?section=assistance#enterprise-admin-assistance" prefetch={false} scroll={false} className={link}>{text("hide")}</Link>
                  : access.views ? <Link href={page(access.id)} prefetch={false} scroll={false} className={link}>{text("report")} : {access.views === 1 ? text("oneView") : text("views", access.views)}</Link>
                    : <p className="text-meta text-dtsc-muted">{text("noView")}</p>
              ) : null}
              {shown ? <>
                <ol aria-label={text("report")} data-assistance-report className="min-w-0 divide-y divide-dtsc-border rounded-group border border-dtsc-border px-3">
                  {shown.views.map((view) => <li key={view.id} className="flex min-w-0 flex-wrap justify-between gap-x-4 py-2 text-sm"><span className="min-w-0 break-words text-dtsc-ink [overflow-wrap:anywhere]">{[isAssistanceSubject(view.subject) ? ASSISTANCE_SUBJECTS[view.subject].label[locale === "en" ? 1 : 0] : null, view.screen, view.record].filter(Boolean).join(" · ")}</span><span className="text-dtsc-muted tabular-nums">{when(view.at)}</span></li>)}
                  {shown.views.length ? null : <li className="py-3 text-sm text-dtsc-muted">{text("noView")}</li>}
                </ol>
                {shown.pages > 1 ? <nav aria-label={text("report")} className="flex flex-wrap items-center gap-4 text-sm text-dtsc-muted">
                  {shown.page > 1 ? <Link href={page(access.id, shown.page - 1)} prefetch={false} scroll={false} className={link}>{text("previous")}</Link> : null}
                  <span className="tabular-nums">{text("page", shown.page, shown.pages)}</span>
                  {shown.page < shown.pages ? <Link href={page(access.id, shown.page + 1)} prefetch={false} scroll={false} className={link}>{text("next")}</Link> : null}
                </nav> : null}
              </> : null}
            </li>
          );
        })}
      </ul> : null}
    </div>
  );
}

function Hours({ locale }: { locale: "fr" | "en" }) {
  const text = assistanceText(locale);
  const [hours, setHours] = useState<number>(ASSISTANCE_HOURS[1]);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-meta font-medium text-dtsc-ink">{text("hours")}</legend>
      <input type="hidden" name="hours" value={hours} />
      <div className="flex flex-wrap gap-2">{ASSISTANCE_HOURS.map((value) => <ChoiceChip key={value} name="assistance-hours" checked={hours === value} onChange={() => setHours(value)}>{value === 1 ? text("hour") : text("someHours", value)}</ChoiceChip>)}</div>
    </fieldset>
  );
}
