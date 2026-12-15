import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { announcementVisibilityWhere } from "@/lib/announcement-access";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";
import { rateLimit, getRateLimitKey } from "@/lib/rate-limit";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!(await rateLimit(getRateLimitKey(req, `announcement-bookmark:${session.userId}`), 300, 3600000)).ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const body = await req.json().catch(() => null);
  if (typeof body?.saved !== "boolean") return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const { id } = await params;
  const where = { announcementId: id, userId: session.userId };
  if (body.saved) {
    const visible = await prisma.announcement.findFirst({ where: { AND: [{ id }, announcementVisibilityWhere(session)] }, select: { id: true } });
    if (!visible) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    await prisma.announcementBookmark.createMany({ data: [where], skipDuplicates: true });
  } else await prisma.announcementBookmark.deleteMany({ where });
  return NextResponse.json({ ok: true, saved: body.saved });
}
