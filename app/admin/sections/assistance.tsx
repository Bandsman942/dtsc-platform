import { ArrowLeft, Eye, Search } from "lucide-react";
import Link from "next/link";
import { AssistanceClose } from "@/components/admin/assistance-request";
import { AssistanceStateBadge } from "@/components/assistance/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BusinessDetailField, BusinessDetailGrid } from "@/components/workspace/business-detail";
import { EmptyState } from "@/components/workspace/empty-state";
import { LinkRow } from "@/components/workspace/link-row";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip, FilterRail, ViewSwitch } from "@/components/workspace/view-switch";
import { noteAssistanceView, openAssistance } from "@/lib/assistance/access";
import { ASSISTANCE_SUBJECTS, isAssistanceSubject, type AssistanceSubject } from "@/lib/assistance/catalog";
import { ASSISTANCE_SCREENS, assistanceRecordLabel, assistanceScreen, readAssistance, type AssistanceRow } from "@/lib/assistance/reading";
import { getConsoleSectionHref } from "@/lib/console/console-routes";
import { formatUserDateTime } from "@/lib/user-format";
import type { ConsoleSectionContext } from "./context";

/**
 * What a company accepted to show, for the person it accepted (#1546). Read only: nothing here changes the company.
 * The agreement is checked first, the opening is written next, and only then is anything read.
 */
