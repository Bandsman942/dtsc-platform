import { StatusBadge } from "@/components/workspace/status-badge";
import type { SupportDataset } from "@/lib/console/console-support";
import { isCompleted, supportDueAt } from "@/lib/support-sla";
import { formatUserDateTime } from "@/lib/user-format";
import { label, supportText, type SupportLocale } from "./support-copy";

type Timed = Pick<SupportDataset["tickets"][number], "status" | "priority" | "firstRespondedAt" | "slaFirstResponseDueAt" | "slaResolutionDueAt" | "slaPausedAt">;

export function ticketState(ticket: Timed, now = Date.now()) {
  const finished = isCompleted(ticket.status);
  const waiting = !finished && Boolean(ticket.slaPausedAt);
  const due = finished || waiting ? null : supportDueAt(ticket);
  return { finished, waiting, due, late: Boolean(due && due.getTime() < now) };
}

/** « 2 j 4 h », « 3 h 20 min », « 12 min ». */
function duration(milliseconds: number, locale: SupportLocale) {
  const minutes = Math.max(1, Math.round(milliseconds / 60_000));
  const [days, hours] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60)];
  if (days) return `${days} ${locale === "en" ? "d" : "j"}${hours ? ` ${hours} h` : ""}`;
  return hours ? `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ""}` : `${minutes} min`;
}

/** Whose turn it is, the date to respect, and the priority only when it stands out. */
export function TicketStateBadges({ ticket, state, staff, locale, timezone, now }: { ticket: Timed; state: ReturnType<typeof ticketState>; staff: boolean; locale: SupportLocale; timezone: string; now?: number }) {
  const text = supportText(locale);
  const { finished, waiting, due, late } = state;
  return (
    <>
      {waiting
        ? <StatusBadge tone={staff ? "neutral" : "warning"}>{text(staff ? "turnCustomer" : "turnYou")}</StatusBadge>
        : <StatusBadge tone={finished ? "success" : "info"}>{label(ticket.status, locale)}</StatusBadge>}
      {!finished && ["HIGH", "URGENT"].includes(ticket.priority) ? <StatusBadge tone={ticket.priority === "URGENT" ? "danger" : "warning"}>{text("priority", label(ticket.priority, locale).toLocaleLowerCase(locale))}</StatusBadge> : null}
      {due && (staff || !late) ? (
        <StatusBadge tone={late ? "danger" : "neutral"}>
          {late && now ? text("late", duration(now - due.getTime(), locale)) : text(late ? "lateSince" : "due", formatUserDateTime(due, { locale, timezone }, { year: undefined }))}
        </StatusBadge>
      ) : null}
    </>
  );
}
