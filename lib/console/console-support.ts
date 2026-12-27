import { Prisma, TicketPriority, TicketStatus } from "@prisma/client";
import {
  buildConsolePagination,
  normalizeConsoleSearch,
  parseConsolePagination,
} from "@/lib/console/console-pagination";
import { prisma } from "@/lib/prisma";
import { supportAgents } from "@/lib/support-access";

type Where = Prisma.SupportTicketWhereInput;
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
  _count: { select: { messages: true, attachments: true } },
} satisfies Prisma.SupportTicketSelect;

function day(value?: string, offset = 0) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) return undefined;
  return new Date(d.getTime() + offset * 86400000);
}
export function supportWhere(input: SupportFilters, scope: Scope, now: Date) {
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
  if (input.status) parts.push({ status: input.status });
  if (input.priority) parts.push({ priority: input.priority });
  if (input.category) parts.push({ category: input.category });
  const gte = day(input.from),
    lt = day(input.until, 1);
  if (gte || lt) parts.push({ createdAt: { gte, lt } });
  if (scope.staff) {
    if (input.organizationId) parts.push({ organizationId: input.organizationId });
    if (input.assignedToDtscUserId) parts.push({ assignedToDtscUserId: input.assignedToDtscUserId });
    if (input.queue === "mine") parts.push({ assignedToDtscUserId: scope.userId });
    if (input.queue === "free") parts.push({ assignedToDtscUserId: null });
  }
  if (input.overdueOnly || input.queue === "late") parts.push(overdue);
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
  return { where: { AND: parts }, active, overdue };
}

export async function getConsoleSupportDataset(input: SupportFilters, scope: Scope) {
  const paging = parseConsolePagination({ ...input, defaultPageSize: 24, maxPageSize: 100 });
  const { where, active, overdue } = supportWhere(input, scope, new Date());
  const count = (extra: Where) => prisma.supportTicket.count({ where: { AND: [where, extra] } });
  const eventPage = Math.min(10000, Math.max(1, Math.trunc(Number(input.eventPage) || 1)));
  const focus = input.ticketId ? { AND: [scope.visibility, { id: input.ticketId }] } : undefined;
  const [total, open, urgent, late, completed, rating, resolvedRows, detail] = await Promise.all([
    prisma.supportTicket.count({ where }),
    count(active),
    count({ ...active, priority: "URGENT" }),
    count(overdue),
    count({ status: { in: ["RESOLVED", "CLOSED"] } }),
    scope.staff
      ? prisma.supportTicket.aggregate({
          where,
          _avg: { satisfactionRating: true },
          _count: { satisfactionRating: true },
        })
      : null,
    scope.staff
      ? prisma.supportTicket.findMany({
          where: { AND: [where, { resolvedAt: { not: null }, status: { in: ["RESOLVED", "CLOSED"] } }] },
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
            assignedToDtscUserId: true,
            organization: scope.staff ? { select: { id: true, name: true, deletedAt: true } } : false,
            attachments: {
              select: { id: true, originalName: true, sizeBytes: true, mimeType: true },
              orderBy: { createdAt: "asc" },
              take: 5,
            },
            messages: { select: messageFields, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 21 },
            events: {
              select: { id: true, status: true, priority: true, createdAt: true, internalNote: scope.canManage },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              skip: (eventPage - 1) * 10,
              take: 11,
            },
          },
        })
      : null,
  ]);
  const pagination = buildConsolePagination(total, paging.page, paging.pageSize);
  const [tickets, assignees, assigned, anchor] = await Promise.all([
    prisma.supportTicket.findMany({
      where,
      select: { ...listFields, organization: scope.staff ? { select: { name: true } } : false },
      orderBy: scope.staff
        ? [{ priority: "desc" }, { updatedAt: "desc" }, { id: "desc" }]
        : [{ updatedAt: "desc" }, { id: "desc" }],
      skip: (pagination.page - 1) * paging.pageSize,
      take: paging.take,
    }),
    detail && scope.canManage ? supportAgents() : [],
    detail?.assignedToDtscUserId
      ? prisma.user.findUnique({ where: { id: detail.assignedToDtscUserId }, select: { name: true } })
      : null,
    detail && input.messageId
      ? prisma.ticketMessage.findFirst({ where: { ticketId: detail.id, id: input.messageId }, select: messageFields })
      : null,
  ]);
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
          assignedName: assigned?.name,
          anchor,
          assignedToDtscUserId: scope.canManage ? detail.assignedToDtscUserId : null,
        }
      : null,
    summary: {
      open,
      urgent,
      overdue: late,
      completed,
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
