import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { quietHoursDisabled } from "@/lib/notification-quiet-hours";

const schema=z.discriminatedUnion("enabled",[
  z.object({enabled:z.literal(false)}).strict(),
  z.object({enabled:z.literal(true),start:z.number().int().min(0).max(1439),end:z.number().int().min(0).max(1439)}).strict(),
]);
export async function POST(req:Request) {
  const startedAt=Date.now();
  if(!isSameOriginRequest(req))return NextResponse.json({error:"FORBIDDEN"},{status:403});
  const session=await getSession();
  if(!session)return NextResponse.json({error:"Unauthorized"},{status:401});
  const limit=await rateLimit(getRateLimitKey(req,"account:notification-quiet-hours:"+session.userId),20,900000,{failureMode:"closed"});
  if(!limit.ok)return NextResponse.json({error:"RATE_LIMITED"},{status:429});
  const parsed=schema.safeParse(await req.json().catch(()=>null));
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
