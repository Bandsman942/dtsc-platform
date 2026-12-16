import { NextResponse } from "next/server";
import { UserStatus } from "@prisma/client";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { quietHoursDisabled } from "@/lib/notification-quiet-hours";
import {
  getUserPushNotificationContentMode,
  updateUserPushNotificationContentMode,
} from "@/lib/session-preference";

const schema = z.object({
  mode: z.enum(["PRIVATE", "DETAILED"]),
}).strict();

export async function POST(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt });
    return NextResponse.json({ error: "Cross-origin request blocked", code: "NOTIFICATION_PRIVACY_ORIGIN_REJECTED" }, { status: 403 });
  }

  const limiter = await rateLimit(getRateLimitKey(req, "account:notification-privacy"), 20, 15 * 60 * 1000);
  if (!limiter.ok) {
    await writeApiLog({ request: req, statusCode: 429, startedAt });
    return NextResponse.json({ error: "Too many requests", code: "NOTIFICATION_PRIVACY_RATE_LIMITED" }, { status: 429 });
  }

  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized", code: "SESSION_EXPIRED" }, { status: 401 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid notification privacy preference", code: "NOTIFICATION_PRIVACY_INVALID" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, status: true },
  });
  if (!user || user.status !== UserStatus.ACTIVE) {
    await writeApiLog({ request: req, statusCode: 401, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Unauthorized", code: "SESSION_USER_INACTIVE" }, { status: 401 });
  }

  const previous = await getUserPushNotificationContentMode(user.id);
  const next = parsed.data.mode;
  try {
    await updateUserPushNotificationContentMode(user.id, next);
  } catch (error) {
    console.error("Notification privacy preference persistence failed", {
      userId: user.id,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    await writeApiLog({ request: req, statusCode: 503, userId: user.id, startedAt, metadata: { code: "NOTIFICATION_PRIVACY_STORAGE_UNAVAILABLE" } });
    return NextResponse.json({ error: "Preference storage unavailable", code: "NOTIFICATION_PRIVACY_STORAGE_UNAVAILABLE", mode: previous }, { status: 503 });
  }

  if (previous !== next) {
    await writeAuditLog({
      userId: user.id,
      action: "ACCOUNT_NOTIFICATION_PRIVACY_UPDATE",
      entity: "User",
      entityId: user.id,
      request: req,
      metadata: { previousMode: previous, mode: next },
    });
  }

  await writeApiLog({ request: req, statusCode: 200, userId: user.id, startedAt });
  return NextResponse.json({ ok: true, mode: next });
}

// Quiet hours extend the existing account preferences endpoint; POST remains unchanged.
const quietHoursSchema=z.discriminatedUnion("enabled",[
  z.object({enabled:z.literal(false)}).strict(),
  z.object({enabled:z.literal(true),start:z.number().int().min(0).max(1439),end:z.number().int().min(0).max(1439)}).strict(),
]);
export async function PATCH(req:Request) {
  const startedAt=Date.now();
  if(!isSameOriginRequest(req))return NextResponse.json({error:"FORBIDDEN"},{status:403});
  const session=await getSession();
  if(!session)return NextResponse.json({error:"Unauthorized"},{status:401});
  const limit=await rateLimit(getRateLimitKey(req,"account:notification-quiet-hours:"+session.userId),20,900000,{failureMode:"closed"});
  if(!limit.ok)return NextResponse.json({error:"RATE_LIMITED"},{status:429});
  const parsed=quietHoursSchema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success||parsed.data.enabled&&parsed.data.start===parsed.data.end)return NextResponse.json({error:"INVALID_QUIET_HOURS"},{status:400});
  const user=await prisma.user.findUnique({where:{id:session.userId},select:{status:true}});
  if(user?.status!=="ACTIVE")return NextResponse.json({error:"Unauthorized"},{status:401});
  const data=parsed.data.enabled?{notificationQuietStartMinute:parsed.data.start,notificationQuietEndMinute:parsed.data.end}:quietHoursDisabled;
  try{
    const saved=await prisma.userSessionPreference.upsert({where:{userId:session.userId},create:{userId:session.userId,...data},update:data,select:{notificationQuietStartMinute:true,notificationQuietEndMinute:true}});
    await writeAuditLog({userId:session.userId,action:"ACCOUNT_NOTIFICATION_QUIET_HOURS_UPDATE",entity:"User",entityId:session.userId,request:req,metadata:{enabled:parsed.data.enabled,...saved}});
    await writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt});
    return NextResponse.json({ok:true,...saved},{headers:{"Cache-Control":"private, no-store"}});
  }catch{
    await writeApiLog({request:req,statusCode:503,userId:session.userId,startedAt});
    return NextResponse.json({error:"UNAVAILABLE"},{status:503});
  }
}
