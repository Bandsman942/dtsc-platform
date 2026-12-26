import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getVisibleNotificationWhereForSession } from "@/lib/notification-access";
import { keptNotifications } from "@/lib/notification-retention";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [where, kept] = await Promise.all([getVisibleNotificationWhereForSession(session), keptNotifications()]);
  const unreadCount = await prisma.notification.count({
    where: { ...where, AND: [kept], readAt: null, archivedAt: null },
  });
  return NextResponse.json({ unreadCount }, {headers:{"Cache-Control":"private, no-store","Vary":"Cookie"}});
}
