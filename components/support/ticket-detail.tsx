"use client";

import { ArrowLeft, MessageSquarePlus, Paperclip } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { BusinessDetailHeader, BusinessDetailSection } from "@/components/workspace/business-detail";
import { ChoiceChip } from "@/components/workspace/view-switch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { SupportDataset } from "@/lib/console/console-support";
import { isCompleted } from "@/lib/support-sla";
import { formatUserDateTime } from "@/lib/user-format";
import { errorCopy, label, supportText, type SupportLocale } from "./support-copy";
import { TicketComments } from "./ticket-comments";
import { TicketManagement } from "./ticket-management";
import { ticketState, TicketStateBadges } from "./ticket-state";

type Detail = NonNullable<SupportDataset["detail"]>;
const LONG_REQUEST = 600;
const RATINGS = ["5", "4", "3", "2", "1"];

export function TicketDetail({ ticket, assignees, eventPage, messageId, now, canManage, staff, currentUserId, locale, timezone, companyHref, assistance, backHref, eventHref }: {
  ticket: Detail;
  assignees: SupportDataset["assignees"];
  eventPage: number;
  messageId?: string;
  now?: number;
  canManage: boolean;
  staff: boolean;
  currentUserId: string;
  locale: SupportLocale;
  timezone: string;
  companyHref?: string;
  assistance?: ReactNode;
  backHref: string;
  eventHref: (page: number) => string;
}) {
  const text = supportText(locale);
  const date = (value: Date | string) => formatUserDateTime(value, { locale, timezone });
  const owner = ticket.userId === currentUserId;
  const finished = isCompleted(ticket.status);
  const reopenUntil = ticket.closesAt && ticket.status === "RESOLVED" ? date(ticket.closesAt) : null;
  const long = ticket.description.length > LONG_REQUEST;
  const link = "inline-flex min-h-11 items-center text-sm font-medium text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";
  const step = (name: "firstAnswer" | "resolution", done: Date | null, due: Date | null) => done || due ? (
    <p>{text(name)} : {done ? text("doneOn", date(done)) : text(ticket.slaPausedAt ? "dueBefore" : "dueOn", date(due!))}</p>
  ) : null;

  return (
    <div className="min-w-0 space-y-5">
      <Link href={backHref} className={`${link} gap-2 rounded-control px-1 lg:hidden`}><ArrowLeft className="size-4 shrink-0" aria-hidden="true" />{text("back")}</Link>
      <BusinessDetailHeader
        eyebrow={`#${ticket.id.slice(-8)} · ${label(ticket.category, locale)} · ${date(ticket.createdAt)}`}
        title={ticket.subject}
        summary={(
          <span className="block min-w-0 space-y-2">
            {staff ? <span className="block break-words">{ticket.user.name}{ticket.organization ? <> · {companyHref ? <Link href={companyHref} className="font-medium text-dtsc-blue underline underline-offset-4">{ticket.organization.name}</Link> : ticket.organization.name}</> : null}</span> : null}
            <span className="flex min-w-0 flex-wrap gap-1.5"><TicketStateBadges ticket={ticket} state={ticketState(ticket, now)} staff={staff} locale={locale} timezone={timezone} now={now} /></span>
            <span className="block text-meta">{ticket.assignedName ? text("inCharge", ticket.assignedName) : text("nobody")}</span>
          </span>
        )}
        actions={canManage ? <TicketManagement key={String(ticket.updatedAt)} ticket={ticket} assignees={assignees} currentUserId={currentUserId} locale={locale} /> : undefined}
      />

      <BusinessDetailSection title={text(owner ? "ownRequest" : "request")} className="border-t-0 pt-0">
        <p className="max-w-[68ch] whitespace-pre-wrap break-words text-body text-dtsc-ink [overflow-wrap:anywhere]">{long ? `${ticket.description.slice(0, LONG_REQUEST).trimEnd()}…` : ticket.description}</p>
        {long ? <details className="mt-1"><summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-dtsc-blue">{text("readMore")}</summary><p className="max-w-[68ch] whitespace-pre-wrap break-words text-body text-dtsc-ink [overflow-wrap:anywhere]">{ticket.description}</p></details> : null}
        {ticket.attachments.length ? (
          <ul aria-label={text("files")} className="mt-3 flex min-w-0 flex-wrap gap-2">
            {ticket.attachments.map((file) => {
              const url = `/api/support/tickets/${ticket.id}/attachments/${file.id}`;
              return (
                <li key={file.id} className="min-w-0 max-w-full">
                  <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-control border border-dtsc-border bg-dtsc-surface px-2 text-sm text-dtsc-ink hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
                    {file.mimeType.startsWith("image/") ? <Image alt="" width={32} height={32} unoptimized src={url} className="size-8 shrink-0 rounded object-cover" /> : <Paperclip className="size-4 shrink-0 text-dtsc-muted" aria-hidden="true" />}
                    <span className="truncate">{file.originalName}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        ) : null}
      </BusinessDetailSection>

      {assistance}

      {finished && ticket.resolution && !ticket.messages.some((message) => message.content === ticket.resolution) ? (
        <div className="min-w-0 rounded-group border border-dtsc-success/25 bg-dtsc-success-soft p-4">
          <p className="text-meta font-semibold text-dtsc-success">{text("resolution")}</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-body text-dtsc-ink [overflow-wrap:anywhere]">{ticket.resolution}</p>
        </div>
      ) : null}

      <TicketComments
        ticketId={ticket.id} initialComments={ticket.messages} notes={ticket.notes} anchor={ticket.anchor} messageId={messageId} total={ticket._count.messages}
        files={ticket.attachments.length} currentUserId={currentUserId} canManage={canManage} owner={owner} assignees={assignees} locale={locale} timezone={timezone}
        mayAnswer={owner ? !finished || Boolean(reopenUntil) : canManage && !finished} reopens={finished}
      />
      {finished && owner ? (
        <div className="min-w-0 space-y-3">
          <p className="text-sm text-dtsc-muted">{reopenUntil ? text("resolvedOwner", reopenUntil) : text("closedOwner")}</p>
          {reopenUntil ? null : <Button asChild variant="outline"><Link href="/support?create=1#new-ticket"><MessageSquarePlus aria-hidden="true" />{text("newRequest")}</Link></Button>}
        </div>
      ) : null}
      {finished && canManage && !owner ? <p className="text-sm text-dtsc-muted">{reopenUntil ? text("resolvedStaff", reopenUntil) : text("closedStaff")}</p> : null}
      {finished && owner ? <TicketRating ticket={ticket} locale={locale} /> : null}
      {staff && !owner && ticket.satisfactionRating ? <p className="text-sm text-dtsc-ink">{text("customerRating", ticket.satisfactionRating)}{ticket.satisfactionComment ? ` · ${ticket.satisfactionComment}` : ""}</p> : null}

      <details open={eventPage > 1 || undefined} className="min-w-0 border-t border-dtsc-border pt-2 text-sm text-dtsc-muted">
        <summary className="min-h-11 cursor-pointer py-3 font-medium text-dtsc-ink">{text("history")}</summary>
        <div className="space-y-2 pb-2">
          {step("firstAnswer", ticket.firstRespondedAt, ticket.slaFirstResponseDueAt)}
          {step("resolution", ticket.resolvedAt, ticket.slaResolutionDueAt)}
          <ol className="space-y-1.5 border-l-2 border-dtsc-border pl-3">
            {ticket.events.slice(0, 10).map((event) => <li key={event.id}>{date(event.createdAt)} · {label(event.status, locale)} · {text("priority", label(event.priority, locale).toLocaleLowerCase(locale))}</li>)}
          </ol>
          <div className="flex flex-wrap gap-4">
            {eventPage > 1 ? <Link href={eventHref(eventPage - 1)} className={link}>{text("newer")}</Link> : null}
            {ticket.events.length > 10 ? <Link href={eventHref(eventPage + 1)} className={link}>{text("older")}</Link> : null}
          </div>
        </div>
      </details>
    </div>
  );
}

function TicketRating({ ticket, locale }: { ticket: Detail; locale: SupportLocale }) {
  const text = supportText(locale);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [rating, setRating] = useState(ticket.satisfactionRating ? String(ticket.satisfactionRating) : "");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !rating) return;
    setPending(true);
    const comment = String(new FormData(event.currentTarget).get("comment") ?? "");
    const response = await fetch(`/api/support/tickets/${ticket.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rating: Number(rating), comment }) }).catch(() => null);
    setPending(false);
    if (response?.ok) { toastSuccess(text("rated")); router.refresh(); } else toastError(errorCopy(response?.status ?? 0, locale === "en"));
  }
  return (
    <BusinessDetailSection title={text("rate")}>
      <form onSubmit={submit} className="grid min-w-0 max-w-2xl gap-3">
        <fieldset className="min-w-0"><legend className="sr-only">{text("rating")}</legend><div className="flex flex-wrap gap-2">{RATINGS.map((value) => <ChoiceChip key={value} name="rating" checked={rating === value} onChange={() => setRating(value)}>{value}/5</ChoiceChip>)}</div></fieldset>
        <FormField label={text("comment")}><Input multiline rows={3} name="comment" maxLength={500} defaultValue={ticket.satisfactionComment ?? ""} /></FormField>
        <Button type="submit" disabled={pending || !rating} className="justify-self-start">{pending ? text("sending") : text("sendRating")}</Button>
      </form>
    </BusinessDetailSection>
  );
}
