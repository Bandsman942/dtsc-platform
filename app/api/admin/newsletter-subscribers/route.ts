import { NextResponse } from "next/server";
import { type Prisma, UserRole } from "@prisma/client";
import { requireConsoleCapability, requireConsoleWrite } from "@/lib/admin-api";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { buildConsolePagination, normalizeConsoleSearch, parseConsolePagination } from "@/lib/console/console-pagination";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { contactMessageActionSchema } from "@/lib/contact-messages/contact-message";
import { handleContactMessages, resendContactMessage, setContactMessageHandled } from "@/lib/contact-messages/console-messages";
import { newsletterSubscriberAdminSchema } from "@/lib/validators";

export async function GET(req: Request) {
  const startedAt = Date.now();
  const access = await requireConsoleCapability(CONSOLE_CAPABILITIES.USERS_MANAGE);
  if (access.response) return access.response;
  const user = { id: access.session.userId, role: access.session.role };
  if (user.role !== UserRole.ADMIN) {
    await writeApiLog({ request: req, statusCode: 403, userId: user.id, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const params = new URL(req.url).searchParams;
  const search = normalizeConsoleSearch(params.get("search"));
  const { page, take } = parseConsolePagination({ page: params.get("page"), pageSize: 8 });
  const term = { contains: search, mode: "insensitive" as const };
  const where: Prisma.NewsletterSubscriberWhereInput = search ? { OR: [
    { name: term }, { email: term }, { companyName: term }, { status: term }, { interest: term },
    { requestedService: term }, { needDescription: term },
  ] } : {};
  const [total, newOnes, converted] = await Promise.all([
    prisma.newsletterSubscriber.count({ where }),
    prisma.newsletterSubscriber.count({ where: { ...where, status: { in: ["NEW","ACTIVE","new_ai_lead"] } } }),
    prisma.newsletterSubscriber.count({ where: { AND: [where, { OR: [{ convertedToUser: true },{ status: "CONVERTED" }] }] } as Prisma.NewsletterSubscriberWhereInput }),
  ]);
  const pagination = buildConsolePagination(total, page, take);
  const subscribers = await prisma.newsletterSubscriber.findMany({
    where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, skip: (pagination.page - 1) * take,
  });
  await writeApiLog({ request: req, statusCode: 200, userId: user.id, startedAt });
  return NextResponse.json({ subscribers, metrics: { total, newOnes, converted }, pagination });
}

export async function PATCH(req: Request) {
  const startedAt = Date.now();
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.USERS_MANAGE);
  if (access.response) return access.response;
  const user = { id: access.session.userId, role: access.session.role };
  if (user.role !== UserRole.ADMIN) {
    await writeApiLog({ request: req, statusCode: 403, userId: user.id, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = newsletterSubscriberAdminSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: user.id, startedAt });
    return NextResponse.json({ error: "Invalid payload", message: "Mise à jour newsletter invalide." }, { status: 400 });
  }

  const subscriber = await prisma.newsletterSubscriber.findUnique({ where: { id: parsed.data.id } });
  if (!subscriber) {
    await writeApiLog({ request: req, statusCode: 404, userId: user.id, startedAt });
    return NextResponse.json({ error: "Not found", message: "Inscrit newsletter introuvable." }, { status: 404 });
  }

  const convertedUser = parsed.data.convertedUserId
    ? await prisma.user.findUnique({ where: { id: parsed.data.convertedUserId }, select: { id: true, email: true } })
    : null;
  if (parsed.data.action === "CONVERT_EXISTING" && !convertedUser) {
    await writeApiLog({ request: req, statusCode: 400, userId: user.id, startedAt });
    return NextResponse.json({ error: "Invalid conversion", message: "Sélectionnez un utilisateur existant pour convertir ce prospect." }, { status: 400 });
  }

  const status = parsed.data.action === "ARCHIVE"
    ? "ARCHIVED"
    : parsed.data.action === "UNSUBSCRIBE"
      ? "UNSUBSCRIBED"
      : parsed.data.action === "CONVERT_EXISTING"
        ? "CONVERTED"
        : parsed.data.status;
  const updated = await prisma.newsletterSubscriber.update({
    where: { id: subscriber.id },
    data: {
      status,
      // Leaving is remembered by the agreement itself: a later change of status never brings the person back.
      ...(status === "UNSUBSCRIBED" ? { consent: false } : {}),
      internalNotes: parsed.data.internalNotes || null,
      convertedToUser: parsed.data.action === "CONVERT_EXISTING" ? true : subscriber.convertedToUser,
      convertedUserId: convertedUser?.id || subscriber.convertedUserId,
      convertedAt: parsed.data.action === "CONVERT_EXISTING" ? new Date() : subscriber.convertedAt,
    },
  });

  await writeAuditLog({
    userId: user.id,
    action: parsed.data.action === "UPDATE" ? "NEWSLETTER_SUBSCRIBER_UPDATED" : `NEWSLETTER_SUBSCRIBER_${parsed.data.action}`,
    entity: "NewsletterSubscriber",
    entityId: updated.id,
    request: req,
    metadata: { status, convertedUserId: convertedUser?.id || null },
  });
  await writeApiLog({ request: req, statusCode: 200, userId: user.id, startedAt, metadata: { subscriberId: updated.id, status } });
  return NextResponse.json({ ok: true, subscriber: updated });
}

/** Messages of the public site: same people, same rights. The list itself is read by the page. */
export async function POST(req: Request) {
  const startedAt = Date.now();
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.USERS_MANAGE);
  if (access.response) return access.response;
  const { userId, role } = access.session;
  const answer = async (body: Record<string, unknown>, status = 200) => {
    await writeApiLog({ request: req, statusCode: status, userId, startedAt });
    return NextResponse.json(body, { status });
  };
  if (role !== UserRole.ADMIN) return answer({ error: "Forbidden" }, 403);

  const parsed = contactMessageActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return answer({ error: "Invalid payload" }, 400);
  const input = parsed.data;
  const actor = { userId, request: req };
  if (input.action === "HANDLE_ALL") return answer({ ok: true, count: await handleContactMessages({ before: new Date(input.before), search: input.search }, actor) });
  if (!await prisma.contactMessage.findUnique({ where: { id: input.id }, select: { id: true } })) return answer({ error: "Not found" }, 404);
  if (input.action === "RESEND") {
    const result = await resendContactMessage(input.id, actor);
    return result ? answer({ ok: result === "SENT" }) : answer({ error: "Conflict" }, 409);
  }
  const changed = await setContactMessageHandled(input.id, input.action === "HANDLE", input.action === "HANDLE" ? input.note || null : null, actor);
  return changed ? answer({ ok: true }) : answer({ error: "Conflict" }, 409);
}
