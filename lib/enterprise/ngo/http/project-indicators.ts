import {Prisma} from "@prisma/client";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {writeApiLog} from "@/lib/audit";
import {prisma} from "@/lib/prisma";
import {getRateLimitKey,rateLimit} from "@/lib/rate-limit";
import {isSameOriginRequest} from "@/lib/request-security";
import {enterpriseDomainErrorResponse,enterpriseValidationErrorResponse} from "@/lib/enterprise/common/http";
import {ngoIndicatorSchema,ngoIndicatorFrameworkSchema,ngoIndicatorSummaryPeriodSchema,listProjectIndicators,setProjectIndicator,setProjectIndicatorFramework,getProjectOutputSummary,projectOutputCsv} from "@/lib/enterprise/ngo/project-indicators";
type Params={params:Promise<{organizationId:string;projectId:string}>};
const headers={"Cache-Control":"private, no-store"};
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
function failure(error:unknown,req:Request){
  if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return json({error:"REVISION_CONFLICT"},409);
  const res=enterpriseDomainErrorResponse(error,"NGO_INDICATOR_OPERATION_FAILED",req);res.headers.set("Cache-Control","private, no-store");return res;
}
export async function GET(req:Request,{params}:Params){
  const session=await getSession();if(!session)return json({error:"Unauthorized"},401);
  const {organizationId,projectId}=await params;
  if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return json({error:"Forbidden"},403);
  const url=new URL(req.url),status=url.searchParams.get("status")||"",page=Math.max(1,Math.min(10000,Math.trunc(Number(url.searchParams.get("page")))||1));
  if(!["","ACTIVE","ARCHIVED"].includes(status))return json({error:"INVALID_INPUT"},400);
  const period=ngoIndicatorSummaryPeriodSchema.safeParse({periodStart:url.searchParams.get("summaryStart")??undefined,periodEnd:url.searchParams.get("summaryEnd")??undefined});
  if(!period.success){const res=enterpriseValidationErrorResponse(period.error,"NGO_INDICATOR_INPUT_INVALID",req);res.headers.set("Cache-Control","private, no-store");return res;}
  const format=url.searchParams.get("format")||"json",locale=url.searchParams.get("locale")||"fr";
  if(!["json","csv"].includes(format)||!(locale==="fr"||locale==="en"))return json({error:"INVALID_INPUT"},400);
  try{
    if(format==="csv"){
      const startedAt=Date.now();
      const limited=await rateLimit(getRateLimitKey(req,`ngo-output-export:${organizationId}:${session.userId}`),30,60000);
      if(!limited.ok)return json({error:"Too many requests"},429);
      const summary=await prisma.$transaction(tx=>getProjectOutputSummary(tx,organizationId,session.userId,projectId,period.data),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-project-output-export"}})]);
      return new Response(projectOutputCsv(summary,locale),{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="dtsc-project-output.csv"',"X-Content-Type-Options":"nosniff"}});
    }
    return json(await prisma.$transaction(tx=>listProjectIndicators(tx,organizationId,session.userId,projectId,page,status,period.data),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
  }catch(error){return failure(error,req);}
}
export async function PATCH(req:Request,{params}:Params){
  if(!isSameOriginRequest(req))return json({error:"Forbidden"},403);
  const session=await getSession();if(!session)return json({error:"Unauthorized"},401);
  const {organizationId,projectId}=await params;
  if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return json({error:"Forbidden"},403);
  const limited=await rateLimit(getRateLimitKey(req,`ngo-indicator:${organizationId}:${session.userId}`),60,3600000);
  if(!limited.ok)return json({error:"Too many requests"},429);
  const body=await req.json().catch(()=>null);
  if(body?.action==="SET_PROJECT_INDICATOR_FRAMEWORK"){
    const input=ngoIndicatorFrameworkSchema.safeParse(body);
    if(!input.success)return enterpriseValidationErrorResponse(input.error,"NGO_INDICATOR_INPUT_INVALID",req);
    const startedAt=Date.now();
    try{
      const result=await prisma.$transaction(tx=>setProjectIndicatorFramework(tx,organizationId,session.userId,projectId,input.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-indicator-framework"}})]);
      return json(result);
    }catch(error){return failure(error,req);}
  }
  const parsed=ngoIndicatorSchema.safeParse(body);
  if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_INDICATOR_INPUT_INVALID",req);
  try{return json(await prisma.$transaction(tx=>setProjectIndicator(tx,organizationId,session.userId,projectId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}));}catch(error){return failure(error,req);}
}
