import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { companyClock, dayRange, pagination } from "@/lib/enterprise/core-v2/work-record";
import { isCivilDate } from "@/lib/enterprise/retail/civil-date";
import { getEnterpriseWorkflowAccess } from "@/lib/enterprise/workflows/access";
import { summarizeWorkflowTiming } from "@/lib/enterprise/workflows/observability";
import { presentRuns, readableRuns, RUN_ROW, stoppedRunIds } from "@/lib/enterprise/workflows/run-record";
import { prisma } from "@/lib/prisma";

type Where = Prisma.EnterpriseWorkflowRunWhereInput;
type Params = { params: Promise<{ organizationId: string }> };
const SAMPLE = 500;
const WINDOW_DAYS = 30;

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseWorkflowAccess(session, organizationId);
  if (!access?.canRead) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const readable = await readableRuns(organizationId, session.userId, access);
  if (!readable) return NextResponse.json({ error: "MEETING_SOURCE_SCOPE_UNAVAILABLE" }, { status: 409 });

  const url = new URL(req.url);
  const page = pagination(url, 20);
  const read = (name: string) => url.searchParams.get(name)?.trim() || "";
  const from = read("dateFrom"), to = read("dateTo");
  if ((from && !isCivilDate(from)) || (to && !isCivilDate(to)) || (from && to && from > to)) return NextResponse.json({ error: "WORKFLOW_DATE_RANGE_INVALID", message: "Vérifiez la date de début et la date de fin." }, { status: 400 });
  const clock = await companyClock(organizationId);
  const started = dayRange(url.searchParams, clock.timezone);
  const waiting = await stoppedRunIds(readable);
  const status = read("blocked") === "true" ? "BLOCKED" : read("failed") === "true" ? "FAILED" : read("status");
  const definitionId = read("workflow"), entityType = read("entityType"), startedBy = read("startedBy"), search = read("search");
  const filters: Where[] = [
    ...(started ? [{ startedAt: started }] : []), ...(definitionId ? [{ workflowDefinitionId: definitionId }] : []), ...(entityType ? [{ sourceEntityType: entityType }] : []), ...(startedBy ? [{ startedByUserId: startedBy }] : []),
    ...(search ? [{ definition: { name: { contains: search, mode: "insensitive" as const } } }] : []),
  ];
  const scope: Where[] = read("scope") === "STOPPED" ? [{ id: { in: waiting } }] : [];
  const where: Where = { AND: [readable, ...scope, ...filters, ...(status ? [{ status }] : [])] };
  const sampledAt = new Date();
  const [rows, total, byStatus, observations] = await Promise.all([
    prisma.enterpriseWorkflowRun.findMany({ where, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], skip: (page.page - 1) * page.pageSize, take: page.pageSize, include: RUN_ROW }),
    prisma.enterpriseWorkflowRun.count({ where }),
    prisma.enterpriseWorkflowRun.groupBy({ by: ["status"], where: { AND: [readable, ...scope, ...filters] }, _count: { _all: true } }),
    prisma.enterpriseWorkflowRun.findMany({ where: { AND: [readable, { startedAt: { gte: new Date(sampledAt.getTime() - WINDOW_DAYS * 86_400_000) } }] }, orderBy: { startedAt: "desc" }, take: SAMPLE, select: { status: true, startedAt: true, completedAt: true, updatedAt: true } }),
  ]);
  const items = await presentRuns(organizationId, rows, session.userId, access);
  const totals = Object.fromEntries(byStatus.map((item) => [item.status, item._count._all]));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "workflow-runs", page: page.page, pageSize: page.pageSize } });
  return NextResponse.json({
    items, stopped: waiting.length, statusTotals: totals, metrics: totals, observability: summarizeWorkflowTiming(observations, sampledAt, SAMPLE, WINDOW_DAYS),
    pagination: { ...page, total, pageCount: Math.max(1, Math.ceil(total / page.pageSize)) }, permissions: access, canManage: access.canRetry, canWrite: access.canStartManual,
  });
}
