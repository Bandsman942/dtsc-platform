import {Prisma} from "@prisma/client";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {writeApiLog} from "@/lib/audit";
import {prisma} from "@/lib/prisma";
import {getRateLimitKey,rateLimit} from "@/lib/rate-limit";
import {isSameOriginRequest} from "@/lib/request-security";
import {enterpriseDomainErrorResponse,enterpriseValidationErrorResponse} from "@/lib/enterprise/common/http";
import {listNgoProjectZones,setNgoProjectZone,ngoProjectZoneSchema} from "@/lib/enterprise/ngo/project-zones";
type Params={params:Promise<{organizationId:string;projectId:string}>};
const headers={"Cache-Control":"private, no-store"};
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
function failure(error:unknown,req:Request){
 if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return json({error:"REVISION_CONFLICT"},409);
 const response=enterpriseDomainErrorResponse(error,"NGO_PROGRAM_UPDATE_FAILED",req);response.headers.set("Cache-Control","private, no-store");return response;
}
export async function GET(req:Request,{params}:Params){
 const startedAt=Date.now(),session=await getSession();if(!session)return json({error:"Unauthorized"},401);
 const {organizationId,projectId}=await params;
 if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return json({error:"Forbidden"},403);
 const url=new URL(req.url),search=url.searchParams.get("search")?.trim()||"",status=url.searchParams.get("status")||"",view=url.searchParams.get("view")||"";
 const page=Math.max(1,Math.min(10000,Math.trunc(Number(url.searchParams.get("page")))||1));
 if(search.length>120||!["","ACTIVE","INACTIVE"].includes(status)||!["","candidates"].includes(view))return json({error:"INVALID_INPUT"},400);
 const limited=await rateLimit(getRateLimitKey(req,`ngo-project-zones:${session.userId}:${organizationId}`),120,60000);if(!limited.ok)return json({error:"Too many requests"},429);
 try{
  const result=await prisma.$transaction(tx=>listNgoProjectZones(tx,organizationId,session.userId,projectId,page,search,status,view==="candidates"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-project-zones",projectId}})]);
  return json(result);
 }catch(error){return failure(error,req);}
}
export async function PATCH(req:Request,{params}:Params){
 if(!isSameOriginRequest(req))return json({error:"Forbidden"},403);
 const startedAt=Date.now(),session=await getSession();if(!session)return json({error:"Unauthorized"},401);
 const {organizationId,projectId}=await params;
 if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return json({error:"Forbidden"},403);
 const limited=await rateLimit(getRateLimitKey(req,`ngo-project-zone-write:${session.userId}:${organizationId}`),60,3600000);if(!limited.ok)return json({error:"Too many requests"},429);
 const parsed=ngoProjectZoneSchema.safeParse(await req.json().catch(()=>null));if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_PROJECT_ZONE_INVALID",req);
 try{
  const result=await prisma.$transaction(tx=>setNgoProjectZone(tx,organizationId,session.userId,projectId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-project-zones",projectId}})]);
  return json(result);
 }catch(error){return failure(error,req);}
}
