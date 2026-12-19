import type { TicketPriority } from "@prisma/client";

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
  const breached =
    supportSlaBreached({ dueAt: slaResolutionDueAt, completedAt: resolvedAt, pausedAt: slaPausedAt, now }) ||
    supportSlaBreached({
      dueAt: slaFirstResponseDueAt,
      completedAt: firstRespondedAt ?? resolvedAt,
      pausedAt: slaPausedAt,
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
