"use client";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Clock3, MessageCircle, Paperclip, Search, Star, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { isCompleted } from "@/lib/support-sla";
import type { SupportDataset, SupportFilters } from "@/lib/console/console-support";
import {
  categories,
  control,
  errorCopy,
  label,
  mainAction,
  priorities,
  statuses,
  type SupportLocale,
} from "./support-copy";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import { SupportPagination } from "./support-pagination";
import { TicketComments } from "./ticket-comments";

type Row = SupportDataset["tickets"][number];
type Detail = NonNullable<SupportDataset["detail"]>;
type Props = {
  dataset: SupportDataset;
  filters: SupportFilters;
  canManage: boolean;
  currentUserId: string;
  locale: SupportLocale;
  timezone: string;
  consoleView?: boolean;
  /** Console: the company the list is filtered on, and the page of the company of the open ticket. */
  companyFilter?: string | null;
  companyHref?: string;
  pageNavigation?: React.ReactNode;
};

function ticketVisuals(ticket: Row, now = Date.now()) {
  const complete = isCompleted(ticket.status);
  const paused = !complete && Boolean(ticket.slaPausedAt);
  const due = ticket.firstRespondedAt
    ? ticket.slaResolutionDueAt
    : (ticket.slaFirstResponseDueAt ?? ticket.slaResolutionDueAt);
  const late =
    !complete &&
    !paused &&
    [ticket.slaResolutionDueAt, ...(!ticket.firstRespondedAt ? [ticket.slaFirstResponseDueAt] : [])].some(
      (d) => d && new Date(d).getTime() < now,
    );
  const color = complete
    ? "text-emerald-700 dark:text-emerald-300"
    : late || ticket.priority === "URGENT"
      ? "text-rose-700 dark:text-rose-300"
      : paused || ticket.priority === "HIGH"
        ? "text-amber-800 dark:text-amber-300"
        : "text-dtsc-blue";
  return { due, late, paused, color, complete };
}
function time(value: Date | string | null, locale: SupportLocale, timezone: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone: timezone });
}
function Deadline({
  ticket,
  locale,
  timezone,
  now,
}: {
  now?: number;
  ticket: Row;
  locale: SupportLocale;
  timezone: string;
}) {
  const { due, paused, complete, late, color } = ticketVisuals(ticket, now);
  const en = locale === "en";
  const minutes = now && due ? Math.ceil(Math.abs(new Date(due).getTime() - now) / 60000) : 0;
  return (
    <span className={"inline-flex flex-wrap items-center gap-1 text-xs font-semibold " + color}>
      <Clock3 size={14} aria-hidden />
      {complete
        ? time(ticket.resolvedAt, locale, timezone)
        : paused
          ? en
            ? "Paused"
            : "Suspendu"
          : !due
            ? en
              ? "No deadline"
              : "Sans échéance"
            : (late ? (en ? "Overdue" : "En retard") : en ? "Due" : "Échéance") +
              " · " +
              time(due, locale, timezone) +
              (minutes ? " · " + Math.floor(minutes / 60) + " h " + (minutes % 60) + " min" : "")}
    </span>
  );
}

