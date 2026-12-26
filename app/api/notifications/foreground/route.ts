import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getVisibleNotificationWhereForSession } from "@/lib/notification-access";
import { keptNotifications } from "@/lib/notification-retention";
import { prisma } from "@/lib/prisma";
import { isNotificationQuietHours } from "@/lib/notification-quiet-hours";
import { normalizeNotificationTarget } from "@/lib/notification-targets";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [notificationWhere,kept,preference,user]=await Promise.all([
    getVisibleNotificationWhereForSession(session),
    keptNotifications(),
    prisma.userSessionPreference.findUnique({where:{userId:session.userId},select:{notificationQuietStartMinute:true,notificationQuietEndMinute:true}}),
    prisma.user.findUnique({where:{id:session.userId},select:{timezone:true,status:true}}),
  ]);
  if(user?.status!=="ACTIVE")return NextResponse.json({error:"Unauthorized"},{status:401});
  if(isNotificationQuietHours(preference,user.timezone))return NextResponse.json({notifications:[]},{headers:{"Cache-Control":"private, no-store"}});
  const notifications = await prisma.notification.findMany({
    where: { ...notificationWhere, AND: [kept], readAt: null, archivedAt: null },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, title: true, body: true, targetUrl: true },
  });

  return NextResponse.json({ notifications:notifications.map(n=>({...n,targetUrl:normalizeNotificationTarget(n.targetUrl)})) },{headers:{"Cache-Control":"private, no-store"}});
}
