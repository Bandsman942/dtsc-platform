import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { resolveEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { deliverableRights, readableDocumentTitles } from "@/lib/enterprise/projects-assets/project-record";
import { DELIVERABLE_EDITABLE, DELIVERABLE_SETTLED, PROJECT_OPEN_STATUSES, projectIsOpen } from "@/lib/enterprise/projects-assets/project-rules";
import { deliverableSubmitters } from "@/lib/enterprise/projects-assets/projects";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string }> };

/**
 * What waits for this person, what is late, what they lead. A deliverable names no reviewer: it waits for whoever leads
 * the module and neither made it nor sent it.
 */
async function deliverableViews(organizationId: string, userId: string, canReview: boolean, today: Date): Promise<Record<string, Prisma.EnterpriseProjectDeliverableWhereInput>> {
  const open = { archivedAt: null, status: { in: PROJECT_OPEN_STATUSES } };
  let toReview: Prisma.EnterpriseProjectDeliverableWhereInput = { id: { in: [] } };
  if (canReview) {
    const waiting = await prisma.enterpriseProjectDeliverable.findMany({ where: { organizationId, status: "SUBMITTED", project: open, createdByUserId: { not: userId } }, select: { id: true }, take: 2000 });
    const submitters = await deliverableSubmitters(prisma, organizationId, waiting.map((item) => item.id));
    toReview = { id: { in: waiting.map((item) => item.id).filter((id) => submitters.get(id) !== userId) } };
  }
  return {
    TO_REVIEW: toReview,
    LATE: { project: open, dueDate: { lt: today }, status: { notIn: DELIVERABLE_SETTLED } },
    MINE: { project: open, ownerUserId: userId, status: { notIn: DELIVERABLE_SETTLED } },
  };
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const readAccess = await getEnterpriseCommonDomainAccess({
    session,
    organizationId,
    moduleCode: "TIME_DELIVERABLES",
    action: "read",
  });
  if (!readAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const [writeAccess, manageAccess] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_DELIVERABLES", action: "write" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_DELIVERABLES", action: "manage" }),
  ]);

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get("pageSize") || 25) || 25));
  const search = url.searchParams.get("search")?.trim() || "";
  const status = url.searchParams.get("status")?.trim() || "";
  const scope = (url.searchParams.get("scope") || "").toUpperCase();
  const id = url.searchParams.get("id")?.trim() || "";
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  const projectId = url.searchParams.get("projectId")?.trim() || "";
  const base: Prisma.EnterpriseProjectDeliverableWhereInput = {
    organizationId,
    ...(id ? { id } : {}),
    project: { archivedAt: null },
    ...((dates.from || dates.to) ? { createdAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    ...(projectId ? { projectId } : {}),
    ...(search
      ? {
          OR: [
            { reference: { contains: search, mode: "insensitive" } },
            { name: { contains: search, mode: "insensitive" } },
            { project: { name: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const today = new Date(`${await resolveEnterpriseBusinessDate(prisma, organizationId)}T00:00:00.000Z`);
  const views = await deliverableViews(organizationId, session.userId, Boolean(manageAccess), today);
  // An unknown view lists nothing: it must not pass for the whole list.
  const where: Prisma.EnterpriseProjectDeliverableWhereInput = { AND: [base, ...(status ? [{ status }] : []), ...(scope ? [views[scope] ?? { id: { in: [] } }] : [])] };
  const everywhere = { organizationId, project: { archivedAt: null } };

  const [rawItems, total, submitted, accepted, overdue, byStatus, viewCounts] = await Promise.all([
    prisma.enterpriseProjectDeliverable.findMany({
      where,
      // What is still expected first, the nearest day at the top.
      orderBy: [{ acceptedAt: { sort: "asc", nulls: "first" } }, { dueDate: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        project: { select: { id: true, reference: true, name: true, status: true } },
        milestone: { select: { id: true, reference: true, name: true, status: true, dueDate: true } },
      },
    }),
    prisma.enterpriseProjectDeliverable.count({ where }),
    prisma.enterpriseProjectDeliverable.count({ where: { ...everywhere, status: "SUBMITTED" } }),
    prisma.enterpriseProjectDeliverable.count({ where: { ...everywhere, status: "ACCEPTED" } }),
    prisma.enterpriseProjectDeliverable.count({ where: { AND: [everywhere, views.LATE] } }),
    prisma.enterpriseProjectDeliverable.groupBy({ by: ["status"], where: base, _count: { _all: true }, orderBy: { status: "asc" } }),
    Promise.all(Object.values(views).map((view) => prisma.enterpriseProjectDeliverable.count({ where: { AND: [base, view] } }))),
  ]);
  // Each filter says how many deliverables it opens, under the same search and period.
  const statusTotals: Record<string, number> = { ...Object.fromEntries(byStatus.map((group) => [group.status, group._count._all])), ...Object.fromEntries(Object.keys(views).map((view, index) => [view, viewCounts[index]])) };

  const deliverableIds = rawItems.map((item) => item.id);
  const approvedEntries = deliverableIds.length
    ? await prisma.enterpriseTimesheetEntry.findMany({
        where: {
          organizationId,
          deliverableId: { in: deliverableIds },
          timesheet: { status: "APPROVED", archivedAt: null },
        },
        select: { deliverableId: true, approvedMinutes: true, billable: true },
      })
    : [];
  const timeByDeliverable = new Map<string, { approvedMinutes: number; billableMinutes: number }>();
  for (const entry of approvedEntries) {
    if (!entry.deliverableId) continue;
    const current = timeByDeliverable.get(entry.deliverableId) || { approvedMinutes: 0, billableMinutes: 0 };
    const minutes = entry.approvedMinutes || 0;
    current.approvedMinutes += minutes;
    if (entry.billable) current.billableMinutes += minutes;
    timeByDeliverable.set(entry.deliverableId, current);
  }

  const ownerIds = [...new Set(rawItems.flatMap((item) => item.ownerUserId ? [item.ownerUserId] : []))];
  const [owners, submitters, titles] = await Promise.all([
    ownerIds.length ? prisma.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true, email: true } }) : [],
    deliverableSubmitters(prisma, organizationId, deliverableIds),
    readableDocumentTitles(session, organizationId, rawItems),
  ]);
  const names = new Map(owners.map((user) => [user.id, user.name || user.email]));

  const items = rawItems.map((item) => {
    const time = timeByDeliverable.get(item.id) || { approvedMinutes: 0, billableMinutes: 0 };
    return {
      ...item,
      approvedMinutes: time.approvedMinutes,
      billableMinutes: time.billableMinutes,
      ownerName: (item.ownerUserId && names.get(item.ownerUserId)) || null,
      documentTitle: (item.documentId && titles.get(item.documentId)) || null, documentHidden: Boolean(item.documentId && !titles.has(item.documentId)),
      canEdit: Boolean(writeAccess && projectIsOpen(item.project.status) && DELIVERABLE_EDITABLE.includes(item.status)),
      late: Boolean(item.dueDate && item.dueDate < today && projectIsOpen(item.project.status) && !DELIVERABLE_SETTLED.includes(item.status)),
      ...deliverableRights(item, item.project.status, submitters.get(item.id), session.userId, { write: Boolean(writeAccess), manage: Boolean(manageAccess) }),
    };
  });

  await writeApiLog({
    request: req,
    statusCode: 200,
    userId: session.userId,
    startedAt,
    metadata: { organizationId, domain: "deliverables", page },
  });
  return NextResponse.json({
    items,
    pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    statusTotals,
    metrics: { submitted, accepted, overdue },
    canWrite: Boolean(writeAccess),
    canManage: Boolean(manageAccess),
  }, { headers: { "Cache-Control": "private, no-store" } });
}