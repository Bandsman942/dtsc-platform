import { Prisma, TicketPriority, TicketStatus } from "@prisma/client";
import {
  buildConsolePagination,
  normalizeConsoleSearch,
  parseConsolePagination,
} from "@/lib/console/console-pagination";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { supportAgents } from "@/lib/support-access";
import { SUPPORT_FILE_LIMIT, supportClosesAt, supportDueAt, supportStatusNow } from "@/lib/support-sla";

type Where = Prisma.SupportTicketWhereInput;
/** The views of the list. « À traiter » is DTSC's turn, « Attend le client » is the customer's. */
export const SUPPORT_VIEWS = ["todo", "waiting", "late", "mine", "free", "done", "all"] as const;
export type SupportView = (typeof SUPPORT_VIEWS)[number];
/** Above this many open tickets, the list is sorted by resolution date only. */
const SORTED_IN_MEMORY = 1000;
export type SupportFilters = {
  page?: string | number;
  pageSize?: string | number;
  search?: string;
  open?: boolean;
  status?: TicketStatus;
  priority?: TicketPriority;
  organizationId?: string;
  assignedToDtscUserId?: string;
  overdueOnly?: boolean;
  queue?: string;
  from?: string;
  until?: string;
  ticketId?: string;
  messageId?: string;
  category?: string;
  eventPage?: string;
};
type Scope = { userId: string; canManage: boolean; visibility: Where; staff: boolean };
const messageFields = {
  id: true,
  createdAt: true,
  updatedAt: true,
  content: true,
  deletedAt: true,
  user: { select: { id: true, name: true, role: true } },
  replyTo: { select: { id: true, content: true, deletedAt: true, user: { select: { name: true } } } },
} satisfies Prisma.TicketMessageSelect;
const listFields = {
  id: true,
  userId: true,
  subject: true,
  status: true,
  priority: true,
  createdAt: true,
  updatedAt: true,
  category: true,
  firstRespondedAt: true,
  slaFirstResponseDueAt: true,
  slaResolutionDueAt: true,
  slaPausedAt: true,
  resolvedAt: true,
  closedAt: true,
  user: { select: { name: true } },
  assignedToDtscUserId: true,
  messages: { where: { deletedAt: null }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { userId: true, createdAt: true } },
  _count: { select: { messages: true, attachments: true } },
} satisfies Prisma.SupportTicketSelect;

function day(value?: string, offset = 0) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) return undefined;
  return new Date(d.getTime() + offset * 86400000);
}
/** Without a view in the address, DTSC sees what it has to do. A search or a link to a wider set shows every ticket, like the customer's own list. */
export function supportView(input: SupportFilters, staff: boolean): SupportView {
  const asked = SUPPORT_VIEWS.find((view) => view === input.queue);
  if (asked && (staff || !["mine", "free"].includes(asked))) return asked;
  if (input.overdueOnly) return "late";
  const filtered = input.open || input.status || input.search || input.from || input.until || input.organizationId || input.assignedToDtscUserId;
  return staff && !filtered ? "todo" : "all";
}

