import { NextResponse } from "next/server";
import { type Prisma, UserRole } from "@prisma/client";
import { requireConsoleCapability } from "@/lib/admin-api";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { buildConsolePagination, normalizeConsoleSearch, parseConsolePagination } from "@/lib/console/console-pagination";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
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
  const access = await requireConsoleCapability(CONSOLE_CAPABILITIES.USERS_MANAGE);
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
