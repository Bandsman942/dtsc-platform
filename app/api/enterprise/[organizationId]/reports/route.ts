import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { companyClock, dayRange, pagination } from "@/lib/enterprise/core-v2/work-record";
import { enterpriseReportVisibilityWhere, getEnterpriseFinanceAccess } from "@/lib/enterprise/finance/access";
import { presentReports, REPORT_ROW, reportsInPreparation, unreadableReportTypes } from "@/lib/enterprise/finance/report-record";
import { isCivilDate } from "@/lib/enterprise/retail/civil-date";
import { prisma } from "@/lib/prisma";

type Where = Prisma.EnterpriseReportWhereInput;
type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseFinanceAccess({ session, organizationId, moduleCode: "REPORTS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(req.url);
  // What is being prepared is asked again every few seconds: it does not read the list with it.
  if (url.searchParams.get("part") === "preparing") return NextResponse.json({ preparing: await reportsInPreparation(organizationId, session.userId) }, { headers: { "Cache-Control": "private, no-store" } });
  const page = pagination(url, 20);
  const read = (name: string) => url.searchParams.get(name)?.trim() || "";
  const reportType = read("type"), status = read("status"), creator = read("creator"), search = read("search"), scope = read("scope");
  const from = read("dateFrom") || read("from"), to = read("dateTo") || read("to");
  if ((from && !isCivilDate(from)) || (to && !isCivilDate(to)) || (from && to && from > to)) {
    return NextResponse.json({ error: "REPORT_DATE_RANGE_INVALID", message: "La plage de dates est invalide." }, { status: 400 });
  }
  if (scope === "ARCHIVED" && !access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const clock = await companyClock(organizationId);
  const prepared = dayRange(new URLSearchParams({ ...(from ? { dateFrom: from } : {}), ...(to ? { dateTo: to } : {}) }), clock.timezone);
  const visible = enterpriseReportVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll });
  const archived: Where = { organizationId, archivedAt: { not: null } };
  const closed = await unreadableReportTypes(organizationId, session.userId);
  const filters: Where[] = [
    ...(closed.length ? [{ reportType: { notIn: closed } }] : []), ...(reportType ? [{ reportType }] : []), ...(creator ? [{ generatedByUserId: creator }] : []), ...(prepared ? [{ generatedAt: prepared }] : []),
    ...(search ? [{ OR: [{ reference: { contains: search, mode: "insensitive" as const } }, { title: { contains: search, mode: "insensitive" as const } }, { description: { contains: search, mode: "insensitive" as const } }] }] : []),
  ];
  const where: Where = { AND: [scope === "ARCHIVED" ? archived : visible, ...filters, ...(status ? [{ status }] : [])] };
  const count = (...parts: Where[]) => prisma.enterpriseReport.count({ where: { AND: parts } });
  const [rows, total, generated, publishedCount, filed, latest, programmed, preparing, all] = await Promise.all([
    prisma.enterpriseReport.findMany({ where, select: REPORT_ROW, orderBy: [{ generatedAt: "desc" }, { id: "asc" }], skip: (page.page - 1) * page.pageSize, take: page.pageSize }),
    prisma.enterpriseReport.count({ where }),
    count(visible, ...filters, { status: "GENERATED" }), count(visible, ...filters, { status: "PUBLISHED" }), access.canManage ? count(archived, ...filters) : undefined,
    prisma.enterpriseReport.findFirst({ where: { AND: [visible, ...(closed.length ? [{ reportType: { notIn: closed } }] : [])] }, orderBy: { generatedAt: "desc" }, select: { generatedAt: true } }),
    access.canManage ? prisma.enterpriseReportSchedule.count({ where: { organizationId, archivedAt: null } }) : undefined,
    reportsInPreparation(organizationId, session.userId),
    count(visible, ...(closed.length ? [{ reportType: { notIn: closed } }] : [])),
  ]);

  const items = (await presentReports(rows, access)).map((item) => ({ ...item, capabilities: { canPublish: item.actions.includes("PUBLISH"), canArchive: item.actions.includes("ARCHIVE") } }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "reports", page: page.page, pageSize: page.pageSize } });
  return NextResponse.json({
    items, preparing, all, today: clock.today, timezone: clock.timezone,
    metrics: { generated: total, published: publishedCount }, latestGeneratedAt: latest?.generatedAt || null,
    statusTotals: { GENERATED: generated, PUBLISHED: publishedCount, ...(filed === undefined ? {} : { ARCHIVED: filed }) },
    ...(programmed === undefined ? {} : { programmed }),
    pagination: { ...page, total, pageCount: Math.max(1, Math.ceil(total / page.pageSize)) },
    canManage: access.canManage, canWrite: access.canCreate, canCreate: access.canCreate,
  });
}
