import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { requireEnv } from "@/lib/env";
import { isPersonalWorkspace } from "@/lib/company-context";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { isSupportedTimeZone } from "@/lib/timezones";
import { durations, localTime, resolveLocal, suggestWeek, type Review } from "@/lib/ai/personal-agenda";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const title = z.string().trim().min(1).max(120).regex(/^[^\u0000-\u001f\u007f]+$/);
const requestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("documents"), query: z.string().trim().max(100), current: id.nullable() }),
  z.strictObject({ action: z.literal("week"), conversationId: id.nullable(), offset: z.number().int().min(0).max(52) }),
  z.strictObject({ action: z.literal("preview"), title, local: z.string().max(16), minutes: z.number().int(), timeZone: z.string().max(100) }),
  z.strictObject({ action: z.literal("remove"), id }),
  z.strictObject({ action: z.literal("confirm"), confirmed: z.literal(true), review: z.strictObject({
    action: z.enum(["create", "cancel"]), id, title, startsAt: z.string().datetime(), endsAt: z.string().datetime(),
    expires: z.number().int(), signature: z.string().regex(/^[a-f0-9]{64}$/),
  }) }),
]);
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (error: string, status = 400) => reply({ error }, status);
const select = { id: true, title: true, startsAt: true, endsAt: true };
const show = (e: { id: string; title: string; startsAt: Date; endsAt: Date }) =>
  ({ id: e.id, title: e.title, startsAt: e.startsAt.toISOString(), endsAt: e.endsAt.toISOString() });

