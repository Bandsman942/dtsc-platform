import type { TicketPriority } from "@prisma/client";

/** Files of one ticket, from the customer and from DTSC together. */
export const SUPPORT_FILE_LIMIT = 10;

const firstResponseHours: Record<TicketPriority, number> = { LOW: 24, MEDIUM: 8, HIGH: 4, URGENT: 1 };
const resolutionHours: Record<TicketPriority, number> = { LOW: 120, MEDIUM: 72, HIGH: 24, URGENT: 8 };

export function calculateSupportSla(priority: TicketPriority, createdAt = new Date()) {
  return {
    firstResponseDueAt: new Date(createdAt.getTime() + firstResponseHours[priority] * 60 * 60 * 1000),
    resolutionDueAt: new Date(createdAt.getTime() + resolutionHours[priority] * 60 * 60 * 1000),
    firstResponseHours: firstResponseHours[priority],
    resolutionHours: resolutionHours[priority],
  };
}

export function supportSlaBreached(input: {
  now?: Date;
  dueAt?: Date | null;
  completedAt?: Date | null;
  pausedAt?: Date | null;
}) {
  if (!input.dueAt || input.pausedAt) return false;
  return (input.completedAt || input.now || new Date()).getTime() > input.dueAt.getTime();
}

type Timing = Pick<
  import("@prisma/client").SupportTicket,
  | "status"
  | "createdAt"
  | "priority"
  | "slaPausedAt"
  | "slaBreachedAt"
  | "slaFirstResponseDueAt"
  | "slaResolutionDueAt"
  | "firstRespondedAt"
  | "resolvedAt"
  | "closedAt"
>;

export function isCompleted(status: Timing["status"]) {
  return status === "RESOLVED" || status === "CLOSED";
}

/** A resolved ticket stays open to an answer for the number of days of the platform settings. */
export function supportClosesAt(ticket: Pick<Timing, "status" | "resolvedAt">, autoCloseDays: number) {
  return ticket.status === "RESOLVED" && ticket.resolvedAt ? new Date(ticket.resolvedAt.getTime() + autoCloseDays * 86_400_000) : null;
}

/** What the ticket is worth now: « Résolu » becomes « Clos » by itself once that time has passed. */
export function supportStatusNow(ticket: Pick<Timing, "status" | "resolvedAt">, autoCloseDays: number, now = new Date()): Timing["status"] {
  const closesAt = supportClosesAt(ticket, autoCloseDays);
  return closesAt && closesAt <= now ? "CLOSED" : ticket.status;
}

/** The date the team has to respect first. */
export function supportDueAt(ticket: Pick<Timing, "firstRespondedAt" | "slaFirstResponseDueAt" | "slaResolutionDueAt">) {
  const dates = [ticket.firstRespondedAt ? null : ticket.slaFirstResponseDueAt, ticket.slaResolutionDueAt].filter((date) => date !== null);
  return dates.length ? new Date(Math.min(...dates.map((date) => new Date(date).getTime()))) : null;
}

// Retain active time already spent when priority changes. A reopening starts a fresh cycle.
export function transitionTiming(
  before: Timing,
  next: { status: Timing["status"]; priority?: TicketPriority; pauseSla?: boolean },
  now: Date,
) {
  const priority = next.priority ?? before.priority;
  const completed = isCompleted(next.status);
  const reopening = isCompleted(before.status) && !completed;
  const target = calculateSupportSla(priority, reopening ? now : before.createdAt);
  const previous = calculateSupportSla(before.priority, before.createdAt);
  const pause = !completed && (next.pauseSla ?? Boolean(before.slaPausedAt));
  const elapsed = before.slaPausedAt && !pause ? Math.max(0, now.getTime() - before.slaPausedAt.getTime()) : 0;
  const move = (due: Date | null, old: Date, goal: Date) =>
    new Date(
      (!due || reopening ? goal.getTime() : due.getTime() + goal.getTime() - old.getTime()) +
        (reopening ? 0 : elapsed),
    );
  const firstRespondedAt = reopening ? null : before.firstRespondedAt;
  const resolvedAt = completed ? (isCompleted(before.status) ? (before.resolvedAt ?? now) : now) : null;
  const slaPausedAt = pause ? (before.slaPausedAt ?? now) : null;
  const slaResolutionDueAt = move(before.slaResolutionDueAt, previous.resolutionDueAt, target.resolutionDueAt);
  const slaFirstResponseDueAt = firstRespondedAt
    ? before.slaFirstResponseDueAt
    : move(before.slaFirstResponseDueAt, previous.firstResponseDueAt, target.firstResponseDueAt);
  // A deadline already missed stays missed when the ticket is put on hold now.
  const pausedAt = before.slaPausedAt ? slaPausedAt : null;
  const breached =
    supportSlaBreached({ dueAt: slaResolutionDueAt, completedAt: resolvedAt, pausedAt, now }) ||
    supportSlaBreached({
      dueAt: slaFirstResponseDueAt,
      completedAt: firstRespondedAt ?? resolvedAt,
      pausedAt,
      now,
    });
  return {
    status: next.status,
    priority,
    firstRespondedAt,
    resolvedAt,
    closedAt: next.status === "CLOSED" ? (before.closedAt ?? now) : null,
    slaFirstResponseDueAt,
    slaResolutionDueAt,
    slaPausedAt,
    slaBreachedAt: reopening ? null : (before.slaBreachedAt ?? (breached ? now : null)),
  };
}
