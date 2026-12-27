import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getActiveEnterpriseSelfEmployee } from "@/lib/enterprise/hr-payroll/self-service";
import { createEnterpriseAttendance } from "@/lib/enterprise/hr-payroll/time-attendance";
import { attendanceCreateSchema } from "@/lib/enterprise/hr-payroll/time-schemas";
import { enterpriseAttendanceReadScope } from "@/lib/enterprise/hr-payroll/read-scope";
import { hrListRequest, PRIVATE_HEADERS, statusCounts } from "@/lib/enterprise/hr-payroll/route-tools";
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
  const businessDateFilter = businessPeriod.from || businessPeriod.to
    ? { attendanceDate: { gte: businessPeriod.from || undefined, lte: businessPeriod.to || undefined } }
    : {};
  const [manageAccess, selfEmployee] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "manage" }),
    getActiveEnterpriseSelfEmployee(session, organizationId),
  ]);
  const actorScope = enterpriseAttendanceReadScope(Boolean(manageAccess), selfEmployee?.id);
  const searched: Prisma.EnterpriseAttendanceWhereInput = { AND: [
    { organizationId, ...businessDateFilter }, actorScope,
    list.id ? { id: list.id } : {}, list.employeeId ? { employeeId: list.employeeId } : {},
    list.search ? { employee: { displayName: { contains: list.search, mode: "insensitive" } } } : {},
  ] };
  const where: Prisma.EnterpriseAttendanceWhereInput = { AND: [searched, list.status ? { status: list.status } : {}] };
  const [rawItems, total, groups] = await Promise.all([
    prisma.enterpriseAttendance.findMany({ where, orderBy: [{ attendanceDate: "desc" }, { createdAt: "desc" }], ...list.window, include: { employee: { select: { id: true, employeeNumber: true, displayName: true, siteId: true } } } }),
    prisma.enterpriseAttendance.count({ where }),
    prisma.enterpriseAttendance.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
  ]);
  const items = rawItems.map((item) => ({ ...item, canCorrect: Boolean(manageAccess) }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "attendance", page: list.page } });
  return NextResponse.json({ items, statusTotals: statusCounts(groups), pagination: list.pagination(total), canManage: access.canManage, canAdminister: Boolean(manageAccess) }, { headers: PRIVATE_HEADERS });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-attendance-create:${session.userId}`), 200, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = attendanceCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "ATTENDANCE_INPUT_INVALID", req);
  try {
    const attendance = await createEnterpriseAttendance(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_ATTENDANCE_RECORDED", entity: "EnterpriseAttendance", entityId: attendance.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "attendance" } });
    return NextResponse.json({ ok: true, attendance }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "ATTENDANCE_CREATE_FAILED", req);
  }
}
