import type { Prisma } from "@prisma/client";
import { writeAuditLog } from "@/lib/audit";
import { EMAIL_STALE_MS, emailUnsent, type ContactMessageView } from "@/lib/contact-messages/contact-message";
import { deliverContactMessage } from "@/lib/contact-messages/deliver";
import { buildConsolePagination, normalizeConsoleSearch, parseConsolePagination } from "@/lib/console/console-pagination";
import { prisma } from "@/lib/prisma";

type Where = Prisma.ContactMessageWhereInput;
const ENTITY = "ContactMessage";
const PAGE_SIZE = 20;
/** One group action never handles more than this many messages. The screen says how many it did. */
const GROUP_LIMIT = 1000;

const unsentWhere = (): Where => ({ OR: [{ emailStatus: "FAILED" }, { emailStatus: "PENDING", emailTriedAt: { lt: new Date(Date.now() - EMAIL_STALE_MS) } }] });
const viewWhere = (view: ContactMessageView): Where => view === "all" ? {} : view === "unsent" ? unsentWhere() : { status: view === "handled" ? "HANDLED" : "NEW" };

function searchWhere(value?: string | null): Where {
  const search = normalizeConsoleSearch(value);
  if (!search) return {};
  const term = { contains: search, mode: "insensitive" as const };
  return { OR: [{ name: term }, { companyName: term }, { email: term }, { phone: term }, { subject: term }, { message: term }] };
}

/** One view of the messages. Every count uses the same search as the list it opens. */
export async function getContactMessages({ view, search, page }: { view: ContactMessageView; search?: string; page?: string }) {
  const found = searchWhere(search);
  const count = (name: ContactMessageView) => prisma.contactMessage.count({ where: { AND: [found, viewWhere(name)] } });
  const [fresh, handled, unsent] = await Promise.all([count("new"), count("handled"), count("unsent")]);
  const counts = { new: fresh, handled, unsent, all: fresh + handled };
  const pagination = buildConsolePagination(counts[view], parseConsolePagination({ page }).page, PAGE_SIZE);
  const rows = await prisma.contactMessage.findMany({
    where: { AND: [found, viewWhere(view)] }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (pagination.page - 1) * PAGE_SIZE, take: PAGE_SIZE,
    select: { id: true, name: true, companyName: true, email: true, phone: true, subject: true, createdAt: true, status: true, emailStatus: true, emailTriedAt: true },
  });
  return { counts, pagination, messages: rows.map((row) => ({ ...row, unsent: emailUnsent(row) })) };
}

export const countContactMessagesToHandle = () => prisma.contactMessage.count({ where: { status: "NEW" } });

/** One message with its history and the other messages of the same person. */
export async function getContactMessage(id: string) {
  const message = await prisma.contactMessage.findUnique({ where: { id } });
  if (!message) return null;
  const same: Where[] = [...(message.email ? [{ email: message.email }] : []), ...(message.phone ? [{ phone: message.phone }] : [])];
  const [events, others] = await Promise.all([
    prisma.auditLog.findMany({ where: { entity: ENTITY, entityId: id, action: { startsWith: "SITE_MESSAGE_" } }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, action: true, result: true, createdAt: true, metadata: true, user: { select: { name: true } } } }),
    same.length ? prisma.contactMessage.findMany({ where: { id: { not: id }, OR: same }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, subject: true, createdAt: true, status: true } }) : [],
  ]);
  return {
    message, others, unsent: emailUnsent(message),
    events: events.map(({ metadata, user, ...event }) => ({
      ...event, author: user?.name ?? null,
      note: metadata && typeof metadata === "object" && !Array.isArray(metadata) && typeof metadata.note === "string" ? metadata.note : null,
    })),
  };
}

type Actor = { userId: string; request: Request };

/** Moves a message to the other state. False when someone else did it first. */
export async function setContactMessageHandled(id: string, handled: boolean, note: string | null, { userId, request }: Actor) {
  const { count } = await prisma.contactMessage.updateMany({
    where: { id, status: handled ? "NEW" : "HANDLED" },
    data: handled ? { status: "HANDLED", handledAt: new Date(), handledById: userId, handledNote: note } : { status: "NEW", handledAt: null, handledById: null, handledNote: null },
  });
  if (!count) return false;
  await writeAuditLog({ userId, action: handled ? "SITE_MESSAGE_HANDLED" : "SITE_MESSAGE_REOPENED", entity: ENTITY, entityId: id, metadata: note ? { note } : undefined, request });
  return true;
}

/** Only the messages that were on the screen: those received since `before` stay to handle. */
export async function handleContactMessages({ before, search }: { before: Date; search?: string }, { userId, request }: Actor) {
  const rows = await prisma.contactMessage.findMany({ where: { AND: [searchWhere(search), { status: "NEW", createdAt: { lte: before } }] }, orderBy: { createdAt: "asc" }, take: GROUP_LIMIT, select: { id: true } });
  if (!rows.length) return 0;
  const ids = rows.map(({ id }) => id);
  const userAgent = request.headers.get("user-agent");
  return prisma.$transaction(async (tx) => {
    const handled = await tx.contactMessage.updateManyAndReturn({ where: { id: { in: ids }, status: "NEW" }, data: { status: "HANDLED", handledAt: new Date(), handledById: userId, handledNote: null }, select: { id: true } });
    await tx.auditLog.createMany({ data: handled.map(({ id }) => ({ userId, action: "SITE_MESSAGE_HANDLED", entity: ENTITY, entityId: id, userAgent, metadata: { group: true } })) });
    return handled.length;
  });
}

/** "SENT", "FAILED", or null when the email already left or is being sent by someone else. */
export async function resendContactMessage(id: string, { userId, request }: Actor) {
  const { count } = await prisma.contactMessage.updateMany({ where: { AND: [{ id }, unsentWhere()] }, data: { emailStatus: "PENDING", emailTriedAt: new Date(), emailAttempts: { increment: 1 } } });
  if (!count) return null;
  const sent = await deliverContactMessage(await prisma.contactMessage.findUniqueOrThrow({ where: { id } }), { alert: false });
  await writeAuditLog({ userId, action: "SITE_MESSAGE_RESENT", entity: ENTITY, entityId: id, result: sent ? "SUCCESS" : "FAILED", request });
  return sent ? "SENT" as const : "FAILED" as const;
}
