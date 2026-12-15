import {Prisma} from "@prisma/client";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {prisma} from "@/lib/prisma";
import {writeApiLog} from "@/lib/audit";
import {rateLimit,getRateLimitKey} from "@/lib/rate-limit";
import {isSameOriginRequest} from "@/lib/request-security";
import {enterpriseDomainErrorResponse,enterpriseValidationErrorResponse} from "@/lib/enterprise/common/http";
import {ngoReportCaptureSchema,ngoReportScopeSchema,listNgoReports,captureNgoReport,downloadNgoReport,exportNgoAgreementFinance,type NgoReportScope} from "@/lib/enterprise/ngo/report-snapshots";
const headers={"Cache-Control":"private, no-store"};
const json=(v:unknown,status=200)=>NextResponse.json(v,{status,headers});
export async function handleNgoReports(req:Request,organizationId:string,scope:NgoReportScope){
 const startedAt=Date.now(),session=await getSession();
 if(!session)return json({error:"Unauthorized"},401);
 if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return json({error:"Forbidden"},403);
 const parsedScope=ngoReportScopeSchema.safeParse(scope);
 if(!parsedScope.success)return json({error:"INVALID_INPUT"},400);
 const write=req.method!=="GET";
 if(write&&!isSameOriginRequest(req))return json({error:"Forbidden"},403);
 const url=new URL(req.url),reportId=url.searchParams.get("reportId")||"",agreementId=url.searchParams.get("agreementId")||"",locale=url.searchParams.get("locale")||"fr";
 if(reportId.length>191||agreementId.length>191||(agreementId&&(write||reportId))||!["fr","en"].includes(locale))return json({error:"INVALID_INPUT"},400);
 const limited=await rateLimit(getRateLimitKey(req,`ngo-report-snapshot:${write?"write":"read"}:${organizationId}:${session.userId}`),write?20:60,60000);
 if(!limited.ok)return json({error:"Too many requests"},429);
 try{
  let result;
  if(write){
   const parsed=ngoReportCaptureSchema.safeParse(await req.json().catch(()=>null));
   if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_REPORT_SCOPE_INCOMPLETE",req);
   result=await prisma.$transaction(tx=>captureNgoReport(tx,organizationId,session.userId,parsedScope.data,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }else if(agreementId){
   const file=await prisma.$transaction(tx=>exportNgoAgreementFinance(tx,organizationId,session.userId,parsedScope.data,agreementId,locale==="en"?"en":"fr"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
   await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-agreement-finance-export",agreementId}})]);
   return new Response(file.csv,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="dtsc-ngo-agreement-finance.csv"',"X-Content-Type-Options":"nosniff"}});
  }else if(reportId){
   const file=await prisma.$transaction(tx=>downloadNgoReport(tx,organizationId,session.userId,parsedScope.data,reportId,locale==="en"?"en":"fr"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
   await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-report-download",reportId}})]);
   return new Response(file.csv,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="dtsc-ngo-accountability.csv"',"X-Content-Type-Options":"nosniff"}});
  }else{
   const page=Math.max(1,Math.min(10000,Math.trunc(Number(url.searchParams.get("page")))||1));
   result=await prisma.$transaction(tx=>listNgoReports(tx,organizationId,session.userId,parsedScope.data,page),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }
  await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-report-snapshot",scopeKind:scope.scopeKind,scopeId:scope.scopeId}})]);
  return json(result);
 }catch(error){
  if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return json({error:"REVISION_CONFLICT"},409);
  const response=enterpriseDomainErrorResponse(error,"NGO_REPORT_SCOPE_INCOMPLETE",req);response.headers.set("Cache-Control","private, no-store");return response;
 }
}
