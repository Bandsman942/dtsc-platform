import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { enterpriseReportVisibilityWhere, getEnterpriseFinanceAccess } from "@/lib/enterprise/finance/access";
import { peopleNames } from "@/lib/enterprise/core-v2/work-record";
import { presentReports, reportLimits, unreadableReportTypes } from "@/lib/enterprise/finance/report-record";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string; id: string }> };

function asObject(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The departments that the figures were counted for: a snapshot keeps their identifiers, a person reads their names. */
function departmentIds(snapshot: unknown) {
  const data = asObject(asObject(snapshot).data);
  const rows = [data.byDepartment, data.lines].flatMap((value) => Array.isArray(value) ? value : []);
  return [...new Set(rows.flatMap((entry) => { const id = stringValue(asObject(entry).departmentId); return id ? [id] : []; }))].slice(0, 200);
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseFinanceAccess({ session, organizationId, moduleCode: "REPORTS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const visibility = enterpriseReportVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll, limits: await reportLimits(organizationId, session.userId, access.canSeeAll) });
  // An archived report leaves the lists; whoever manages the module can still read it.
  const report = await prisma.enterpriseReport.findFirst({ where: { OR: [{ AND: [visibility, { id }] }, ...(access.canManage ? [{ id, organizationId, archivedAt: { not: null } }] : [])] } });
  if (!report) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ((await unreadableReportTypes(organizationId, session.userId)).includes(report.reportType)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (new URL(req.url).searchParams.get("part") === "history") {
    const entries = await prisma.enterpriseOperationalEvent.findMany({ where: { organizationId, entityType: "EnterpriseReport", entityId: id }, orderBy: { createdAt: "desc" }, take: 60 });
    const name = await peopleNames(entries.map((entry) => entry.actorUserId));
    return NextResponse.json({ items: entries.map((entry) => ({ id: entry.id, type: entry.eventType, at: entry.createdAt, actor: name(entry.actorUserId), subject: null, reason: null, comment: null, changes: [] })) });
  }

  const filters = asObject(report.filtersJson);
  const departmentId = stringValue(filters.departmentId);
  const supplierId = stringValue(filters.supplierId);
  const budgetId = stringValue(filters.budgetId);
  const named = departmentIds(report.snapshotJson);
  const [links, events, generator, department, supplier, budget, departments, [row]] = await Promise.all([
    prisma.enterpriseEntityLink.findMany({ where: { organizationId, OR: [{ sourceEntityType: "EnterpriseReport", sourceEntityId: id }, { targetEntityType: "EnterpriseReport", targetEntityId: id }] }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.enterpriseOperationalEvent.findMany({ where: { organizationId, entityType: "EnterpriseReport", entityId: id }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.user.findUnique({ where: { id: report.generatedByUserId }, select: { name: true } }),
    departmentId ? prisma.enterpriseDepartment.findFirst({ where: { id: departmentId, organizationId }, select: { id: true, labelFr: true, labelEn: true } }) : Promise.resolve(null),
    supplierId ? prisma.enterpriseSupplier.findFirst({ where: { id: supplierId, organizationId }, select: { id: true, legalName: true, displayName: true } }) : Promise.resolve(null),
    budgetId ? prisma.enterpriseBudget.findFirst({ where: { id: budgetId, organizationId }, select: { id: true, reference: true, title: true } }) : Promise.resolve(null),
    named.length ? prisma.enterpriseDepartment.findMany({ where: { organizationId, id: { in: named } }, select: { id: true, labelFr: true, labelEn: true } }) : Promise.resolve([]),
    presentReports([report], access),
  ]);

  const { sourcePolicyCode, metricDefinitionCodesJson, generationKey, ...clientReport } = report;
  // These fields are intentionally read-and-dropped so internal reporting metadata never reaches the client payload.
  void sourcePolicyCode;
  void metricDefinitionCodesJson;
  void generationKey;
  const filterReferences = {
    department: department ? { id: department.id, labelFr: department.labelFr, labelEn: department.labelEn } : null,
    supplier: supplier ? { id: supplier.id, label: supplier.displayName || supplier.legalName } : null,
    budget: budget ? { id: budget.id, label: `${budget.reference} · ${budget.title}` } : null,
  };
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "reports", reportId: id } });
  return NextResponse.json({
    report: { ...clientReport, ...row },
    departments,
    generatedByLabel: generator?.name || null,
    filterReferences,
    links,
    events,
    canManage: access.canManage,
  });
}
