import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterpriseDomainErrorResponse } from "@/lib/enterprise/common/http";
import { getActiveEnterpriseSelfEmployee } from "@/lib/enterprise/hr-payroll/self-service";
import { timesheetCreateSchema } from "@/lib/enterprise/hr-payroll/schemas";
import { createEnterpriseTimesheet } from "@/lib/enterprise/hr-payroll/timesheets";
import { enterpriseEmployeeApprovalReadScope } from "@/lib/enterprise/hr-payroll/read-scope";
import { hrListRequest, hrSearch, PRIVATE_HEADERS, statusCounts } from "@/lib/enterprise/hr-payroll/route-tools";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [approvalAccess, submitAccess, manageAccess, selfEmployee] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "approve" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "submit" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "manage" }),
    getActiveEnterpriseSelfEmployee(session, organizationId),
  ]);
  const list = hrListRequest(req);
  if (list.tooLong) return list.tooLong;
  const businessPeriod = financeBusinessDateRange(req);
  if (!businessPeriod.ok) return businessPeriod.response;
  const actorScope = enterpriseEmployeeApprovalReadScope({
    canManage: Boolean(manageAccess),
    selfEmployeeId: selfEmployee?.id,
    approverUserId: approvalAccess ? session.userId : undefined,
  });
  const searched: Prisma.EnterpriseTimesheetWhereInput = { AND: [
    { organizationId, archivedAt: null }, actorScope, hrSearch(list.search),
    list.id ? { id: list.id } : {}, list.employeeId ? { employeeId: list.employeeId } : {},
    { ...(businessPeriod.to ? { periodStart: { lte: businessPeriod.to } } : {}), ...(businessPeriod.from ? { periodEnd: { gte: businessPeriod.from } } : {}) },
  ] };
  const toDecide: Prisma.EnterpriseTimesheetWhereInput = { status: "SUBMITTED", approverUserId: approvalAccess ? session.userId : "" };
  const where: Prisma.EnterpriseTimesheetWhereInput = { AND: [searched, list.scope === "TO_DECIDE" ? toDecide : list.status ? { status: list.status } : {}] };
  const [rawItems, total, groups, decideTotal] = await Promise.all([
    prisma.enterpriseTimesheet.findMany({
      where,
      orderBy: [{ periodEnd: "desc" }, { createdAt: "desc" }],
      ...list.window,
      include: {
        employee: { select: { id: true, employeeNumber: true, displayName: true } },
        entries: { orderBy: [{ workDate: "asc" }, { createdAt: "asc" }] },
      },
    }),
    prisma.enterpriseTimesheet.count({ where }),
    prisma.enterpriseTimesheet.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    prisma.enterpriseTimesheet.count({ where: { AND: [searched, toDecide] } }),
  ]);
  const senders = rawItems.some((item) => item.status === "SUBMITTED") ? await prisma.enterpriseApproval.findMany({
    where: { organizationId, targetEntityType: "EnterpriseTimesheet", targetEntityId: { in: rawItems.map((item) => item.id) }, status: "PENDING", archivedAt: null, requestedByUserId: session.userId },
    select: { targetEntityId: true },
  }) : [];
  const sentByMe = new Set(senders.map((approval) => approval.targetEntityId));
  const items = rawItems.map((item) => {
    const theirs = item.employeeId === selfEmployee?.id;
    return {
      ...item,
      canDecide: Boolean(approvalAccess && item.status === "SUBMITTED" && item.approverUserId === session.userId),
      canWithdraw: Boolean(submitAccess && item.status === "SUBMITTED" && (manageAccess || theirs || sentByMe.has(item.id))),
      // A refused or withdrawn sheet is corrected by its person, or by whoever writes them for others.
      canResend: Boolean(submitAccess && ["REJECTED", "CANCELLED"].includes(item.status) && (access.canWrite || theirs)),
    };
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "timesheets", page: list.page } });
  return NextResponse.json({ items, pagination: list.pagination(total), statusTotals: { ...statusCounts(groups), TO_DECIDE: decideTotal }, canManage: access.canManage, canWrite: Boolean(submitAccess) }, { headers: PRIVATE_HEADERS });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-timesheet-create:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "submit" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = timesheetCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "TIMESHEETS_INPUT_INVALID", req);
  const [manageAccess, writeAccess] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "manage" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "write" }),
  ]);
  if (!manageAccess && !writeAccess) {
    const selfEmployee = await getActiveEnterpriseSelfEmployee(session, organizationId);
    if (!selfEmployee || selfEmployee.id !== parsed.data.employeeId) return enterpriseDomainErrorResponse(new EnterpriseDomainError("EMPLOYEE_TIMESHEET_NOT_OWNED", 403), "TIMESHEET_CREATE_FAILED", req);
  }
  try {
    const timesheet = await createEnterpriseTimesheet(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_TIMESHEET_SUBMITTED", entity: "EnterpriseTimesheet", entityId: timesheet.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "timesheets" } });
    return NextResponse.json({ ok: true, timesheet }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "TIMESHEET_CREATE_FAILED", req);
  }
}
