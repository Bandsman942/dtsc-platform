import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/security";
import { passwordUpdateSchema } from "@/lib/validators";
import { isSameOriginRequest } from "@/lib/request-security";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { writeApiLog } from "@/lib/audit";

export async function PATCH(req: Request) {
  const startedAt = Date.now();
  const session = await getSession();
  const reply = async (status:number,code:string) => {
    await writeApiLog({request:req,statusCode:status,userId:session?.userId,startedAt,metadata:{action:"account_password_update",code}});
    return NextResponse.json(status===200?{ok:true}:{error:code},{status,headers:{"Cache-Control":"private, no-store"}});
  };
  if(!isSameOriginRequest(req))return reply(403,"FORBIDDEN");
  if(!session)return reply(401,"UNAUTHENTICATED");
  const limited=await rateLimit(getRateLimitKey(req,"account:password:"+session.userId),5,15*60*1000,{failureMode:"closed"});
  if(!limited.ok)return reply(429,"RATE_LIMITED");
  const body=passwordUpdateSchema.extend({currentPassword:passwordUpdateSchema.shape.currentPassword.max(1024)}).strict().safeParse(await req.json().catch(()=>null));
  if(!body.success)return reply(400,"INVALID_PASSWORD");
  const user=await prisma.user.findFirst({where:{id:session.userId,status:"ACTIVE"},select:{passwordHash:true}});
  if(!user||!verifyPassword(body.data.currentPassword,user.passwordHash))return reply(401,"INVALID_CURRENT_PASSWORD");
  const passwordHash=hashPassword(body.data.newPassword);
  try{
    const saved=await prisma.$transaction(async tx=>{
      const result=await tx.user.updateMany({where:{id:session.userId,status:"ACTIVE",passwordHash:user.passwordHash},data:{passwordHash}});
      if(result.count!==1)return false;
      await tx.auditLog.create({data:{userId:session.userId,action:"ACCOUNT_PASSWORD_UPDATED",entity:"User",entityId:session.userId,requestId:req.headers.get("x-request-id")||req.headers.get("x-vercel-id")}});
      return true;
    });
    return reply(saved?200:409,saved?"OK":"PASSWORD_CONFLICT");
  }catch{return reply(503,"PASSWORD_UNAVAILABLE");}
}