export async function personalAgenda(req: Request) {
  if (!isSameOriginRequest(req)) return fail("forbidden", 403);
  const session = await getSession();
  if (!session || !isPersonalWorkspace(session)) return fail("forbidden", 403);
  const userId = session.userId;
  if (!(await rateLimit(getRateLimitKey(req, "personal-agenda:" + userId), 180, 3600000)).ok) return fail("limited", 429);
  if (Number(req.headers.get("content-length")) > 4096) return fail("invalid");
  const raw = await req.text();
  if (raw.length > 4096) return fail("invalid");
  const parsed = requestSchema.safeParse(await Promise.resolve().then(() => JSON.parse(raw)).catch(() => null));
  if (!parsed.success) return fail("invalid");
  const data = parsed.data;
  const user = await prisma.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { timezone: true } });
  if (!user) return fail("forbidden", 403);
  const scope = { userId, organizationId: null };
  if (data.action === "documents") {
    const where = { ...scope, status: "READY" as const };
    const fields = { id: true, title: true, versionNumber: true };
    const documents = await prisma.knowledgeDocument.findMany({
      where: { ...where, title: { contains: data.query, mode: "insensitive" } },
      select: fields, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 30,
    });
    if (data.current && !documents.some(d => d.id === data.current)) {
      const selected = await prisma.knowledgeDocument.findFirst({ where: { ...where, id: data.current }, select: fields });
      if (selected) documents.unshift(selected);
    }
    return reply({ documents });
  }

  const timeZone = user.timezone;
  if (!isSupportedTimeZone(timeZone)) return fail("zone");
  const now = new Date();
  const active = { userId, cancelledAt: null };
  if (data.action === "week") {
    const pref = data.conversationId ? await prisma.chatConversationPreference.findFirst({
      where: { ...scope, conversationId: data.conversationId, archivedAt: null },
      select: { usePersonalActivities: true, useProfessionalProfile: true },
    }) : null;
    const from = new Date(now.getTime() + data.offset * 7 * 86400000);
    const to = new Date(from.getTime() + 7 * 86400000);
    const [events, profile, activities] = await Promise.all([
      prisma.personalAgendaEntry.findMany({
        where: { ...active, startsAt: { lt: to, ...(data.offset ? { gte: from } : {}) }, endsAt: { gt: from } },
        select, orderBy: { startsAt: "asc" }, take: 101,
      }),
      pref?.useProfessionalProfile ? prisma.companyProfile.findFirst({
        where: scope, select: { goals: true }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      }) : null,
      pref?.usePersonalActivities ? prisma.companyActivity.findMany({
        where: scope, select: { title: true, priority: true }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 12,
      }) : [],
    ]);
    const goal = profile?.goals?.trim().slice(0, 240) || "";
    const score = (priority: string) => priority === "HIGH" ? 0 : priority === "LOW" ? 2 : 1;
    const titles = activities.sort((a, b) => score(a.priority) - score(b.priority)).map(a => a.title);
    if (goal) titles.unshift(goal.split(/[\r\n]+/)[0]);
    const entries = events.slice(0, 100).map(show);
    const remaining = [...new Set(titles.map(t => t.trim().slice(0, 120)))].filter(t => t && !entries.some(e => e.title === t));
    return reply({ timeZone, today: localTime(from, timeZone).slice(0, 10), entries, goal,
      suggestions: events.length > 100 ? [] : suggestWeek(from, timeZone, entries, remaining), hasMore: events.length > 100 });
  }

  // No pending titles in the database. Bind the exact preview to this account, session and workspace.
  const sign = (r: Omit<Review, "signature">) => createHmac("sha256", requireEnv("AUTH_SECRET"))
    .update(JSON.stringify(["dtsc:agenda:v1", userId, session.sessionId, session.contextRevision, timeZone,
      r.id, r.action, r.title, r.startsAt, r.endsAt, r.expires])).digest("hex");
  const preview = (entry: Parameters<typeof show>[0], action: Review["action"]) => {
    const review = { ...show(entry), action, expires: Date.now() + 300000 };
    return reply({ review: { ...review, signature: sign(review) } });
  };
  if (data.action === "remove") {
    const entry = await prisma.personalAgendaEntry.findFirst({ where: { ...active, id: data.id }, select });
    return entry ? preview(entry, "cancel") : fail("missing", 404);
  }
  const overlap = (startsAt: Date, endsAt: Date) => ({ ...active, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } });
  if (data.action === "preview") {
    const startsAt = resolveLocal(data.local, timeZone);
    if (data.timeZone !== timeZone || !startsAt || startsAt <= now || startsAt.getTime() > now.getTime() + 364 * 86400000 ||
        !durations.some(d => d === data.minutes)) return fail("invalid");
    const endsAt = new Date(startsAt.getTime() + data.minutes * 60000);
    if (await prisma.personalAgendaEntry.findFirst({ where: overlap(startsAt, endsAt), select: { id: true } })) return fail("busy", 409);
    return preview({ title: data.title, startsAt, endsAt, id: randomUUID() }, "create");
  }

  const r = data.review;
  if (!timingSafeEqual(Buffer.from(r.signature), Buffer.from(sign(r))) || r.expires <= Date.now()) return fail("expired", 409);
  const startsAt = new Date(r.startsAt), endsAt = new Date(r.endsAt);
  const outcome = await prisma.$transaction(async tx => {
    // A single owner lock serializes competing confirmations, including different preview IDs.
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "User" WHERE id = ${userId} AND status = 'ACTIVE' FOR UPDATE`;
    if (!rows.length) return "forbidden";
    const existing = await tx.personalAgendaEntry.findFirst({ where: { userId, id: r.id } });
    if (r.action === "cancel") {
      if (!existing) return "missing";
      if (existing.cancelledAt) return "ok";
      await tx.personalAgendaEntry.update({ where: { id: r.id }, data: { cancelledAt: now, title: "" } });
    } else {
      if (existing) return existing.cancelledAt ? "expired" : "ok";
      if (startsAt <= new Date() || r.expires <= Date.now()) return "expired";
      if (await tx.personalAgendaEntry.findFirst({ where: overlap(startsAt, endsAt), select: { id: true } })) return "busy";
      await tx.personalAgendaEntry.create({ data: { id: r.id, userId, title: r.title, startsAt, endsAt } });
    }
    await tx.auditLog.create({ data: {
      userId, action: r.action === "cancel" ? "PERSONAL_AGENDA_CANCELLED" : "PERSONAL_AGENDA_CREATED",
      entity: "PersonalAgendaEntry", entityId: r.id,
    } });
    return "ok";
  }, { isolationLevel: "ReadCommitted" });
  return outcome === "ok" ? reply({ ok: true }) : fail(outcome, 409);
}