export default async function AssistancePage({ user, locale, t, params, canManage }: ConsoleSectionContext) {
  const say = (key: string, ...values: string[]) => values.reduce((text, value, index) => text.replaceAll(`{${index}}`, value), t(`console.assistance.${key}`));
  const index = locale === "en" ? 1 : 0;
  const time = (value: Date) => formatUserDateTime(value, { locale, timezone: user.timezone ?? undefined });
  const back = (href: string, label: string) => <Link href={href} prefetch={false} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><ArrowLeft className="size-4 shrink-0" aria-hidden="true" />{label}</Link>;
  const found = canManage ? await openAssistance(params.assistance!, user.id) : null;
  if (!found) return <div className="min-w-0 space-y-4">{back(getConsoleSectionHref("support"), say("toSupport"))}<EmptyState title={say("missing")} description={say("missingText")} /></div>;

  const { access, state, open, subjects } = found;
  const company = access.organization.name;
  const header = (
    <header className="min-w-0">
      {back(access.ticketId ? getConsoleSectionHref("support", { ticketId: access.ticketId }) : getConsoleSectionHref("support"), say(access.ticketId ? "toTicket" : "toSupport"))}
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <h2 className="break-words text-title text-dtsc-ink [overflow-wrap:anywhere]">{company}</h2>
          <p className="max-w-[68ch] break-words text-meta text-dtsc-muted">{access.reason}</p>
          <AssistanceStateBadge state={open || state !== "OPEN" ? state : "ENDED"} locale={locale} />
        </div>
        {state === "OPEN" || state === "WAITING" ? <AssistanceClose id={access.id} waiting={state === "WAITING"} /> : null}
      </div>
    </header>
  );
  if (!open) return (
    <article data-assistance-page="closed" className="min-w-0 space-y-6">
      {header}
      <EmptyState title={say(state === "WAITING" ? "waiting" : state === "DECLINED" ? "declined" : "closed")} description={state === "WAITING" ? say("waitingText", time(access.answerBy)) : say("closedText")} />
    </article>
  );

  const subject: AssistanceSubject = isAssistanceSubject(params.subject) && subjects.includes(params.subject) ? params.subject : subjects[0];
  const screen = assistanceScreen(subject, params.screen);
  const recordId = params.record?.slice(0, 80) || undefined;
  const search = params.search?.trim().slice(0, 60) || undefined;
  const label = await assistanceRecordLabel(subject, { organizationId: access.organizationId, screen, recordId });
  await noteAssistanceView(access.id, { subject, screen, recordId, recordLabel: label ?? (search ? `« ${search} »` : null) });
  const reading = await readAssistance(subject, { organizationId: access.organizationId, screen, recordId, search, page: params.page, viewer: { locale, timezone: user.timezone } });

  const href = (change: Record<string, string | undefined>) => getConsoleSectionHref("support", { assistance: access.id, subject, screen, ...change });
  const screens = Object.entries(ASSISTANCE_SCREENS[subject]) as [string, readonly [string, string]][];
  const facts = (rows: { label: string; value: string }[]) => <BusinessDetailGrid className="grid-cols-2 lg:grid-cols-4">{rows.map((row) => <BusinessDetailField key={row.label} label={row.label} value={row.value} />)}</BusinessDetailGrid>;
  const lines = (rows: AssistanceRow[], name: string, opens: boolean) => (
    <div role="group" aria-label={name} className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
      {rows.map((row, position) => opens && row.id && ["members", "invoices", "orders", "quotes", "purchases"].includes(screen)
        ? <LinkRow key={row.id} href={href({ record: row.id })} title={row.title} meta={row.meta.join(" · ")} badges={row.status ? <StatusBadge>{row.status}</StatusBadge> : undefined} />
        : <div key={row.id ?? position} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 py-3"><div className="min-w-0 flex-1 basis-64"><p className="break-words text-body font-medium text-dtsc-ink [overflow-wrap:anywhere]">{row.title}</p>{row.meta.length ? <p className="break-words text-meta text-dtsc-muted [overflow-wrap:anywhere]">{row.meta.join(" · ")}</p> : null}</div>{row.status ? <StatusBadge tone={row.tone}>{row.status}</StatusBadge> : null}</div>)}
    </div>
  );
  const screenName = ASSISTANCE_SCREENS[subject][screen as keyof (typeof ASSISTANCE_SCREENS)[typeof subject]] as readonly [string, string];

  return (
    <article data-assistance-page="open" className="min-w-0 space-y-5">
      {header}
      <p role="status" data-assistance-banner className="flex min-w-0 items-start gap-2 rounded-group border border-dtsc-warning/25 bg-dtsc-warning-soft px-4 py-3 text-sm text-dtsc-ink"><Eye className="mt-0.5 size-4 shrink-0 text-dtsc-warning" aria-hidden="true" /><span className="min-w-0 break-words">{say("banner", company, time(access.endsAt!))}</span></p>
      <div className="grid min-w-0 gap-3">
        <FilterRail label={say("subjects")}>{subjects.map((item) => <FilterChip key={item} href={getConsoleSectionHref("support", { assistance: access.id, subject: item })} active={item === subject}>{ASSISTANCE_SUBJECTS[item].label[index]}</FilterChip>)}</FilterRail>
        {screens.length > 1 ? <ViewSwitch label={say("screens")} items={screens.map(([id, words]) => ({ label: words[index], href: href({ screen: id }), active: id === screen }))} /> : null}
      </div>
      {reading.record !== undefined ? (
        <section data-assistance-record className="min-w-0 space-y-5">
          {back(href({}), screenName[index])}
          {reading.record ? <>
            <div className="flex min-w-0 flex-wrap items-center gap-3"><h3 className="min-w-0 break-words text-heading text-dtsc-ink [overflow-wrap:anywhere]">{reading.record.title}</h3>{reading.record.status ? <StatusBadge>{reading.record.status}</StatusBadge> : null}</div>
            {facts(reading.record.facts)}
            <div className="min-w-0 space-y-2"><h4 className="text-body font-semibold text-dtsc-ink">{reading.record.rowsTitle}</h4>{reading.record.rows.length ? lines(reading.record.rows, reading.record.rowsTitle, false) : <p className="text-body text-dtsc-muted">{say("empty")}</p>}</div>
          </> : <EmptyState title={say("recordMissing")} />}
        </section>
      ) : (
        <section className="min-w-0 space-y-4">
          {reading.facts ? facts(reading.facts) : null}
          {reading.searchable ? (
            <form action="/admin/support" role="search" className="flex min-w-0 max-w-xl gap-2">
              <input type="hidden" name="assistance" value={access.id} /><input type="hidden" name="subject" value={subject} /><input type="hidden" name="screen" value={screen} />
              <Input type="search" name="search" defaultValue={search} maxLength={60} enterKeyHint="search" autoComplete="off" aria-label={say("search")} placeholder={say("search")} />
              <Button type="submit" variant="outline" size="icon" aria-label={say("searchAction")}><Search aria-hidden="true" /></Button>
            </form>
          ) : null}
          {reading.total !== undefined ? <p className="text-meta text-dtsc-muted">{say(reading.total > 1 ? "results" : "result", String(reading.total))}</p> : null}
          {reading.rows?.length ? lines(reading.rows, screenName[index], true) : <EmptyState title={say("empty")} />}
          {(reading.pages ?? 1) > 1 ? (
            <nav aria-label={say("pages")} className="flex min-w-0 flex-wrap items-center gap-3 text-sm text-dtsc-muted">
              {reading.page! > 1 ? <Button asChild variant="outline"><Link href={href({ search, page: String(reading.page! - 1) })} prefetch={false}>{say("previous")}</Link></Button> : null}
              <span className="tabular-nums">{say("page", String(reading.page), String(reading.pages))}</span>
              {reading.page! < reading.pages! ? <Button asChild variant="outline"><Link href={href({ search, page: String(reading.page! + 1) })} prefetch={false}>{say("next")}</Link></Button> : null}
            </nav>
          ) : null}
        </section>
      )}
    </article>
  );
}
