import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
const schema = z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(500) }).strict();

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.userId;
  const limit = await rateLimit(getRateLimitKey(req, "support-rating:" + userId), 30, 3600000);
  if (!limit.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const { id } = await params;
  const result = await prisma.supportTicket.updateMany({
    where: { id, userId, status: { in: ["CLOSED", "RESOLVED"] } },
    data: { satisfactionRating: parsed.data.rating, satisfactionComment: parsed.data.comment || null },
  });
  if (!result.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await writeAuditLog({ userId, action: "SUPPORT_RATED", entity: "SupportTicket", entityId: id, request: req });
  await writeApiLog({ userId, request: req, statusCode: 200, startedAt });
  return NextResponse.json({ ok: true });
}
