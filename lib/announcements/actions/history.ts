import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { announcementOwnWhere } from "@/lib/announcement-access";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!(await rateLimit(getRateLimitKey(req, `announcement-history:${session.userId}`), 120, 3600000)).ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const { id } = await params;
  // Historical private/draft content is restricted to the author in the active context.
  const current = await prisma.announcement.findFirst({ where: { AND: [{ id }, announcementOwnWhere(session)] }, select: { version: true } });
  if (!current) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const raw = new URL(req.url).searchParams.get("before");
  const before = raw === null ? current.version : Number(raw);
  if (!Number.isSafeInteger(before) || before < 1) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const records = await prisma.announcementRevision.findMany({ where: { announcementId: id, version: { lt: before } }, orderBy: { version: "desc" }, take: 11, select: { version: true, title: true, content: true, recordedAt: true, commentsEnabled: true } });
  return NextResponse.json({ versions: records.slice(0, 10), nextBefore: records.length > 10 ? records[9].version : null }, { headers: { "Cache-Control": "private, no-store" } });
}
