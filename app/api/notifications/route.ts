import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { getVisibleNotificationWhereForSession } from "@/lib/notification-access";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

export async function DELETE(req: Request) {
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
  const notificationWhere = await getVisibleNotificationWhereForSession(session);
  const deleted = await prisma.notification.deleteMany({
    where: notificationWhere,
  });

  await writeApiLog({
    request: req,
    statusCode: 200,
    userId: session.userId,
    startedAt,
    metadata: { action: "notifications_clear", count: deleted.count },
  });

  return NextResponse.json({ ok: true });
}

// A selected batch is atomic: any unauthorized/missing identifier refuses
// the entire batch. Explicit desired state is retry-safe; no business object
// is changed, including pending tasks and approvals.
const batchSchema=z.object({
  ids:z.array(z.string().min(1).max(160)).min(1).max(30),
  action:z.enum(["read","unread","archive","restore","favorite","unfavorite"]),
}).strict();

export async function PATCH(req: Request) {
  const startedAt=Date.now();
  if(!isSameOriginRequest(req))return NextResponse.json({error:"FORBIDDEN"},{status:403});
  const session=await getSession();
  if(!session)return NextResponse.json({error:"Unauthorized"},{status:401});
  const limited=await rateLimit(getRateLimitKey(req,"notifications:mutation:"+session.userId),120,60000,{failureMode:"closed"});
  if(!limited.ok)return NextResponse.json({error:"RATE_LIMITED"},{status:429});
  if(Number(req.headers.get("content-length")||0)>8192)return NextResponse.json({error:"INVALID_BATCH"},{status:400});
  let input;
  try {
    const body=await req.text();
    if(body.length>8192)throw Error("batch too large");
    input=batchSchema.safeParse(JSON.parse(body));
  } catch {return NextResponse.json({error:"INVALID_BATCH"},{status:400});}
  if(!input.success)return NextResponse.json({error:"INVALID_BATCH"},{status:400});
  const {action}=input.data;
  const ids=[...new Set(input.data.ids)];
  try {
    const result=await prisma.$transaction(async tx=>{
      const scope=await getVisibleNotificationWhereForSession(session,tx);
      const where:Prisma.NotificationWhereInput={AND:[scope,{id:{in:ids}}]};
      if(await tx.notification.count({where})!==ids.length)return null;
      const now=new Date();
      const field=action==="read"||action==="unread"?"readAt":action==="archive"||action==="restore"?"archivedAt":"favoriteAt";
      const set=action==="read"||action==="archive"||action==="favorite";
      const updateWhere:Prisma.NotificationWhereInput={AND:[where,{[field]:set?null:{not:null}}]};
      const result=await tx.notification.updateMany({where:updateWhere,data:{[field]:set?now:null}});
      return result.count;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(result===null){
      await writeApiLog({request:req,statusCode:404,userId:session.userId,startedAt,metadata:{action:"notification_batch_refused",requested:ids.length}});
      return NextResponse.json({error:"NOT_FOUND"},{status:404});
    }
    await writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{action:"notification_batch_"+action,requested:ids.length,changed:result}});
    return NextResponse.json({ok:true,changed:result});
  }catch(error){
    const conflict=error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2034";
    const status=conflict?409:503;
    await writeApiLog({request:req,statusCode:status,userId:session.userId,startedAt,metadata:{action:"notification_batch_"+action}});
    return NextResponse.json({error:conflict?"CONFLICT":"UNAVAILABLE"},{status});
  }
}
