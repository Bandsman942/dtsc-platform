import {Prisma} from "@prisma/client";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {writeApiLog} from "@/lib/audit";
import {prisma} from "@/lib/prisma";
import {getRateLimitKey,rateLimit} from "@/lib/rate-limit";
import {enterpriseDomainErrorResponse} from "@/lib/enterprise/common/http";
import {getNgoProjectClosureReadiness} from "@/lib/enterprise/ngo/project-closure";
const headers={"Cache-Control":"private, no-store"};
export async function GET(req:Request,{params}:{params:Promise<{organizationId:string;projectId:string}>}){
 const startedAt=Date.now(),session=await getSession();
 if(!session)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 const {organizationId,projectId}=await params;
 if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return NextResponse.json({error:"Forbidden"},{status:403,headers});
 const limited=await rateLimit(getRateLimitKey(req,`ngo-project-closure:${organizationId}:${session.userId}`),120,60000);
 if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
 try{
  const data=await prisma.$transaction(tx=>getNgoProjectClosureReadiness(tx,organizationId,session.userId,projectId),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,projectId,domain:"ngo-project-closure"}})]);
  return NextResponse.json({items:[data],pagination:{page:1,pageSize:1,total:1,pageCount:1},canManage:false,canWrite:false},{headers});
 }catch(error){const response=enterpriseDomainErrorResponse(error,"PROJECT_TRANSITION_FAILED",req);response.headers.set("Cache-Control","private, no-store");return response;}
}
