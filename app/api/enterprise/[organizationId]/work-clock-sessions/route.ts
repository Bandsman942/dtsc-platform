import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { hrListRequest, PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { CLOCK_FORGOTTEN_MS } from "@/lib/enterprise/hr-payroll/work-clock";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string }> };

/** The clocks of the company, for HR. Everyone else reads their own in "My HR space". */
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "manage" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const list = hrListRequest(req);
  if (list.tooLong) return list.tooLong;
  const period = financeBusinessDateRange(req);
  if (!period.ok) return period.response;
  const base: Prisma.EnterpriseWorkClockSessionWhereInput = {
    organizationId,
    ...(period.from || period.to ? { startedAt: { gte: period.from || undefined, lte: period.to || undefined } } : {}),
    ...(list.id ? { id: list.id } : {}), ...(list.employeeId ? { employeeId: list.employeeId } : {}),
    ...(list.search ? { employee: { displayName: { contains: list.search, mode: "insensitive" } } } : {}),
  };
  const running: Prisma.EnterpriseWorkClockSessionWhereInput = { AND: [base, { stoppedAt: null }] };
  const forgotten: Prisma.EnterpriseWorkClockSessionWhereInput = { AND: [base, { stoppedAt: null, startedAt: { lt: new Date(startedAt - CLOCK_FORGOTTEN_MS) } }] };
  const where = list.status === "FORGOTTEN" ? forgotten : list.status === "RUNNING" ? running : base;
  const [items, total, runningTotal, forgottenTotal] = await Promise.all([
    prisma.enterpriseWorkClockSession.findMany({
      where, orderBy: [{ startedAt: "desc" }, { id: "desc" }], ...list.window,
      select: { id: true, startedAt: true, stoppedAt: true, startedByUserId: true, stoppedByUserId: true, workSummary: true, revision: true, employee: { select: { id: true, employeeNumber: true, displayName: true, siteId: true } } },
    }),
    prisma.enterpriseWorkClockSession.count({ where }),
    prisma.enterpriseWorkClockSession.count({ where: running }),
    prisma.enterpriseWorkClockSession.count({ where: forgotten }),
  ]);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "work-clock-sessions", page: list.page } });
  return NextResponse.json({
    items: items.map(({ startedByUserId, stoppedByUserId, ...item }) => ({ ...item, corrected: Boolean(stoppedByUserId && stoppedByUserId !== startedByUserId) })),
    pagination: list.pagination(total), statusTotals: { RUNNING: runningTotal, FORGOTTEN: forgottenTotal }, canManage: true,
  }, { headers: PRIVATE_HEADERS });
}
