import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { getVisibleNotificationWhereForSession } from "@/lib/notification-access";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

type Params = {
  params: Promise<{ id: string }>;
};

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt });
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limited = await rateLimit(getRateLimitKey(req, "notifications:mutation:" + session.userId), 120, 60000, { failureMode: "closed" });
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  }
  const { id } = await params;
  const notificationWhere = await getVisibleNotificationWhereForSession(session);
  const notification = await prisma.notification.updateMany({
    where: { AND: [notificationWhere, { id, readAt: null }] },
    data: { readAt: new Date() },
  });

  // Repeated reads preserve the first read timestamp; absence remains a 404.
  const exists = notification.count > 0 || Boolean(await prisma.notification.findFirst({where:{AND:[notificationWhere,{id}]},select:{id:true}}));
  await writeApiLog({
    request: req,
    statusCode: exists ? 200 : 404,
    userId: session.userId,
    startedAt,
    metadata: { action: "notification_read", notificationId: id },
  });

  if (!exists) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
