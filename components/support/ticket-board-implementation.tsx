"use client";

import { Inbox, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/workspace/empty-state";
import { LinkRow } from "@/components/workspace/link-row";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import type { SupportDataset, SupportFilters } from "@/lib/console/console-support";
import { formatRelativeUserDateTime } from "@/lib/user-format";
import { label, supportText, type SupportLocale, type SupportText } from "./support-copy";
import { SupportPagination } from "./support-pagination";
import { TicketDetail } from "./ticket-detail";
import { ticketState, TicketStateBadges } from "./ticket-state";

type Props = {
  dataset: SupportDataset;
  filters: SupportFilters;
  canManage: boolean;
  currentUserId: string;
  locale: SupportLocale;
  timezone: string;
  consoleView?: boolean;
  /** Search and filters of the Console, in place of the plain search. */
  tools?: ReactNode;
  /** Page of the company of the open ticket. */
  companyHref?: string;
  /** Asking the company of the open ticket to see its space. */
  assistance?: ReactNode;
  pageNavigation?: ReactNode;
};

/** The list of tickets, and the open one beside it on a wide screen. */
export function TicketBoard({ dataset, filters, canManage, currentUserId, locale, timezone, consoleView = false, tools, companyHref, assistance, pageNavigation }: Props) {
  const { tickets, pagination, detail, summary, view, views } = dataset;
  const staff = consoleView || canManage;
  const text = supportText(locale);
  const path = consoleView ? "/admin/support" : "/support";
  const [now, setNow] = useState<number>();
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, []);
  const focus = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!detail?.id) return;
    focus.current?.focus({ preventScroll: true });
    focus.current?.scrollIntoView({ block: "start" });
  }, [detail?.id, filters.messageId]);

  function href(change: { ticketId?: string; queue?: string; page?: number; eventPage?: number }) {
    const query = new URLSearchParams();
    const next: Record<string, unknown> = { ...filters, queue: view, page: pagination.page, ticketId: undefined, messageId: undefined, eventPage: undefined, ...change };
    // Another view starts at its first page, and « late » is a view by itself.
    if (change.queue) { next.page = undefined; next.overdueOnly = undefined; }
    for (const [key, value] of Object.entries(next)) {
      if (!value || (key === "page" && value === 1) || key === "pageSize") continue;
      query.set(key === "assignedToDtscUserId" ? "assignedTo" : key === "overdueOnly" ? "overdue" : key, value === true ? (key === "open" ? "1" : "true") : String(value));
    }
    return `${path}?${query}${next.ticketId ? "#support-detail" : "#tickets"}`;
  }
  const hiddenFilters = !tools && Boolean(filters.search || filters.status || filters.priority || filters.category || filters.from || filters.until);
  const viewLabel = (id: string) => text(`${staff ? "view" : "own"}_${id}` as SupportText);

  return (
    <div data-ticket-board className="min-w-0 scroll-mt-24 space-y-3 text-dtsc-ink">
      <div className={detail ? "hidden min-w-0 space-y-3 lg:block" : "min-w-0 space-y-3"}>
        {tools ?? (
          <form action={`${path}#tickets`} role="search" className="flex min-w-0 gap-2">
            {view === "all" ? null : <input type="hidden" name="queue" value={view} />}
            <Input type="search" name="search" defaultValue={filters.search} maxLength={120} enterKeyHint="search" autoComplete="off" aria-label={text("searchLabel")} placeholder={text("search")} />
            <Button type="submit" variant="outline" size="icon" aria-label={text("searchAction")}><Search aria-hidden="true" /></Button>
            {hiddenFilters ? <Button asChild variant="outline" size="icon"><Link href={`${path}#tickets`} aria-label={text("clearFilters")}><X aria-hidden="true" /></Link></Button> : null}
          </form>
        )}
        <FilterRail label={text("views")}>
          {views.map(({ id, count }) => <FilterChip key={id} href={href({ queue: id })} active={id === view}>{viewLabel(id)} <span className="tabular-nums">{count}</span></FilterChip>)}
        </FilterRail>
      </div>
      {filters.ticketId && !detail ? <p role="alert" className="text-sm text-dtsc-danger">{text("unavailable")}</p> : null}
      <div className={detail ? "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.6fr)]" : "min-w-0"}>
        <div className={detail ? "hidden min-w-0 lg:block" : "min-w-0"}>
          {tickets.length ? (
            <div data-ticket-list className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
              {tickets.map((ticket) => {
                const state = ticketState(ticket, now);
                const writer = ticket.lastMessage && (ticket.lastMessage.fromCustomer ? text(staff ? "lastCustomer" : "lastYou") : text("lastDtsc"));
                const last = ticket.lastMessage ? `${writer}, ${formatRelativeUserDateTime(ticket.lastMessage.at, { locale, timezone })}` : formatRelativeUserDateTime(ticket.createdAt, { locale, timezone });
                return (
                  <div key={ticket.id} data-ticket-row={ticket.id} className={detail?.id === ticket.id ? "bg-dtsc-selected" : undefined}>
                    <LinkRow
                      href={href({ ticketId: ticket.id })}
                      title={ticket.subject}
                      meta={<>{[...(staff ? [ticket.user.name, ticket.organization?.name] : []), label(ticket.category, locale)].filter(Boolean).join(" · ")}<span className="block">{last}</span></>}
                      badges={<>
                        <TicketStateBadges ticket={ticket} state={state} staff={staff} locale={locale} timezone={timezone} now={now} />
                        {ticket.free && !state.finished ? <StatusBadge>{text("nobody")}</StatusBadge> : null}
                      </>}
                    />
                  </div>
                );
              })}
            </div>
          ) : <EmptyState icon={Inbox} title={text(filters.search ? "emptySearch" : staff && view === "todo" ? "emptyTodo" : "empty")} />}
          {pageNavigation ?? <SupportPagination page={pagination.page} pageCount={pagination.totalPages} query={{ ...filters, queue: view }} locale={locale} path={path} />}
          {staff && summary.sample ? <p className="mt-3 text-meta text-dtsc-muted">{text("satisfaction", summary.rating ?? "—", summary.rated, summary.averageResolutionHours ?? "—", summary.sample)}</p> : null}
        </div>
        {detail ? (
          <article id="support-detail" data-ticket-id={detail.id} ref={focus} tabIndex={-1} className="min-w-0 scroll-mt-28 pb-[calc(5rem+env(safe-area-inset-bottom))] outline-none">
            <TicketDetail
              key={detail.id} ticket={detail} assignees={dataset.assignees} eventPage={dataset.eventPage} messageId={filters.messageId} now={now}
              canManage={canManage} staff={staff} currentUserId={currentUserId} locale={locale} timezone={timezone} companyHref={companyHref} assistance={assistance}
              backHref={href({})} eventHref={(page) => href({ ticketId: detail.id, eventPage: page > 1 ? page : undefined })}
            />
          </article>
        ) : null}
      </div>
    </div>
  );
}
