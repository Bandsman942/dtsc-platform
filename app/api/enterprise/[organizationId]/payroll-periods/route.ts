import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { activePayrollRun, createEnterprisePayrollPeriod } from "@/lib/enterprise/hr-payroll/payroll";
import { payrollPeriodCreateSchema } from "@/lib/enterprise/hr-payroll/schemas";
import { hrListRequest, statusCounts } from "@/lib/enterprise/hr-payroll/route-tools";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const manageAccess = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "manage" });
  const list = hrListRequest(req);
  if (list.tooLong) return list.tooLong;
  const businessPeriod = financeBusinessDateRange(req);
  if (!businessPeriod.ok) return businessPeriod.response;
  const searched: Prisma.EnterprisePayrollPeriodWhereInput = { AND: [
    { organizationId, ...(businessPeriod.to ? { periodStart: { lte: businessPeriod.to } } : {}), ...(businessPeriod.from ? { periodEnd: { gte: businessPeriod.from } } : {}) },
    list.id ? { id: list.id } : {},
    list.search ? { OR: [{ code: { contains: list.search, mode: "insensitive" } }, { name: { contains: list.search, mode: "insensitive" } }] } : {},
  ] };
  const where: Prisma.EnterprisePayrollPeriodWhereInput = { AND: [searched, list.status ? { status: list.status } : {}] };
  const [items, total, groups] = await Promise.all([
    prisma.enterprisePayrollPeriod.findMany({
      where,
      orderBy: { periodStart: "desc" },
      ...list.window,
      include: { _count: { select: { payrollRuns: { where: activePayrollRun } } } },
    }),
    prisma.enterprisePayrollPeriod.count({ where }),
    prisma.enterprisePayrollPeriod.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
  ]);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "payroll-periods", page: list.page } });
  return NextResponse.json({ items, statusTotals: statusCounts(groups), pagination: list.pagination(total), canManage: access.canManage, canAdminister: Boolean(manageAccess) });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-payroll-period-create:${session.userId}`), 50, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "manage" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = payrollPeriodCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "PAYROLL_INPUT_INVALID", req);
  try {
    const payrollPeriod = await createEnterprisePayrollPeriod(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_PAYROLL_PERIOD_CREATED", entity: "EnterprisePayrollPeriod", entityId: payrollPeriod.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "payroll-periods" } });
    return NextResponse.json({ ok: true, payrollPeriod }, { status: 201 });
  } catch (error) {
    const duplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
    if (duplicate) return enterpriseDomainErrorResponse(new EnterpriseDomainError("PAYROLL_PERIOD_DUPLICATE", 409), "PAYROLL_PERIOD_CREATE_FAILED", req);
    return enterpriseDomainErrorResponse(error, "PAYROLL_PERIOD_CREATE_FAILED", req);
  }
}
