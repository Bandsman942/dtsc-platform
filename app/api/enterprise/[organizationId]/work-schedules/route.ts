import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDomainErrorResponse } from "@/lib/enterprise/common/http";
import { createEnterpriseWorkSchedule } from "@/lib/enterprise/hr-payroll/time-attendance";
import { workScheduleCreateSchema } from "@/lib/enterprise/hr-payroll/time-schemas";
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
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const list = hrListRequest(req);
  if (list.tooLong) return list.tooLong;
  const businessPeriod = financeBusinessDateRange(req);
  if (!businessPeriod.ok) return businessPeriod.response;
  if (list.status && !["ACTIVE", "ENDED"].includes(list.status)) return NextResponse.json({ error: "INVALID_STATUS", message: "Statut d’horaire inconnu." }, { status: 400 });
  const searched: Prisma.EnterpriseWorkScheduleWhereInput = { AND: [
    { organizationId, archivedAt: null },
    // A schedule belongs to a period when it applied during it.
    { ...(businessPeriod.to ? { effectiveFrom: { lte: businessPeriod.to } } : {}), ...(businessPeriod.from ? { OR: [{ effectiveUntil: null }, { effectiveUntil: { gte: businessPeriod.from } }] } : {}) },
    list.id ? { id: list.id } : {}, list.employeeId ? { employeeId: list.employeeId } : {},
    list.search ? { employee: { displayName: { contains: list.search, mode: "insensitive" } } } : {},
  ] };
  const where: Prisma.EnterpriseWorkScheduleWhereInput = { AND: [searched, list.status ? { status: list.status } : {}] };
  const [items, total, groups] = await Promise.all([
    prisma.enterpriseWorkSchedule.findMany({ where, orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }], ...list.window, include: { employee: { select: { id: true, employeeNumber: true, displayName: true } } } }),
    prisma.enterpriseWorkSchedule.count({ where }),
    prisma.enterpriseWorkSchedule.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
  ]);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "work-schedules", page: list.page } });
  return NextResponse.json({ items, statusTotals: statusCounts(groups), pagination: list.pagination(total), canManage: access.canManage });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-work-schedule-create:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = workScheduleCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "WORK_SCHEDULES_INPUT_INVALID", req);
  try {
    const schedule = await createEnterpriseWorkSchedule(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_WORK_SCHEDULE_CREATED", entity: "EnterpriseWorkSchedule", entityId: schedule.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "work-schedules" } });
    return NextResponse.json({ ok: true, schedule }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "WORK_SCHEDULE_CREATE_FAILED", req);
  }
}
