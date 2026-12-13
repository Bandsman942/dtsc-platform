import {handleNgoReports} from "@/lib/enterprise/ngo/http/report-snapshots";
import {listNgoProgramPortfolio} from "@/lib/enterprise/ngo/project-zones";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { assertNgoProgramAccess, createNgoProgram, ngoProgramCreateSchema,ngoProgramUpdateSchema,updateNgoProgram,getNgoProgramClosureReadiness } from "@/lib/enterprise/ngo/programs";
import { prisma } from "@/lib/prisma";
import {getProgramOutputSummary,programOutputCsv,ngoIndicatorSummaryPeriodSchema} from "@/lib/enterprise/ngo/project-indicators";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };
const headers = { "Cache-Control": "private, no-store" };
export async function GET(req: Request, { params }: Params) {
  const reportUrl=new URL(req.url);
  if(reportUrl.searchParams.get("view")==="report-snapshots"){const {organizationId}=await params;return handleNgoReports(req,organizationId,{scopeKind:"PROGRAM",scopeId:reportUrl.searchParams.get("programId")||""});}
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const { organizationId } = await params;
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const url = new URL(req.url);
  const search = url.searchParams.get("search")?.trim() || "";
  const status=url.searchParams.get("status")||"";
  if(!["","ACTIVE","CLOSED"].includes(status))return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
  if (search.length > 120) return NextResponse.json({ error: "SEARCH_TOO_LONG" }, { status: 400, headers });
  const page = Math.max(1, Math.min(10000, Math.trunc(Number(url.searchParams.get("page"))) || 1));
  const pageSize = Math.min(50, Math.max(5, Math.trunc(Number(url.searchParams.get("pageSize"))) || 20));
  try {
    const view=url.searchParams.get("view")||"";
    if(view==="portfolio"){
      const programId=url.searchParams.get("programId")?.trim()||"",archive=url.searchParams.get("archive")||"CURRENT";
      if(!programId||programId.length>191||!["CURRENT","ARCHIVED","ALL"].includes(archive))return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
      const limited=await rateLimit(getRateLimitKey(req,`ngo-program-portfolio:${session.userId}:${organizationId}`),120,60000);
      if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
      const result=await prisma.$transaction(tx=>listNgoProgramPortfolio(tx,organizationId,session.userId,programId,page,search,archive),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,programId,domain:"ngo-program-portfolio"}})]);
      return NextResponse.json(result,{headers});
    }
    if(view==="output-summary"){
      const programId=url.searchParams.get("programId")?.trim()||"",format=url.searchParams.get("format")||"json",locale=url.searchParams.get("locale")||"fr";
      if(!programId||programId.length>191||!["json","csv"].includes(format)||!(locale==="fr"||locale==="en"))return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
      const period=ngoIndicatorSummaryPeriodSchema.safeParse({periodStart:url.searchParams.get("summaryStart")??undefined,periodEnd:url.searchParams.get("summaryEnd")??undefined});
      if(!period.success){const response=enterpriseValidationErrorResponse(period.error,"NGO_INDICATOR_INPUT_INVALID",req);response.headers.set("Cache-Control","private, no-store");return response;}
      const limited=await rateLimit(getRateLimitKey(req,`ngo-program-output:${format}:${session.userId}:${organizationId}`),format==="csv"?30:120,60000);
      if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
      const summary=await prisma.$transaction(tx=>getProgramOutputSummary(tx,organizationId,session.userId,programId,period.data),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,programId,domain:"ngo-program-output"}})]);
      if(format==="csv")return new Response(programOutputCsv(summary,locale),{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="dtsc-program-output.csv"',"X-Content-Type-Options":"nosniff"}});
      return NextResponse.json({items:[summary],pagination:{page:1,pageSize:1,total:1,pageCount:1},canWrite:false,canManage:false},{headers});
    }
    if(view==="closure-readiness"){
      const programId=url.searchParams.get("programId")?.trim()||"";
      if(!programId||programId.length>191)return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
      const limited=await rateLimit(getRateLimitKey(req,`ngo-program-readiness:${session.userId}:${organizationId}`),120,60000);
      if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
      const readiness=await prisma.$transaction(tx=>getNgoProgramClosureReadiness(tx,organizationId,session.userId,programId),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-program-readiness"}})]);
      return NextResponse.json({items:[readiness],pagination:{page:1,pageSize:1,total:1,pageCount:1},canWrite:false,canManage:false},{headers});
    }
    if(view)return NextResponse.json({error:"INVALID_VIEW"},{status:400,headers});
    const result = await prisma.$transaction(async tx => {
      const access = await assertNgoProgramAccess(tx, organizationId, session.userId, "read");
      const where: Prisma.EnterpriseNgoProgramWhereInput = { organizationId, ...(status?{status}:{}), ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { reference: { contains: search, mode: "insensitive" } }] } : {}) };
      const [items, total] = await Promise.all([
        tx.enterpriseNgoProgram.findMany({ where, orderBy: [{ name: "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize, select: { id: true, reference: true, name: true, description: true,status:true,revision:true, _count: { select: { projects: { where: { organizationId, archivedAt: null } } } } } }),
        tx.enterpriseNgoProgram.count({ where }),
      ]);
      return { items, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, canWrite: access.canWrite,canManage:access.canManage };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "ngo-programs" } });
    return NextResponse.json(result, { headers });
  } catch (error) { const response=enterpriseDomainErrorResponse(error, "NGO_PROGRAM_READ_FAILED", req);response.headers.set("Cache-Control","private, no-store");return response; }
}
export async function POST(req: Request, { params }: Params) {
  const reportUrl=new URL(req.url);
  if(reportUrl.searchParams.get("view")==="report-snapshots"){const {organizationId}=await params;return handleNgoReports(req,organizationId,{scopeKind:"PROGRAM",scopeId:reportUrl.searchParams.get("programId")||""});}
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const { organizationId } = await params;
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const limited = await rateLimit(getRateLimitKey(req, `ngo-program-create:${session.userId}:${organizationId}`), 40, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers });
  const body=await req.json().catch(()=>null);
  if(body&&typeof body==="object"&&body.action==="UPDATE_PROGRAM"){
    const parsed=ngoProgramUpdateSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_PROGRAM_INPUT_INVALID",req);
    try{return NextResponse.json(await prisma.$transaction(tx=>updateNgoProgram(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}),{headers});}catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2034")return NextResponse.json({error:"REVISION_CONFLICT"},{status:409,headers});return enterpriseDomainErrorResponse(error,"NGO_PROGRAM_UPDATE_FAILED",req);}
  }
  const parsed = ngoProgramCreateSchema.safeParse(body);
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "NGO_PROGRAM_INPUT_INVALID", req);
  try {
    const program = await prisma.$transaction(tx => createNgoProgram(tx, organizationId, session.userId, parsed.data), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await Promise.allSettled([writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "ngo-programs" } })]);
    return NextResponse.json({ program }, { status: 201, headers });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return NextResponse.json({ error: "REVISION_CONFLICT" }, { status: 409, headers });
    return enterpriseDomainErrorResponse(error, "NGO_PROGRAM_CREATE_FAILED", req);
  }
}