export function TicketBoard({
  dataset,
  filters,
  canManage,
  currentUserId,
  locale,
  timezone,
  consoleView = false,
  companyFilter,
  companyHref,
  pageNavigation,
}: Props) {
  const { tickets, pagination, detail, summary } = dataset;
  const en = locale === "en",
    staff = consoleView || canManage;
  const path = consoleView ? "/admin/support" : "/support";
  const router = useRouter();
  const [now, setNow] = useState<number>();
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 60000);
    return () => clearInterval(timer);
  }, []);
  const focus = useRef<HTMLElement>(null);
  useEffect(() => {
    if (detail?.id) {
      focus.current?.focus({ preventScroll: true });
      focus.current?.scrollIntoView({ block: "start" });
    }
  }, [detail?.id, filters.messageId]);
  function href(ticketId?: string, page = pagination.page, events = 1) {
    const q = new URLSearchParams();
    for (const [key, value] of Object.entries({
      ...filters,
      page,
      ticketId,
      eventPage: events > 1 ? events : undefined,
      messageId: undefined,
    })) {
      if (value && key !== "overdueOnly")
        q.set(key === "assignedToDtscUserId" ? "assignedTo" : key, String(value));
    }
    if (filters.overdueOnly) q.set("overdue", "true");
    return path + "?" + q.toString() + (ticketId ? "#support-detail" : "#tickets");
  }
  const withoutCompany = href().replace(/([?&])organizationId=[^&#]*&?/, "$1");
  const field = (name: "priority" | "status" | "category", caption: string, items: string[]) => (
    <label className="grid min-w-0 gap-1">
      {caption}
      <select className={control} name={name} defaultValue={filters[name] || ""}>
        <option value="">{en ? "All" : "Tous"}</option>
        {items.map((x) => (
          <option key={x} value={x}>
            {label(x, locale)}
          </option>
        ))}
      </select>
    </label>
  );
  const filtered = Object.entries(filters).some(([key, value]) => value && !["page", "pageSize", "ticketId", "messageId", "eventPage"].includes(key));
  return (
    <div className="min-w-0 scroll-mt-24 space-y-4 text-dtsc-ink [overflow-wrap:anywhere]">
      <form
        key={JSON.stringify(filters)}
        action={path + "#tickets"}
        className={
          (detail ? "hidden lg:grid " : "grid ") + "min-w-0 grid-cols-[minmax(0,1fr)] gap-2 text-xs font-semibold"
        }
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1 basis-56">
            <Search aria-hidden className="absolute left-3 top-3 size-5 text-slate-600 dark:text-slate-300" />
            <input
              type="search"
              name="search"
              aria-label={en ? "Search tickets" : "Rechercher des tickets"}
              maxLength={120}
              className={control + " pl-10"}
              defaultValue={filters.search}
              placeholder={en ? "Reference, subject or message" : "Référence, objet ou message"}
            />
          </label>
          <Button className={mainAction}>{en ? "Search" : "Rechercher"}</Button>
        </div>
        <div className="flex min-w-0 flex-wrap items-start gap-x-3">
        <details
          className="min-w-0 flex-1 basis-56"
          open={Boolean(
            filters.category ||
              filters.status ||
              filters.priority ||
              filters.from ||
              filters.until ||
              filters.queue ||
              filters.overdueOnly,
          )}
        >
          <summary className="w-fit cursor-pointer py-3 text-sm text-dtsc-blue">
            {en ? "Filters" : "Filtres"} · {pagination.total} {en ? "results" : "résultats"}
          </summary>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {field("status", en ? "Status" : "Statut", statuses)}
            {field("priority", en ? "Priority" : "Priorité", priorities)}
            {field("category", en ? "Topic" : "Rubrique", categories)}
            <label>
              {en ? "From (UTC)" : "Du (UTC)"}
              <input type="date" name="from" className={control} defaultValue={filters.from} />
            </label>
            <label>
              {en ? "Through (UTC)" : "Au (UTC)"}
              <input type="date" name="until" className={control} defaultValue={filters.until} />
            </label>
            <label>
              {en ? "Queue" : "File"}
              <select name="queue" className={control} defaultValue={filters.overdueOnly ? "late" : filters.queue}>
                <option value="">{en ? "All" : "Toutes"}</option>
                {staff && (
                  <>
                    <option value="mine">{en ? "Assigned to me" : "À moi"}</option>
                    <option value="free">{en ? "Unassigned" : "Non assignés"}</option>
                  </>
                )}
                <option value="late">{en ? "Overdue" : "En retard"}</option>
              </select>
            </label>
            {filters.organizationId && (
              <input type="hidden" name="organizationId" value={filters.organizationId} />
            )}
            {filters.assignedToDtscUserId && (
              <input type="hidden" name="assignedTo" value={filters.assignedToDtscUserId} />
            )}
            <Button className={mainAction}>{en ? "Apply filters" : "Appliquer les filtres"}</Button>
          </div>
        </details>
        {filtered && (
          <Link
            href={path + "#tickets"}
            className="inline-flex min-h-11 items-center px-2 text-sm text-dtsc-blue hover:underline"
          >
            {en ? "Reset" : "Réinitialiser"}
          </Link>
        )}
        </div>
      </form>
      {companyFilter && !detail ? (
        <FilterRail label={en ? "Applied filters" : "Filtres appliqués"}>
          <FilterChip href={withoutCompany} removeLabel={(en ? "Remove the company filter: " : "Retirer le filtre sur l’entreprise : ") + companyFilter}>
            {(en ? "Company: " : "Entreprise : ") + companyFilter}
          </FilterChip>
        </FilterRail>
      ) : null}
      {filters.ticketId && !detail && (
        <p role="alert">{en ? "Ticket unavailable." : "Ce ticket est indisponible."}</p>
      )}
      <div
        className={
          "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 " +
          (detail ? "lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.6fr)]" : "")
        }
      >
        <div className={(detail ? "hidden lg:block " : "") + "min-w-0"}>
          <ul className="divide-y divide-dtsc-border border-y border-dtsc-border">
            {tickets.map((ticket) => (
              <li key={ticket.id}>
                <Link
                  prefetch={false}
                  href={href(ticket.id)}
                  aria-current={detail?.id === ticket.id ? "page" : undefined}
                  className={
                    "grid min-w-0 gap-2 border-l-4 p-3 hover:bg-dtsc-soft focus-visible:outline-2 motion-safe:transition-colors " +
                    (detail?.id === ticket.id ? "border-dtsc-blue bg-dtsc-soft" : "border-transparent")
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                    <span className={ticketVisuals(ticket).color}>
                      {label(ticket.status, locale)} · {label(ticket.priority, locale)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                      <MessageCircle size={15} aria-hidden />
                      {ticket._count.messages}
                      {ticket._count.attachments > 0 && (
                        <>
                          <Paperclip size={15} aria-hidden />
                          {ticket._count.attachments}
                        </>
                      )}
                    </span>
                  </div>
                  <strong className="line-clamp-2 text-base">{ticket.subject}</strong>
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    {staff ? [ticket.user.name, ticket.organization?.name, ""].filter((part) => part !== undefined).join(" · ") : ""}
                    {label(ticket.category, locale)} · #{ticket.id.slice(-8)}
                  </span>
                  <Deadline now={now} ticket={ticket} locale={locale} timezone={timezone} />
                </Link>
              </li>
            ))}
          </ul>
          {!tickets.length && (
            <p className="py-8 text-center text-slate-600 dark:text-slate-300">
              {en ? "No tickets in this view." : "Aucun ticket dans cette vue."}
            </p>
          )}
          {pageNavigation ?? (
            <SupportPagination
              page={pagination.page}
              pageCount={pagination.totalPages}
              query={filters}
              locale={locale}
              path={path}
            />
          )}
          {staff && (
          <p className="mt-3 text-meta text-dtsc-muted">
            {en ? "Satisfaction" : "Satisfaction"} · {summary.rating ?? "—"}/5 ({summary.rated}) ·{" "}
            {en ? "Resolution average, latest completed tickets" : "Délai moyen sur les derniers tickets terminés"}{" "}
            ({summary.sample}) · {summary.averageResolutionHours ?? "—"} h
          </p>
        )}
        </div>
        {detail && (
          <article
            id="support-detail"
            data-ticket-id={detail.id}
            ref={focus}
            tabIndex={-1}
            className="min-w-0 scroll-mt-28 space-y-4 pb-[calc(5rem+env(safe-area-inset-bottom))] outline-none"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href={href()}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-dtsc-blue"
              >
                <ArrowLeft size={18} />
                {en ? "Tickets" : "Liste des tickets"}
              </Link>
              <Button type="button" variant="outline" onClick={() => router.refresh()}>
                <RefreshCw />
                {en ? "Refresh" : "Actualiser"}
              </Button>
            </div>
            <header className="space-y-2">
              <p className={"text-xs font-semibold " + ticketVisuals(detail).color}>
                #{detail.id.slice(-8)} · {label(detail.status, locale)} · {label(detail.priority, locale)} ·{" "}
                {label(detail.category, locale)}
              </p>
              <h2 className="text-xl font-bold">{detail.subject}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {detail.user.name}
                {detail.organization ? <> · {companyHref ? <Link href={companyHref} className="font-semibold text-dtsc-blue underline">{detail.organization.name}</Link> : detail.organization.name}</> : null} · {time(detail.createdAt, locale, timezone)} ·{" "}
                {detail.assignedName || (en ? "Awaiting assignment" : "En attente d’affectation")}
              </p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{detail.description}</p>
              <Deadline now={now} ticket={detail} locale={locale} timezone={timezone} />
            </header>
            <details className="border-y border-dtsc-border py-2 text-sm">
              <summary className="cursor-pointer py-2 font-semibold">
                {en ? "Timeline and deadlines" : "Historique et délais"} · {timezone}
              </summary>
              <p>
                {en ? "First response" : "Première réponse"} · {time(detail.firstRespondedAt, locale, timezone)} /{" "}
                {time(detail.slaFirstResponseDueAt, locale, timezone)}
              </p>
              <p>
                {en ? "Resolution" : "Résolution"} · {time(detail.resolvedAt, locale, timezone)} /{" "}
                {time(detail.slaResolutionDueAt, locale, timezone)}
              </p>
              {detail.events.slice(0, 10).map((evt) => (
                <div className="my-2 border-l-2 border-dtsc-border pl-3" key={evt.id}>
                  {time(evt.createdAt, locale, timezone)} · {label(evt.status, locale)} ·{" "}
                  {label(evt.priority, locale)}
                  {canManage && evt.internalNote && (
                    <p className="whitespace-pre-wrap bg-amber-500/10 p-2">
                      {en ? "Internal note" : "Note interne"} · {evt.internalNote}
                    </p>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-3">
                {dataset.eventPage > 1 && (
                  <Link href={href(detail.id, pagination.page, dataset.eventPage - 1)}>
                    {en ? "Newer" : "Plus récents"}
                  </Link>
                )}
                {detail.events.length > 10 && (
                  <Link href={href(detail.id, pagination.page, dataset.eventPage + 1)}>
                    {en ? "Older" : "Plus anciens"}
                  </Link>
                )}
              </div>
            </details>
            <div className="flex min-w-0 flex-wrap gap-2">
              {detail.attachments.map((file) => {
                const url = "/api/support/tickets/" + detail.id + "/attachments/" + file.id;
                return (
                  <a
                    key={file.id}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-lg bg-dtsc-soft p-2 text-sm text-dtsc-blue"
                  >
                    {file.mimeType.startsWith("image/") ? (
                      <Image
                        alt=""
                        width={48}
                        height={48}
                        unoptimized
                        src={url}
                        className="size-12 rounded-lg object-cover"
                      />
                    ) : (
                      <Paperclip size={18} />
                    )}
                    <span className="truncate">{file.originalName}</span>
                  </a>
                );
              })}
            </div>
            {detail.resolution && (
              <p className="whitespace-pre-wrap border-l-4 border-emerald-500 bg-emerald-500/10 p-3">
                {en ? "Resolution" : "Résolution"} · {detail.resolution}
              </p>
            )}
            <TicketComments
              key={"comments-" + detail.id}
              ticketId={detail.id}
              initialComments={detail.messages}
              currentUserId={currentUserId}
              canManage={canManage}
              assignees={dataset.assignees}
              locale={locale}
              timezone={timezone}
              anchor={detail.anchor}
              messageId={filters.messageId}
              total={detail._count.messages}
              writable={!isCompleted(detail.status) && (canManage || detail.userId === currentUserId)}
            />
            <TicketActions
              key={"actions-" + detail.id}
              ticket={detail}
              canManage={canManage}
              locale={locale}
              assignees={dataset.assignees}
              owner={detail.userId === currentUserId}
            />
          </article>
        )}
      </div>
    </div>
  );
}

function TicketActions({
  ticket,
  locale,
  canManage,
  owner,
  assignees,
}: {
  ticket: Detail;
  locale: SupportLocale;
  canManage: boolean;
  owner: boolean;
  assignees: SupportDataset["assignees"];
}) {
  const router = useRouter();
  const en = locale === "en";
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");

  const [failed, setFailed] = useState<File[]>([]);
  const completed = isCompleted(ticket.status);
  const base = "/api/support/tickets/" + ticket.id;
  async function submit(e: FormEvent<HTMLFormElement>, action: "rating" | "manage" | "upload") {
    e.preventDefault();
    if (pending) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setNotice("");
    try {
      if (action === "upload") {
        const files = failed.length
          ? failed
          : data.getAll("photo").filter((f): f is File => typeof f !== "string" && f.size > 0);
        if (!files.length || files.length + ticket.attachments.length > 5)
          throw new Error(
            en ? "Select up to five files in total." : "Sélectionnez au maximum cinq fichiers au total.",
          );
        for (let i = 0; i < files.length; i++) {
          const body = new FormData();
          body.append("photo", files[i]);
          const res = await fetch(base + "/attachments", { method: "POST", body }).catch(() => null);
          if (!res?.ok) {
            setFailed(files.slice(i));
            throw new Error(files[i].name + " · " + errorCopy(res?.status || 0, en));
          }
        }
        setFailed([]);
        form.reset();
      } else {
        const manage = action === "manage";
        const res = await fetch(base, {
          method: manage ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            manage
              ? {
                  ...Object.fromEntries(data),
                  pauseSla: data.has("pauseSla"),
                  version: new Date(ticket.updatedAt).toISOString(),
                }
              : { comment: data.get("comment"), rating: Number(data.get("rating")) },
          ),
        });
        if (!res.ok) throw new Error(errorCopy(res.status, en, (await res.json().catch(() => null))?.reasonCode));
        if (manage) {
          setNote("");
          setReason("");
          form.reset();
        }
      }
      toastSuccess(en ? "Saved" : "Enregistré");
    } catch (error) {
      const message = error instanceof Error && !(error instanceof TypeError) ? error.message : errorCopy(0, en);
      setNotice(message);
      toastError(message);
    } finally {
      setPending(false);
      router.refresh();
    }
  }
  return (
    <div className="min-w-0 space-y-3 text-sm">
      {notice && (
        <p role="alert" className="font-semibold text-rose-700 dark:text-rose-300">
          {notice}
        </p>
      )}
      {owner && ticket.attachments.length < 5 && !completed && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => submit(e, "upload")}>
          <label className="grid min-w-0 flex-1 basis-48 gap-1">
            {en ? "Add images or PDF" : "Ajouter des images ou PDF"} · {5 - ticket.attachments.length} max · 8{" "}
            {en ? "MB" : "Mo"}
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className={control}
              name="photo"
              onChange={() => setFailed([])}
              required={!failed.length}
            />
          </label>
          <Button variant="outline" disabled={pending}>
            <Paperclip />
            {failed.length ? (en ? "Retry" : "Réessayer") + " (" + failed.length + ")" : en ? "Attach" : "Joindre"}
          </Button>
        </form>
      )}
      {completed && owner && (
        <form onSubmit={(e) => submit(e, "rating")} className="grid min-w-0 gap-2">
          <label>
            {en ? "Rate the assistance" : "Évaluer l’assistance"}
            <select name="rating" required defaultValue={ticket.satisfactionRating || ""} className={control}>
              <option value="">—</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n}/5
                </option>
              ))}
            </select>
          </label>
          <label>
            {en ? "Feedback (optional)" : "Votre avis (facultatif)"}
            <textarea
              name="comment"
              className={control}
              maxLength={500}
              defaultValue={ticket.satisfactionComment ?? ""}
            />
          </label>
          <Button disabled={pending} className={mainAction}>
            <Star />
            {en ? "Send feedback" : "Envoyer mon avis"}
          </Button>
        </form>
      )}
      {canManage && ticket.satisfactionRating && (
        <p>
          {en ? "Customer rating" : "Avis client"} · {ticket.satisfactionRating}/5 · {ticket.satisfactionComment}
        </p>
      )}
      {canManage && (
        <details className="border-t border-dtsc-border py-2">
          <summary className="cursor-pointer py-3 font-semibold text-dtsc-blue">
            {en ? "Manage ticket" : "Traiter le ticket"}
          </summary>
          <form
            key={String(ticket.updatedAt)}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2"
            onSubmit={(e) => submit(e, "manage")}
          >
            <label>
              {en ? "Status" : "Statut"}
              <select name="status" className={control} defaultValue={ticket.status}>
                {statuses.map((x) => (
                  <option key={x} value={x}>
                    {label(x, locale)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {en ? "Priority" : "Priorité"}
              <select name="priority" className={control} defaultValue={ticket.priority}>
                {priorities.map((x) => (
                  <option key={x} value={x}>
                    {label(x, locale)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {en ? "Assign to" : "Affecter à"}
              <select
                name="assignedToDtscUserId"
                className={control}
                defaultValue={ticket.assignedToDtscUserId || ""}
              >
                <option value="">{en ? "Unassigned" : "Non assigné"}</option>
                {ticket.assignedToDtscUserId && !assignees.some((a) => a.id === ticket.assignedToDtscUserId) && (
                  <option value={ticket.assignedToDtscUserId}>{ticket.assignedName ?? "—"}</option>
                )}
                {assignees.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="pauseSla" defaultChecked={Boolean(ticket.slaPausedAt)} />
              {en ? "Pause deadlines" : "Suspendre les délais"}
            </label>
            <label>
              {en ? "Internal note" : "Note interne"}
              <textarea
                name="internalNote"
                maxLength={2000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={pending}
                className={control}
              />
            </label>
            <label>
              {en ? "Escalation reason" : "Motif d’escalade"}
              <textarea
                name="escalationReason"
                maxLength={1000}
                defaultValue={ticket.escalationReason ?? ""}
                className={control}
              />
            </label>
            <label className="sm:col-span-2">
              {en ? "Resolution shared with customer" : "Résolution visible par le client"}
              <textarea
                name="resolution"
                maxLength={2000}
                className={control}
                defaultValue={ticket.resolution ?? ""}
              />
            </label>
            <label className="sm:col-span-2">
              {en ? "Reason for update" : "Motif de la mise à jour"}
              <input
                name="reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                disabled={pending}
                minLength={3}
                maxLength={500}
                required
                className={control}
              />
            </label>
            <Button disabled={pending} className={mainAction}>
              {pending ? "…" : en ? "Save changes" : "Enregistrer"}
            </Button>
          </form>
        </details>
      )}
    </div>
  );
}
