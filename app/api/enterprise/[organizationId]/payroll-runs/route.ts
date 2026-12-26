import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getEnterpriseAccountingAccess } from "@/lib/enterprise/accounting/access";
import type { EnterpriseFinanceAction, EnterpriseFinanceModuleCode } from "@/lib/enterprise/accounting/constants";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { payrollAmountTotals, payrollPageTotals } from "@/lib/enterprise/common/analytics";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { prepareEnterprisePayrollRun } from "@/lib/enterprise/hr-payroll/payroll";
import { payrollRunPrepareSchema } from "@/lib/enterprise/hr-payroll/schemas";
import { enterprisePayrollRunReadScope } from "@/lib/enterprise/hr-payroll/read-scope";
import { hrListRequest, statusCounts } from "@/lib/enterprise/hr-payroll/route-tools";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

/** Money that has left the company, as opposed to a payment still being prepared or approved. */
const PAID_STATUSES = ["CONFIRMED", "RECONCILED"];

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [approvalAccess, writeAccess, manageAccess] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "approve" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "write" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "manage" }),
  ]);
  const list = hrListRequest(req);
  if (list.tooLong) return list.tooLong;
  const businessPeriod = financeBusinessDateRange(req);
  if (!businessPeriod.ok) return businessPeriod.response;
  const businessDateFilter = businessPeriod.from || businessPeriod.to ? { createdAt: { gte: businessPeriod.from || undefined, lte: businessPeriod.to || undefined } } : {};
  const { page, pageSize, status } = list;
  const payrollPeriodId = new URL(req.url).searchParams.get("payrollPeriodId")?.trim() || "";
  // Read permission alone never grants an enterprise-wide compensation register.
  // Only payroll managers have full scope; designated approvers/preparers see their runs.
  const actorScope = enterprisePayrollRunReadScope({
    canManage: Boolean(manageAccess),
    approverUserId: approvalAccess ? session.userId : undefined,
    preparerUserId: writeAccess ? session.userId : undefined,
  });
  const authorized = { organizationId, archivedAt: null, ...actorScope };
  const searched: Prisma.EnterprisePayrollRunWhereInput = { AND: [
    { ...authorized, ...businessDateFilter },
    payrollPeriodId ? { payrollPeriodId } : {}, list.id ? { id: list.id } : {},
    list.search ? { OR: [{ reference: { contains: list.search, mode: "insensitive" } }, { payrollPeriod: { is: { OR: [{ name: { contains: list.search, mode: "insensitive" } }, { code: { contains: list.search, mode: "insensitive" } }] } } }, { items: { some: { employee: { displayName: { contains: list.search, mode: "insensitive" } } } } }] } : {},
  ] };
  const toDecide: Prisma.EnterprisePayrollRunWhereInput = { status: "PENDING_APPROVAL", approverUserId: approvalAccess ? session.userId : "" };
  // Approved but not in the books yet: what the financial close asks for before a month can end.
  const booked = manageAccess ? await prisma.enterpriseJournalEntry.findMany({ where: { organizationId, sourceEntityType: "EnterprisePayrollRun", postingEvent: "PAYROLL_APPROVED", status: "POSTED" }, select: { sourceEntityId: true } }) : [];
  const toPost: Prisma.EnterprisePayrollRunWhereInput = { status: "APPROVED", id: { notIn: booked.flatMap((entry) => entry.sourceEntityId ? [entry.sourceEntityId] : []) } };
  const where: Prisma.EnterprisePayrollRunWhereInput = { AND: [searched, list.scope === "TO_DECIDE" ? toDecide : list.scope === "TO_POST" && manageAccess ? toPost : status ? { status } : {}] };
  if (!manageAccess && !approvalAccess && !writeAccess) {
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "payroll-runs-self-only" } });
    return NextResponse.json({ items: [], pagination: { page, pageSize, total: 0, pageCount: 1 }, metrics: { pendingApproval: 0, approved: 0 }, canManage: false }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const [rawItems, total, filteredGroups, generalGroups, statusGroups, decideTotal, postTotal] = await prisma.$transaction(async (tx) => {
    const aggregate = (scope: Prisma.EnterprisePayrollRunWhereInput) => tx.enterprisePayrollRun.groupBy({
      by: ["currency", "status"],
      where: scope,
      _sum: { grossAmount: true, bonusAmount: true, deductionAmount: true, netAmount: true },
      _count: { _all: true },
    });
    const general = aggregate(authorized);
    const hasFilters = Boolean(status || list.scope || list.id || list.search || payrollPeriodId || businessPeriod.from || businessPeriod.to);
    return Promise.all([
      tx.enterprisePayrollRun.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          payrollPeriod: true,
          items: { include: { employee: { select: { employeeNumber: true, displayName: true } }, payslip: true } },
        },
      }),
      tx.enterprisePayrollRun.count({ where }),
      hasFilters ? aggregate(where) : general,
      general,
      tx.enterprisePayrollRun.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
      tx.enterprisePayrollRun.count({ where: { AND: [searched, toDecide] } }),
      manageAccess ? tx.enterprisePayrollRun.count({ where: { AND: [searched, toPost] } }) : 0,
    ]);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const countByStatus = (status: string) => filteredGroups.reduce((sum, group) => sum + (group.status === status ? group._count._all : 0), 0);
  // What comes after the approval is Finance's: whether the payroll is in the books, what has been paid of it, and who may go on.
  const approvedIds = rawItems.filter((item) => item.status === "APPROVED").map((item) => item.id);
  const finance = (moduleCode: EnterpriseFinanceModuleCode, action: EnterpriseFinanceAction) => approvedIds.length ? getEnterpriseAccountingAccess({ session, organizationId, moduleCode, action }).catch(() => null) : null;
  const [entries, payments, postAccess, payAccess] = await Promise.all([
    approvedIds.length ? prisma.enterpriseJournalEntry.findMany({ where: { organizationId, sourceEntityType: "EnterprisePayrollRun", sourceEntityId: { in: approvedIds }, postingEvent: "PAYROLL_APPROVED", status: "POSTED" }, select: { sourceEntityId: true, number: true } }) : [],
    approvedIds.length ? prisma.enterprisePayment.groupBy({ by: ["payrollRunId", "status"], where: { organizationId, payrollRunId: { in: approvedIds }, status: { notIn: ["CANCELLED", "REVERSED"] } }, _sum: { amount: true } }) : [],
    finance("FINANCE_PAYABLES", "post"),
    finance("FINANCE_PAYMENTS", "create"),
  ]);
  const entryByRun = new Map(entries.map((entry) => [entry.sourceEntityId, entry.number]));
  const items = rawItems.map((item) => {
    const own = payments.filter((payment) => payment.payrollRunId === item.id);
    const sum = (rows: typeof own) => rows.reduce((amount, payment) => amount.plus(payment._sum.amount || 0), new Prisma.Decimal(0));
    const paidAmount = sum(own.filter((payment) => PAID_STATUSES.includes(payment.status)));
    const committedAmount = sum(own);
    const approved = item.status === "APPROVED";
    return {
      ...item,
      journalEntryNumber: entryByRun.get(item.id) || null,
      paidAmount, committedAmount,
      canDecide: Boolean(approvalAccess && item.status === "PENDING_APPROVAL" && item.approverUserId === session.userId),
      canSubmit: Boolean(writeAccess && item.status === "PREPARED"),
      canCancel: Boolean(writeAccess && ["PREPARED", "REJECTED"].includes(item.status)),
      canWithdraw: Boolean(writeAccess && item.status === "PENDING_APPROVAL" && (manageAccess || item.submittedByUserId === session.userId)),
      canPost: Boolean(postAccess && approved && !entryByRun.has(item.id)),
      canPay: Boolean(payAccess && approved && committedAmount.lessThan(item.netAmount)),
    };
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "payroll-runs", page } });
  return NextResponse.json({
    items,
    pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    metrics: { pendingApproval: countByStatus("PENDING_APPROVAL"), approved: countByStatus("APPROVED") },
    statusTotals: { ...statusCounts(statusGroups), TO_DECIDE: decideTotal, TO_POST: postTotal },
    filteredTotals: payrollAmountTotals(filteredGroups),
    generalTotals: payrollAmountTotals(generalGroups),
    pageTotals: payrollPageTotals(rawItems),
    canManage: access.canManage,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-payroll-run-prepare:${session.userId}`), 40, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = payrollRunPrepareSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "PAYROLL_INPUT_INVALID", req);
  try {
    const payrollRun = await prepareEnterprisePayrollRun(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_PAYROLL_RUN_PREPARED", entity: "EnterprisePayrollRun", entityId: payrollRun.id, request: req, metadata: { organizationId, paymentCreated: false } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "payroll-runs" } });
    return NextResponse.json({ ok: true, payrollRun }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "PAYROLL_RUN_PREPARE_FAILED", req);
  }
}
