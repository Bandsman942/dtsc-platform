import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { resolveEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { assertFundingScheduleAccess, cancelFundingTranche, createFundingTranche, ngoTrancheCancelSchema, ngoTrancheCreateSchema, scheduledTotal, scheduleWritable, ngoRestrictionSchema, setFundingRestriction } from "@/lib/enterprise/ngo/funding-tranches";
import { listProjectAllocationView, ngoProjectAllocationSchema, setProjectAllocation } from "@/lib/enterprise/ngo/project-funding-allocations";
import {expenseAttributionSchema,listExpenseAttributions,setExpenseAttribution} from "@/lib/enterprise/ngo/expense-attributions";
import { listBudgetAllocationView, ngoBudgetAllocationSchema, setBudgetAllocation } from "@/lib/enterprise/ngo/budget-funding-allocations";
import {returnRequestSchema,returnDecisionSchema,listNgoReturnRequests,listNgoReturnEvidenceCandidates,requestNgoReturn,decideNgoReturn} from "@/lib/enterprise/ngo/return-requests";
import {bankReturnSchema,listBankReturns,setBankReturn} from "@/lib/enterprise/ngo/bank-return-links";
import {fundingAgreementSummary,fundingSummaryCsv,listBankCreditLinks,ngoBankCreditSchema,ngoBankCreditFilterSchema,setBankCreditLink} from "@/lib/enterprise/ngo/bank-credit-links";
import {inKindCreateSchema,inKindDecisionSchema,listInKindReceipts,listFirstInKindLots,listFirstInKindWarehouses,listFirstInKindItems,requestInKindReceipt,decideInKindReceipt} from "@/lib/enterprise/ngo/in-kind-receipts";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; contractId: string }> };
const headers = { "Cache-Control": "private, no-store" };
function responseError(error: unknown, req: Request) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) return NextResponse.json({ error: "REVISION_CONFLICT" }, { status: 409, headers });
  const response = enterpriseDomainErrorResponse(error, "NGO_TRANCHE_OPERATION_FAILED", req);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const { organizationId, contractId } = await params;
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const url = new URL(req.url);
  const page = Math.max(1, Math.min(10000, Math.trunc(Number(url.searchParams.get("page"))) || 1));
  const pageSize = 20;
  const status = url.searchParams.get("status") || "";
  const due = url.searchParams.get("due") || "";
  if (due && due !== "PAST") return NextResponse.json({ error: "INVALID_DUE_FILTER" }, { status: 400, headers });
  if (status && !["PLANNED", "CANCELLED"].includes(status)) return NextResponse.json({ error: "INVALID_STATUS" }, { status: 400, headers });
  try {
    const view = url.searchParams.get("view") || "";
    if(view==="in-kind-receipts"||view==="in-kind-positions"||view==="in-kind-lots"||view==="in-kind-empty-warehouses"||view==="in-kind-empty-items"){
      const warehouseId=url.searchParams.get("warehouseId")?.trim()||"";
      if(view==="in-kind-empty-items"&&(!warehouseId||warehouseId.length>191))return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
      const search=url.searchParams.get("search")?.trim()||"";
      if(search.length>120)return NextResponse.json({error:"SEARCH_TOO_LONG"},{status:400,headers});
      const limited=await rateLimit(getRateLimitKey(req,`ngo-in-kind-read:${session.userId}:${organizationId}`),120,60000);
      if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
      const result=await prisma.$transaction(async tx=>{
        if(view==="in-kind-lots")return listFirstInKindLots(tx,organizationId,session.userId,contractId,page,search);
        if(view==="in-kind-empty-warehouses")return listFirstInKindWarehouses(tx,organizationId,session.userId,contractId,page,search);
        if(view==="in-kind-empty-items")return listFirstInKindItems(tx,organizationId,session.userId,contractId,warehouseId,page,search);
        return listInKindReceipts(tx,organizationId,session.userId,contractId,page,search,view==="in-kind-positions");
      },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,contractId,domain:"ngo-in-kind-receipts"}})]);
      return NextResponse.json(result,{headers});
    }
    if(view==="funding-summary"){
      const limited=await rateLimit(getRateLimitKey(req,`ngo-funding-summary:${session.userId}:${organizationId}`),120,60000);
      if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
      const summary=await prisma.$transaction(tx=>fundingAgreementSummary(tx,organizationId,session.userId,contractId),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,contractId,domain:"ngo-funding-summary"}})]);
      const format=url.searchParams.get("format")||"json",locale=url.searchParams.get("locale")||"fr";
      if(!["json","csv"].includes(format)||!(locale==="fr"||locale==="en"))return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
      if(format==="csv")return new Response(fundingSummaryCsv(summary,locale),{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="dtsc-funding-summary.csv"',"X-Content-Type-Options":"nosniff"}});
      return NextResponse.json({items:[summary],pagination:{page:1,pageSize:1,total:1,pageCount:1},canManage:false,canWrite:false},{headers});
    }
    if(view==="return-requests"||view==="return-request-evidence"){
      const search=url.searchParams.get("search")?.trim()||"",filter=url.searchParams.get("requestStatus")||"",requestId=url.searchParams.get("requestId")||"";
      if(search.length>120||!["","PENDING","APPROVED","REJECTED","WITHDRAWN","CANCELLED","EVIDENCE_LINKED"].includes(filter)||(view==="return-request-evidence"&&(!requestId||requestId.length>191)))return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
      const limited=await rateLimit(getRateLimitKey(req,`ngo-return-requests:${session.userId}:${organizationId}`),120,60000);
      if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
      const result=await prisma.$transaction(async tx=>view==="return-requests"?listNgoReturnRequests(tx,organizationId,session.userId,contractId,page,search,filter):listNgoReturnEvidenceCandidates(tx,organizationId,session.userId,contractId,requestId,page,search),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,contractId,domain:"ngo-return-requests"}})]);
      return NextResponse.json(result,{headers});
    }
    if(view==="bank-returns"||view==="bank-return-candidates"){
      const search=url.searchParams.get("search")?.trim()||"";
      if(search.length>120)return NextResponse.json({error:"SEARCH_TOO_LONG"},{status:400,headers});
      const limited=await rateLimit(getRateLimitKey(req,`ngo-bank-returns:${session.userId}:${organizationId}`),120,60000);
      if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
      const result=await prisma.$transaction(tx=>listBankReturns(tx,organizationId,session.userId,contractId,page,search,view==="bank-return-candidates"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      return NextResponse.json(result,{headers});
    }
    if(view==="bank-credits"||view==="bank-credit-candidates"){
      const search=url.searchParams.get("search")?.trim()||"";
      if(search.length>120)return NextResponse.json({error:"SEARCH_TOO_LONG"},{status:400,headers});
      const filter=ngoBankCreditFilterSchema.safeParse({status:url.searchParams.get("linkStatus")||"",from:url.searchParams.get("from")??undefined,to:url.searchParams.get("to")??undefined});
      if(!filter.success)return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
      return NextResponse.json(await prisma.$transaction(tx=>listBankCreditLinks(tx,organizationId,session.userId,contractId,page,search,view==="bank-credit-candidates",filter.data),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}),{headers});
    }
    if(view==="expense-attributions"||view==="expense-attribution-candidates"){
      const projectId=url.searchParams.get("projectId")?.trim()||"",budgetLineId=url.searchParams.get("budgetLineId")?.trim()||"",search=url.searchParams.get("search")?.trim()||"";
      if(!projectId||projectId.length>191||!budgetLineId||budgetLineId.length>191||search.length>120)return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
      const limited=await rateLimit(getRateLimitKey(req,`ngo-expense-attributions:${session.userId}:${organizationId}`),120,60000);
      if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
      const result=await prisma.$transaction(tx=>listExpenseAttributions(tx,organizationId,session.userId,contractId,projectId,budgetLineId,page,search,view==="expense-attribution-candidates"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,contractId,domain:"ngo-expense-attributions"}})]);
      return NextResponse.json(result,{headers});
    }
    if (view === "budget-allocations" || view === "allocation-budget-lines") {
      const search=url.searchParams.get("search")?.trim()||"";
      const projectId=url.searchParams.get("projectId")?.trim()||"";
      if(!projectId||projectId.length>191||search.length>120)return NextResponse.json({error:"NGO_ALLOCATION_INPUT_INVALID"},{status:400,headers});
      const limited=await rateLimit(getRateLimitKey(req,`ngo-budget-allocations:${session.userId}:${organizationId}`),120,60000);
      if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
      const result=await prisma.$transaction(tx=>listBudgetAllocationView(tx,organizationId,session.userId,contractId,projectId,page,search,view==="allocation-budget-lines"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,contractId,domain:"ngo-budget-allocations"}})]);
      return NextResponse.json(result,{headers});
    }
    if (view === "allocations" || view === "allocation-projects") {
      const search = url.searchParams.get("search")?.trim() || "";
      if (search.length > 120) return NextResponse.json({error:"SEARCH_TOO_LONG"},{status:400,headers});
      const result = await prisma.$transaction(tx => listProjectAllocationView(tx,organizationId,session.userId,contractId,page,search,view === "allocation-projects"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      return NextResponse.json(result,{headers});
    }
    if (view) return NextResponse.json({error:"INVALID_VIEW"},{status:400,headers});
    const result = await prisma.$transaction(async tx => {
      const { contract, canManage } = await assertFundingScheduleAccess(tx, organizationId, session.userId, contractId, false);
      const businessDate = await resolveEnterpriseBusinessDate(tx, organizationId);
      const today = new Date(businessDate + "T00:00:00.000Z");
      const pastWhere = { organizationId, contractId, status: "PLANNED", dueDate: { lt: today } };
      const where = { organizationId, contractId, ...(status ? { status } : {}), ...(due === "PAST" ? { AND: [pastWhere] } : {}) };
      const [items, total, planned, past] = await Promise.all([
        tx.enterpriseNgoFundingTranche.findMany({ where, orderBy: [{ dueDate: "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize, select: { id: true, reference: true, amount: true, dueDate: true, conditionNote: true, status: true, cancellationReason: true, revision: true } }),
        tx.enterpriseNgoFundingTranche.count({ where }), scheduledTotal(tx, organizationId, contractId),
        tx.enterpriseNgoFundingTranche.aggregate({ where: pastWhere, _count: { _all: true }, _sum: { amount: true } }),
      ]);
      return { items, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, canWrite: canManage && scheduleWritable(contract.status), canManage: canManage && ["APPROVED", "ACTIVE", "SUSPENDED", "TERMINATED", "EXPIRED"].includes(contract.status), restrictionType: contract.ngoRestrictionType, restrictionNote: contract.ngoRestrictionNote, contractRevision: contract.revision, businessDate, pastScheduledCount: past._count._all, pastScheduledAmount: (past._sum.amount ?? new Prisma.Decimal(0)).toFixed(2), currency: contract.currency, contractualAmount: contract.indicativeAmount?.toFixed(2) ?? null, scheduledAmount: planned.toFixed(2), unscheduledAmount: contract.indicativeAmount?.minus(planned).toFixed(2) ?? null };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, contractId, domain: "ngo-tranches" } });
    return NextResponse.json(result, { headers });
  } catch (error) { return responseError(error, req); }
}

async function mutate(req: Request, params: Params["params"], cancel: boolean) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const { organizationId, contractId } = await params;
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const limited = await rateLimit(getRateLimitKey(req, `ngo-tranche:${session.userId}:${organizationId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers });
  const body = await req.json().catch(() => null);
  try {
    let result;
    if(cancel&&body&&typeof body==="object"&&body.action==="REQUEST_IN_KIND_RECEIPT"){
      const parsed=inKindCreateSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_IN_KIND_ESTIMATE_INVALID",req);
      result=await prisma.$transaction(tx=>requestInKindReceipt(tx,organizationId,session.userId,contractId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(cancel&&body&&typeof body==="object"&&body.action==="DECIDE_IN_KIND_RECEIPT"){
      const parsed=inKindDecisionSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_IN_KIND_ESTIMATE_INVALID",req);
      result=await prisma.$transaction(tx=>decideInKindReceipt(tx,organizationId,session.userId,contractId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(cancel&&body&&typeof body==="object"&&body.action==="SET_EXPENSE_ATTRIBUTION"){
      const parsed=expenseAttributionSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ALLOCATION_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>setExpenseAttribution(tx,organizationId,session.userId,contractId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(cancel&&body&&typeof body==="object"&&body.action==="REQUEST_NGO_RETURN"){
      const parsed=returnRequestSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_RETURN_REQUEST_INVALID",req);
      result=await prisma.$transaction(tx=>requestNgoReturn(tx,organizationId,session.userId,contractId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(cancel&&body&&typeof body==="object"&&body.action==="DECIDE_NGO_RETURN"){
      const parsed=returnDecisionSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_RETURN_REQUEST_INVALID",req);
      result=await prisma.$transaction(tx=>decideNgoReturn(tx,organizationId,session.userId,contractId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(cancel&&body&&typeof body==="object"&&body.action==="SET_BANK_RETURN_LINK"){
      const parsed=bankReturnSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BANK_RETURN_INVALID",req);
      result=await prisma.$transaction(tx=>setBankReturn(tx,organizationId,session.userId,contractId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(cancel&&body&&typeof body==="object"&&body.action==="SET_BANK_CREDIT_LINK"){
      const parsed=ngoBankCreditSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BANK_CREDIT_INVALID",req);
      result=await prisma.$transaction(tx=>setBankCreditLink(tx,organizationId,session.userId,contractId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(cancel&&body&&typeof body==="object"&&body.action==="SET_BUDGET_ALLOCATION"){
      const parsed=ngoBudgetAllocationSchema.safeParse(body);
      if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ALLOCATION_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>setBudgetAllocation(tx,organizationId,session.userId,contractId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    } else if (cancel && body && typeof body === "object" && body.action === "SET_PROJECT_ALLOCATION") {
      const parsed = ngoProjectAllocationSchema.safeParse(body);
      if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error,"NGO_ALLOCATION_INPUT_INVALID",req);
      result = await prisma.$transaction(tx => setProjectAllocation(tx,organizationId,session.userId,contractId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    } else if (cancel && body && typeof body === "object" && body.action === "SET_RESTRICTION") {
      const parsed = ngoRestrictionSchema.safeParse(body);
      if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "NGO_RESTRICTION_INPUT_INVALID", req);
      result = await prisma.$transaction(tx => setFundingRestriction(tx, organizationId, session.userId, contractId, parsed.data), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } else if (cancel) {
      const parsed = ngoTrancheCancelSchema.safeParse(body);
      if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "NGO_TRANCHE_INPUT_INVALID", req);
      result = await prisma.$transaction(tx => cancelFundingTranche(tx, organizationId, session.userId, contractId, parsed.data), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } else {
      const parsed = ngoTrancheCreateSchema.safeParse(body);
      if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "NGO_TRANCHE_INPUT_INVALID", req);
      result = await prisma.$transaction(tx => createFundingTranche(tx, organizationId, session.userId, contractId, parsed.data), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    }
    await Promise.allSettled([writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, contractId, domain: "ngo-tranches" } })]);
    return NextResponse.json(result, { headers });
  } catch (error) { return responseError(error, req); }
}
export async function POST(req: Request, { params }: Params) { return mutate(req, params, false); }
export async function PATCH(req: Request, { params }: Params) { return mutate(req, params, true); }