/** `closed`: what is resolved before this date counts as closed. */
export function supportWhere(input: SupportFilters, scope: Scope, now: Date, closed?: Date) {
  const search = normalizeConsoleSearch(input.search, 120);
  const active: Where = { status: { in: ["OPEN", "IN_PROGRESS"] } };
  const overdue: Where = {
    ...active,
    slaPausedAt: null,
    OR: [
      { slaFirstResponseDueAt: { lt: now }, firstRespondedAt: null },
      { slaResolutionDueAt: { lt: now }, resolvedAt: null },
    ],
  };
  const parts: Where[] = [scope.visibility];
  if (input.open) parts.push(active);
  if (input.status === "RESOLVED" && closed) parts.push({ status: "RESOLVED", resolvedAt: { gt: closed } });
  else if (input.status === "CLOSED" && closed) parts.push({ OR: [{ status: "CLOSED" }, { status: "RESOLVED", resolvedAt: { lte: closed } }] });
  else if (input.status) parts.push({ status: input.status });
  if (input.priority) parts.push({ priority: input.priority });
  if (input.category) parts.push({ category: input.category });
  const gte = day(input.from),
    lt = day(input.until, 1);
  if (gte || lt) parts.push({ createdAt: { gte, lt } });
  if (scope.staff) {
    if (input.organizationId) parts.push({ organizationId: input.organizationId });
    if (input.assignedToDtscUserId) parts.push({ assignedToDtscUserId: input.assignedToDtscUserId });
  }
  if (search) {
    const contains = { contains: search, mode: "insensitive" as const };
    const or: Where[] = [
      { id: contains },
      { subject: contains },
      { description: contains },
      { category: contains },
      { resolution: contains },
      { messages: { some: { deletedAt: null, content: contains } } },
    ];
    if (scope.staff)
      or.push({ user: { OR: [{ name: contains }, { email: contains }] } }, { organization: { name: contains } });
    parts.push({ OR: or });
  }
  const views: Record<SupportView, Where> = {
    todo: { ...active, slaPausedAt: null },
    waiting: { ...active, slaPausedAt: { not: null } },
    late: overdue,
    mine: { ...active, assignedToDtscUserId: scope.userId },
    free: { ...active, assignedToDtscUserId: null },
    done: { status: { in: ["RESOLVED", "CLOSED"] } },
    all: {},
  };
  return { where: { AND: parts }, active, overdue, views };
}

