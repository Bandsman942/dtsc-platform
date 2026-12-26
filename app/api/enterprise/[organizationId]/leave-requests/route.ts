import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { enterpriseBusinessToday } from "@/lib/enterprise/business-context";
import { createEnterpriseLeaveRequest, leaveCanBeCancelled } from "@/lib/enterprise/hr-payroll/leave";
import { enterpriseEmployeeApprovalReadScope } from "@/lib/enterprise/hr-payroll/read-scope";
import { hrListRequest, hrSearch, PRIVATE_HEADERS, statusCounts } from "@/lib/enterprise/hr-payroll/route-tools";
import { getActiveEnterpriseSelfEmployee } from "@/lib/enterprise/hr-payroll/self-service";
import { leaveRequestCreateSchema } from "@/lib/enterprise/hr-payroll/schemas";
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
  const list = hrListRequest(req);
  if (list.tooLong) return list.tooLong;
  const businessPeriod = financeBusinessDateRange(req);
  if (!businessPeriod.ok) return businessPeriod.response;
  const [approvalAccess, submitAccess, selfEmployee, today] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "approve" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "submit" }),
    getActiveEnterpriseSelfEmployee(session, organizationId),
    enterpriseBusinessToday(prisma, organizationId),
  ]);
  // Why someone is away is theirs: their own requests, those they decide or sent for a colleague, and everything for HR only.
  const actorScope: Prisma.EnterpriseLeaveRequestWhereInput = access.canAdminister ? {} : {
    OR: [...enterpriseEmployeeApprovalReadScope({ canManage: false, selfEmployeeId: selfEmployee?.id, approverUserId: approvalAccess ? session.userId : undefined }).OR ?? [], { requestedByUserId: session.userId }],
  };
  const searched: Prisma.EnterpriseLeaveRequestWhereInput = { AND: [
    { organizationId, archivedAt: null }, actorScope, hrSearch(list.search),
    list.id ? { id: list.id } : {}, list.employeeId ? { employeeId: list.employeeId } : {},
    // A leave belongs to a period when it covers one of its days.
    { ...(businessPeriod.to ? { startDate: { lte: businessPeriod.to } } : {}), ...(businessPeriod.from ? { endDate: { gte: businessPeriod.from } } : {}) },
  ] };
  const toDecide: Prisma.EnterpriseLeaveRequestWhereInput = { status: "SUBMITTED", approverUserId: approvalAccess ? session.userId : "" };
  const day = new Date(`${today}T00:00:00.000Z`);
  const away: Prisma.EnterpriseLeaveRequestWhereInput = { status: "APPROVED", startDate: { lte: day }, endDate: { gte: day } };
  const where: Prisma.EnterpriseLeaveRequestWhereInput = { AND: [searched, list.scope === "TO_DECIDE" ? toDecide : list.scope === "AWAY" ? away : list.status ? { status: list.status } : {}] };
  const [rawItems, total, groups, decideTotal, awayTotal] = await Promise.all([
    prisma.enterpriseLeaveRequest.findMany({ where, orderBy: [{ startDate: "desc" }, { createdAt: "desc" }], ...list.window, include: { employee: { select: { id: true, employeeNumber: true, displayName: true } } } }),
    prisma.enterpriseLeaveRequest.count({ where }),
    prisma.enterpriseLeaveRequest.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    prisma.enterpriseLeaveRequest.count({ where: { AND: [searched, toDecide] } }),
    prisma.enterpriseLeaveRequest.count({ where: { AND: [searched, away] } }),
  ]);
  const statusTotals = { ...statusCounts(groups), TO_DECIDE: decideTotal, AWAY: awayTotal };
  const actor = { userId: session.userId, employeeId: selfEmployee?.id, canManage: access.canAdminister };
  const items = rawItems.map((item) => ({
    ...item,
    canDecide: Boolean(approvalAccess && item.status === "SUBMITTED" && item.approverUserId === session.userId),
    canCancel: leaveCanBeCancelled(item, actor, today),
  }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "leave-requests", page: list.page } });
  return NextResponse.json({ items, pagination: list.pagination(total), statusTotals, canManage: access.canManage, canWrite: Boolean(submitAccess) }, { headers: PRIVATE_HEADERS });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-leave-request-create:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "submit" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = leaveRequestCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "LEAVE_REQUEST_INPUT_INVALID", req);
  // Asking for a colleague is the work of HR. Everyone else asks for themselves.
  if (!access.canWrite) {
    const selfEmployee = await getActiveEnterpriseSelfEmployee(session, organizationId);
    if (!selfEmployee || selfEmployee.id !== parsed.data.employeeId) return enterpriseDomainErrorResponse(new EnterpriseDomainError("EMPLOYEE_LEAVE_NOT_OWNED", 403), "LEAVE_REQUEST_CREATE_FAILED", req);
  }
  try {
    const leaveRequest = await createEnterpriseLeaveRequest(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_LEAVE_REQUEST_SUBMITTED", entity: "EnterpriseLeaveRequest", entityId: leaveRequest.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "leave-requests" } });
    return NextResponse.json({ ok: true, leaveRequest }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "LEAVE_REQUEST_CREATE_FAILED", req);
  }
}
