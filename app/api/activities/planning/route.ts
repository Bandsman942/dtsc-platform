import { NextResponse } from "next/server";
import { activityScope } from "@/lib/activities-context";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

export async function GET(req:Request) {
  const user=await getCurrentUser();
  if(!user || !(await activityScope(user))?.review) return NextResponse.json({error:"Forbidden"},{status:403});
  if(!(await rateLimit(getRateLimitKey(req,`task-planning:${user.id}`),120,60)).ok) return NextResponse.json({error:"RATE_LIMIT"},{status:429});
  const q=new URL(req.url).searchParams.get("q")?.trim().slice(0,100);
  const options=q ? await prisma.cooTask.findMany({
    where:{status:{not:"CANCELED"},title:{contains:q,mode:"insensitive"}},
    select:{id:true,title:true},orderBy:[{title:"asc"},{id:"asc"}],take:30,
  }):[];
  return NextResponse.json({options},{headers:{"Cache-Control":"private, no-store"}});
}
