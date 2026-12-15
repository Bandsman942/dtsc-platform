import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canReviewAnnouncementReports } from "@/lib/announcement-access";
import { isSameOriginRequest } from "@/lib/request-security";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

type Params = { params: Promise<{ id: string }> };
const schema = z.object({ reportId: z.string().min(1).max(120), action: z.enum(["DISMISS", "HIDE"]), reason: z.string().trim().min(4).max(500) });

export async function GET(req: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!(await rateLimit(getRateLimitKey(req, `announcement-review:${session.userId}`), 120, 3600000)).ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const { id } = await params;
  const post = await prisma.announcement.findUnique({ where: { id }, select: { organizationId: true, status: true, deletedAt: true } });
  if (!post || post.deletedAt || post.status === "DRAFT" || post.status === "SCHEDULED" || !await canReviewAnnouncementReports(session, post)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const reports = await prisma.announcementReport.findMany({ where: { announcementId: id, status: "OPEN" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 50, select: { id: true, reason: true, description: true, priority: true, createdAt: true } });
  return NextResponse.json({ reports }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: Request, { params }: Params) {
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!(await rateLimit(getRateLimitKey(req, `announcement-review-write:${session.userId}`), 60, 3600000)).ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const { id } = await params;
  const post = await prisma.announcement.findUnique({ where: { id }, select: { organizationId: true, status: true, moderationStatus: true, deletedAt: true } });
  if (!post || post.deletedAt || !["ACTIVE", "PUBLISHED", "ARCHIVED"].includes(post.status) || !await canReviewAnnouncementReports(session, post)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const { reportId, action, reason } = parsed.data;
  const result = await prisma.$transaction(async (tx) => {
    const changed = await tx.announcementReport.updateMany({ where: { id: reportId, announcementId: id, status: "OPEN" }, data: { status: action === "HIDE" ? "RESOLVED" : "DISMISSED", moderatorId: session.userId, decision: action + ": " + reason, resolvedAt: new Date() } });
    if (!changed.count) return false;
    if (action === "HIDE") {
      const hidden = await tx.announcement.updateMany({ where: { id, status: post.status, deletedAt: null, moderationStatus: post.moderationStatus }, data: { moderationStatus: "HIDDEN", lastAction: "Annonce masquée par la modération", version: { increment: 1 } } });
      if (!hidden.count) throw new Error("MODERATION_CONFLICT");
    }
    await tx.auditLog.create({ data: { userId: session.userId, organizationId: post.organizationId, action: "announcement.report." + action.toLowerCase(), entity: "AnnouncementReport", entityId: reportId, metadata: { announcementId: id, reason } } });
    return true;
  }).catch((error) => { if (error instanceof Error && error.message === "MODERATION_CONFLICT") return false; throw error; });
  return result ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "MODERATION_CONFLICT" }, { status: 409 });
}