export async function getConsoleSupportDataset(input: SupportFilters, scope: Scope) {
  const paging = parseConsolePagination({ ...input, defaultPageSize: 24, maxPageSize: 100 });
  const now = new Date();
  const { supportAutoCloseDays } = await getAppSettings();
  const { where: scoped, views } = supportWhere(input, scope, now, new Date(now.getTime() - supportAutoCloseDays * 86_400_000));
  const view = supportView(input, scope.staff);
  const where: Where = { AND: [scoped, views[view]] };
  const shownViews = SUPPORT_VIEWS.filter((id) => scope.staff || !["mine", "free", "late"].includes(id));
  const eventPage = Math.min(10000, Math.max(1, Math.trunc(Number(input.eventPage) || 1)));
  const focus = input.ticketId ? { AND: [scope.visibility, { id: input.ticketId }] } : undefined;
  const [totals, rating, resolvedRows, detail] = await Promise.all([
    Promise.all(shownViews.map((id) => prisma.supportTicket.count({ where: { AND: [scoped, views[id]] } }))),
    scope.staff
      ? prisma.supportTicket.aggregate({
          where: scoped,
          _avg: { satisfactionRating: true },
          _count: { satisfactionRating: true },
        })
      : null,
    scope.staff
      ? prisma.supportTicket.findMany({
          where: { AND: [scoped, { resolvedAt: { not: null }, status: { in: ["RESOLVED", "CLOSED"] } }] },
          select: { createdAt: true, resolvedAt: true },
          orderBy: [{ resolvedAt: "desc" }, { id: "desc" }],
          take: 1000,
        })
      : [],
    focus
      ? prisma.supportTicket.findFirst({
          where: focus,
          select: {
            ...listFields,
            description: true,
            resolution: true,
            satisfactionRating: true,
            satisfactionComment: true,
            escalationReason: scope.canManage,
            organization: scope.staff ? { select: { id: true, name: true, deletedAt: true } } : false,
            attachments: {
              select: { id: true, originalName: true, sizeBytes: true, mimeType: true },
              orderBy: { createdAt: "asc" },
              take: SUPPORT_FILE_LIMIT,
            },
            messages: { select: messageFields, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 21 },
            events: {
              // A note alone is not a step of the ticket. Older rows hold both: the team still reads them.
              where: scope.canManage ? {} : { OR: [{ internalNote: null }, { internalNote: "" }] },
              select: { id: true, status: true, priority: true, createdAt: true },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              skip: (eventPage - 1) * 10,
              take: 11,
            },
          },
        })
      : null,
  ]);
  const counts = Object.fromEntries(shownViews.map((id, index) => [id, totals[index]])) as Partial<Record<SupportView, number>>;
  const total = counts[view] ?? (await prisma.supportTicket.count({ where }));
  const pagination = buildConsolePagination(total, paging.page, paging.pageSize);
  const skip = (pagination.page - 1) * paging.pageSize;
  // Two dates decide of the order: the first answer as long as it is due, then the resolution.
  const byDate = scope.staff && ["todo", "late", "mine", "free"].includes(view);
  const urgentFirst = byDate && total <= SORTED_IN_MEMORY
    ? (await prisma.supportTicket.findMany({ where, select: { id: true, firstRespondedAt: true, slaFirstResponseDueAt: true, slaResolutionDueAt: true } }))
        .map((ticket) => ({ id: ticket.id, due: supportDueAt(ticket)?.getTime() ?? Infinity }))
        .sort((a, b) => (a.due === b.due ? a.id.localeCompare(b.id) : a.due - b.due))
        .slice(skip, skip + paging.take).map(({ id }) => id)
    : null;
  const [rows, assignees, assigned, anchor, notes] = await Promise.all([
    prisma.supportTicket.findMany({
      where: urgentFirst ? { id: { in: urgentFirst } } : where,
      select: { ...listFields, organization: scope.staff ? { select: { name: true } } : false },
      orderBy: byDate ? [{ slaResolutionDueAt: "asc" }, { id: "asc" }] : [{ updatedAt: "desc" }, { id: "desc" }],
      skip: urgentFirst ? 0 : skip,
      take: paging.take,
    }),
    detail && scope.canManage ? supportAgents() : [],
    detail?.assignedToDtscUserId
      ? prisma.user.findUnique({ where: { id: detail.assignedToDtscUserId }, select: { name: true } })
      : null,
    detail && input.messageId
      ? prisma.ticketMessage.findFirst({ where: { ticketId: detail.id, id: input.messageId }, select: messageFields })
      : null,
    // The notes of the team leave the server only for the people who answer tickets.
    detail && scope.canManage
      ? prisma.supportTicketEvent.findMany({
          where: { ticketId: detail.id, internalNote: { not: null }, NOT: { internalNote: "" } },
          select: { id: true, actorId: true, internalNote: true, createdAt: true },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 50,
        })
      : [],
  ]);
  const tickets = (urgentFirst ? urgentFirst.flatMap((id) => rows.find((row) => row.id === id) ?? []) : rows).map(({ messages, assignedToDtscUserId, ...ticket }) => ({
    ...ticket,
    status: supportStatusNow(ticket, supportAutoCloseDays, now),
    lastMessage: messages[0] ? { at: messages[0].createdAt, fromCustomer: messages[0].userId === ticket.userId } : null,
    mine: scope.staff && assignedToDtscUserId === scope.userId,
    free: scope.staff && !assignedToDtscUserId,
  }));
  const authors = notes.length ? await prisma.user.findMany({ where: { id: { in: notes.map(({ actorId }) => actorId) } }, select: { id: true, name: true } }) : [];
  const durations = resolvedRows.flatMap((r) =>
    r.resolvedAt && r.resolvedAt >= r.createdAt ? [r.resolvedAt.getTime() - r.createdAt.getTime()] : [],
  );
  return {
    tickets,
    pagination,
    assignees,
    detail: detail
      ? {
          ...detail,
          status: supportStatusNow(detail, supportAutoCloseDays, now),
          closesAt: supportClosesAt(detail, supportAutoCloseDays),
          notes: notes.map((note) => ({ id: note.id, content: note.internalNote ?? "", createdAt: note.createdAt, author: authors.find(({ id }) => id === note.actorId)?.name ?? "DTSC" })),
          assignedName: assigned?.name,
          anchor,
          assignedToDtscUserId: scope.canManage ? detail.assignedToDtscUserId : null,
        }
      : null,
    view,
    views: shownViews.map((id) => ({ id, count: counts[id] ?? 0 })),
    summary: {
      averageResolutionHours: durations.length
        ? Number((durations.reduce((a, b) => a + b, 0) / 3600000 / durations.length).toFixed(1))
        : null,
      rating: rating?._avg.satisfactionRating?.toFixed(1),
      rated: rating?._count.satisfactionRating ?? 0,
      sample: durations.length,
    },
    eventPage,
  };
}
export type SupportDataset = Awaited<ReturnType<typeof getConsoleSupportDataset>>;
