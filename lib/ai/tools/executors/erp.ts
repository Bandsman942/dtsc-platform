import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";
import { readMeetingContext } from "@/lib/enterprise/core-v2/meeting-ai-context";
import { loadVisibleMeetingFollowUps,loadVisibleMeetingRequestFollowUps } from "@/lib/enterprise/core-v2/meeting-follow-ups";
import { Prisma } from "@prisma/client";
import type { AiToolExecutor, AiToolRuntimeContext } from "@/lib/ai/tools/types";
import {
  ERP_AI_READ_SPECS,
  ERP_AI_TOOL_INPUT_SCHEMAS,
  type ErpAiReadToolCode,
  type RetailAiTraceMetric,
} from "@/lib/ai/tools/erp-contract";
import { serializeFinanceValue } from "@/lib/enterprise/accounting/helpers";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseTaskVisibilityWhere, enterpriseRequestVisibilityWhere, enterpriseApprovalVisibilityWhere, enterpriseMeetingVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { commercialAmountTotals, commercialStatusCount } from "@/lib/enterprise/common/analytics";
import {
  enterpriseDocumentVisibilityWhere,
  enterprisePurchaseVisibilityWhere,
  getEnterpriseProcurementAccess,
} from "@/lib/enterprise/procurement/access";
import {
  enterpriseReportVisibilityWhere,
  getEnterpriseFinanceAccess,
} from "@/lib/enterprise/finance/access";
import { reportLimits } from "@/lib/enterprise/finance/report-record";
import { enterpriseAttendanceReadScope, enterpriseEmployeeApprovalReadScope, enterprisePayrollRunReadScope } from "@/lib/enterprise/hr-payroll/read-scope";
import { getActiveEnterpriseSelfEmployee } from "@/lib/enterprise/hr-payroll/self-service";
import { readHrAggregate } from "@/lib/ai/tools/executors/hr-aggregates";
import { prisma } from "@/lib/prisma";
import { retailSitesForCapability, retailFinanceReadSiteScope, retailInventoryVisibleSites } from "@/lib/enterprise/retail/site-access";
import { mobileMoneyOperationReadScope } from "@/lib/enterprise/retail/mobile-money-dashboard-read";
import { civilMidnightUtc, followingCivilDate } from "@/lib/enterprise/retail/civil-date";

import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { readRetailFinancialTrace } from "@/lib/enterprise/retail/financial-drilldown";

type ErpReadArgs = { periodDays?: number; limit?: number; siteId?: string; currencyCode?: string; from?: string; to?: string; metric?: RetailAiTraceMetric; search?: string; meetingLink?: string; includeWrittenExchanges?: boolean; includeLinkedDocuments?: boolean };
type ErpReadResult = {
  toolName: ErpAiReadToolCode;
  label: string;
  status: "AVAILABLE" | "EMPTY";
  summary: string;
  asOf: string;
  data: Record<string, unknown>;
};

const MAX_QUERY_ROWS = 25;
const LABELS = Object.fromEntries(ERP_AI_READ_SPECS.map((spec) => [spec.code, spec.label])) as Record<ErpAiReadToolCode, string>;

function requireOrganization(context: AiToolRuntimeContext) {
  const organizationId = context.organizationId || context.session.activeOrganizationId || null;
  if (!organizationId || context.session.activeContext !== "ORGANIZATION" || context.session.activeOrganizationId !== organizationId || context.session.userId !== context.userId) {
    throw new Error("ORGANIZATION_CONTEXT_REQUIRED");
  }
  return organizationId;
}

function windowFor(args: ErpReadArgs) {
  const periodDays = Math.min(366, Math.max(1, args.periodDays || 30));
  const limit = Math.min(MAX_QUERY_ROWS, Math.max(1, args.limit || 12));
  const end = new Date();
  return { periodDays, limit, end, start: new Date(end.getTime() - periodDays * 86_400_000) };
}

async function commercialReadWindow(tx: Prisma.TransactionClient, organizationId: string, args: ErpReadArgs, rolling: ReturnType<typeof windowFor>) {
  if (!args.from || !args.to) return { start: rolling.start, end: rolling.end, timezone: null };
  const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
  if (!organization) throw new Error("ORGANIZATION_CONTEXT_REQUIRED");
  return {
    start: civilMidnightUtc(args.from, organization.timezone),
    end: new Date(civilMidnightUtc(followingCivilDate(args.to), organization.timezone).getTime() - 1),
    timezone: organization.timezone,
  };
}

function dataRecord(value: unknown): Record<string, unknown> {
  const serialized = serializeFinanceValue(value);
  return serialized && typeof serialized === "object" && !Array.isArray(serialized)
    ? serialized as Record<string, unknown>
    : { value: serialized };
}

function output(toolName: ErpAiReadToolCode, count: number, summary: string, data: unknown): ErpReadResult {
  return {
    toolName,
    label: LABELS[toolName],
    status: count > 0 ? "AVAILABLE" : "EMPTY",
    summary,
    asOf: new Date().toISOString(),
    data: dataRecord(data),
  };
}

async function commonAccess(context: AiToolRuntimeContext, organizationId: string, moduleCode: string) {
  const access = await getEnterpriseCommonDomainAccess({ session: context.session, organizationId, moduleCode, action: "read" });
  if (!access) throw new Error(`${moduleCode}_ACCESS_DENIED`);
  return access;
}

async function tasks(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  const access = await getEnterpriseCoreV2Access({ session: context.session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "read" });
  if (!access) throw new Error("TASKS_OPERATIONS_ACCESS_DENIED");
  const visibility = enterpriseTaskVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: access.canSeeAll });
  const { limit, start } = windowFor(args);
  const items = await prisma.enterpriseTask.findMany({
    where: { ...visibility, createdAt: { gte: start } },
    orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
    take: limit,
    select: { taskType: true, title: true, description: true, status: true, priority: true, startAt: true, dueAt: true, completedAt: true, sourceModule: true, createdAt: true },
  });
  const open = await prisma.enterpriseTask.count({ where: { ...visibility, status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] } } });
  return output(toolName, items.length, `${items.length} tâche(s) récente(s) lue(s); ${open} tâche(s) restent ouvertes.`, { open, items });
}

async function requests(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  const access = await getEnterpriseCoreV2Access({ session: context.session, organizationId, moduleCode: "INTERNAL_REQUESTS", action: "read" });
  if (!access) throw new Error("INTERNAL_REQUESTS_ACCESS_DENIED");
  const visibility = enterpriseRequestVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: access.canSeeAll });
  const { limit, start } = windowFor(args);
  const items = await prisma.enterpriseRequest.findMany({
    where: { ...visibility, createdAt: { gte: start } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { requestType: true, title: true, description: true, priority: true, status: true, dueAt: true, sourceModule: true, createdAt: true, closedAt: true },
  });
  const open = await prisma.enterpriseRequest.count({ where: { ...visibility, status: { in: ["SUBMITTED", "IN_REVIEW", "IN_PROGRESS", "PENDING", "BLOCKED"] } } });
  return output(toolName, items.length, `${items.length} demande(s) récente(s) lue(s); ${open} restent ouvertes.`, { open, items });
}

async function approvals(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  const access = await getEnterpriseCoreV2Access({ session: context.session, organizationId, moduleCode: "VALIDATIONS", action: "read" });
  if (!access) throw new Error("VALIDATIONS_ACCESS_DENIED");
  const { limit, start } = windowFor(args);
  const where = { ...enterpriseApprovalVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: access.canSeeAll }), requestedAt: { gte: start } };
  const items = await prisma.enterpriseApproval.findMany({
    where,
    orderBy: { requestedAt: "desc" },
    take: limit,
    select: { targetEntityType: true, status: true, requestedAt: true, decidedAt: true, decisionComment: true, createdAt: true },
  });
  const pending = await prisma.enterpriseApproval.count({ where: { ...where, status: "PENDING" } });
  return output(toolName, items.length, `${items.length} validation(s) récente(s) lue(s); ${pending} restent en attente dans le périmètre autorisé.`, { pending, items });
}

async function meetings(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  const access = await getEnterpriseCoreV2Access({ session: context.session, organizationId, moduleCode: "MEETINGS", action: "read" });
  if (!access) throw new Error("MEETINGS_ACCESS_DENIED");
  const visibility = enterpriseMeetingVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: access.canSeeAll });
  const { limit, start, end } = windowFor(args);
  const taskAccess = await getEnterpriseCoreV2Access({ session: context.session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "read" });
  if (args.search || args.meetingLink) {
    const [requestAccess,approvalAccess,documentAccess]=await Promise.all([getEnterpriseCoreV2Access({session:context.session,organizationId,moduleCode:"INTERNAL_REQUESTS",action:"read"}),getEnterpriseCoreV2Access({session:context.session,organizationId,moduleCode:"VALIDATIONS",action:"read"}),args.includeLinkedDocuments ? getEnterpriseProcurementAccess({session:context.session,organizationId,moduleCode:"DOCUMENTS",action:"read"}) : Promise.resolve(null)]);
    const result = await prisma.$transaction(async tx => {
      const { meetingIds, ...projection } = await readMeetingContext(tx, { organizationId, userId: context.userId, canSeeAll: access.canSeeAll, search: args.search, meetingLink: args.meetingLink, includeWrittenExchanges: args.includeWrittenExchanges === true, includeLinkedDocuments: args.includeLinkedDocuments === true, documentAccess: { canRead: Boolean(documentAccess), canManage: documentAccess?.canManage === true }, limit });
      const followUps = projection.detail ? await loadVisibleMeetingFollowUps(tx, { organizationId, userId: context.userId, meetingIds, access: { canRead: Boolean(taskAccess), canSeeAll: taskAccess?.canSeeAll === true } }) : null;
      const requests=projection.detail&&meetingIds.length===1?await loadVisibleMeetingRequestFollowUps(tx,{organizationId,meetingId:meetingIds[0],userId:context.userId,requestAccess:{canRead:Boolean(requestAccess),canSeeAll:requestAccess?.canSeeAll===true},approvalAccess:{canRead:Boolean(approvalAccess),canSeeAll:approvalAccess?.canSeeAll===true}}):null;
      return { ...projection, followUpTasks: taskAccess && followUps ? followUps.actions.slice(0, 8).map(action => action.task) : null, followUpTasksTruncated: Boolean(followUps && (followUps.truncated || followUps.actions.length > 8)),followUpRequests:requests?requests.rows.slice(0,8).map(({id:requestId,approvals,...request})=>({...request,sourceLink:workCoordinationDeepLink("REQUEST",requestId),approvals:approvals?.slice(0,5).map(({id:approvalId,...approval})=>({...approval,sourceLink:workCoordinationDeepLink("APPROVAL",approvalId)}))??null,approvalsTruncated:Boolean(approvals&&approvals.length>5)||requests.approvalsTruncated})):null,followUpRequestsTruncated:Boolean(requests&&(requests.truncated||requests.rows.length>8)) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return output(toolName, result.matches.length, result.ambiguous ? "Plusieurs réunions autorisées correspondent au titre ; choisissez le lien exact avant de synthétiser les échanges." : result.detail ? "Contexte autorisé de la réunion ; les suggestions restent à valider par un humain." : "Aucune réunion autorisée ne correspond au titre.", result);
  }
  const { items, upcoming, upcomingItems, followUpsTruncated } = await prisma.$transaction(async (tx) => {
    const meetings = await tx.enterpriseMeeting.findMany({
      where: { ...visibility, startAt: { gte: start, lte: end } },
      orderBy: [{ startAt: "desc" }, { id: "desc" }],
      take: limit,
      select: {
        id: true,
        title: true,
        agenda: true,
        startAt: true,
        endAt: true,
        status: true,
        locationMode: true,
        physicalLocation: true,
        decisions: { where: { organizationId }, orderBy: { decidedAt: "desc" }, take: 8, select: { title: true, description: true, decidedAt: true } },
      },
    });
    // Upcoming preparation must contain actual authorized meetings, not just
    // a count. Keep historical results and future results separately bounded.
    const future = await tx.enterpriseMeeting.findMany({
      where: { ...visibility, status: "SCHEDULED", startAt: { gte: end } },
      orderBy: [{ startAt: "asc" }, { id: "asc" }],
      take: Math.min(limit, 10),
      select: { id: true, title: true, agenda: true, startAt: true, endAt: true, status: true, locationMode: true, physicalLocation: true, participants: { where: { organizationId }, select: { responseStatus: true } } },
    });
    const futureAgenda = await Promise.all(future.map(meeting => tx.enterpriseMeetingAgendaItem.findMany({
      where: { organizationId, meetingId: meeting.id }, orderBy: [{ position: "asc" }, { id: "asc" }], take: 12,
      select: { title: true, description: true, status: true, durationMinutes: true },
    })));
    const followUps = await loadVisibleMeetingFollowUps(tx, { organizationId, userId: context.userId, meetingIds: [...meetings.map(meeting => meeting.id), ...future.map(meeting => meeting.id)], access: { canRead: Boolean(taskAccess), canSeeAll: taskAccess?.canSeeAll === true } });
    const followUpProjection = (meetingId: string) => {
      const visible = followUps.actions.filter(action => action.meetingId === meetingId);
      return { followUpTasks: taskAccess ? visible.slice(0, 8).map(action => action.task) : null, followUpTasksTruncated: Boolean(taskAccess && (followUps.truncated || visible.length > 8)) };
    };
    const upcomingItems = future.map((meeting, index) => ({
      ...followUpProjection(meeting.id),
      title: meeting.title, agenda: meeting.agenda, startAt: meeting.startAt, endAt: meeting.endAt,
      status: meeting.status, locationMode: meeting.locationMode, physicalLocation: meeting.physicalLocation,
      structuredAgenda: futureAgenda[index], agendaLimit: 12,
      responses: Object.fromEntries(["INVITED", "ACCEPTED", "DECLINED", "TENTATIVE"].map(status => [status, meeting.participants.filter(participant => participant.responseStatus === status).length])),
    }));
    // The compatibility field on EnterpriseMeeting can contain an unpublished draft.
    // Resolve the latest published version only, within the visible meeting IDs.
    const latest = meetings.length ? await tx.enterpriseMeetingMinutesVersion.groupBy({
      by: ["meetingId"],
      where: { organizationId, meetingId: { in: meetings.map((meeting) => meeting.id) }, status: "PUBLISHED", publishedAt: { not: null } },
      _max: { versionNumber: true },
    }) : [];
    const keys = latest.flatMap((item) => item._max.versionNumber === null
      ? []
      : [{ meetingId: item.meetingId, versionNumber: item._max.versionNumber }]);
    const published = keys.length ? await tx.enterpriseMeetingMinutesVersion.findMany({
      where: { organizationId, status: "PUBLISHED", publishedAt: { not: null }, OR: keys },
      select: { meetingId: true, content: true },
      take: keys.length,
    }) : [];
    const minutesByMeeting = new Map(published.map((version) => [version.meetingId, version.content]));
    const items = meetings.map(({ id, ...meeting }) => ({ ...meeting, minutes: minutesByMeeting.get(id) ?? null, ...followUpProjection(id) }));
    const upcoming = await tx.enterpriseMeeting.count({ where: { ...visibility, status: "SCHEDULED", startAt: { gte: end } } });
    return { items, upcoming, upcomingItems, followUpsTruncated: followUps.truncated };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  return output(toolName, items.length + upcomingItems.length, `${items.length} réunion(s) dans la période; ${upcoming} réunion(s) sont planifiées à venir.`, { upcoming, items, upcomingItems, upcomingItemsLimit: Math.min(limit, 10), upcomingItemsTruncated: upcoming > upcomingItems.length, followUpTasksAccess: Boolean(taskAccess), followUpsTruncated });
}

async function workflows(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "WORKFLOWS");
  const { limit, start } = windowFor(args);
  const [definitions, runs] = await Promise.all([
    prisma.enterpriseWorkflowDefinition.findMany({
      where: { organizationId, archivedAt: null },
      orderBy: { updatedAt: "desc" },
      take: limit,
      select: { code: true, name: true, description: true, status: true, triggerType: true, triggerEntityType: true, triggerEventType: true, allowManualStart: true, updatedAt: true },
    }),
    prisma.enterpriseWorkflowRun.findMany({
      where: { organizationId, startedAt: { gte: start } },
      orderBy: { startedAt: "desc" },
      take: limit,
      select: { status: true, triggerType: true, sourceEntityType: true, startedAt: true, completedAt: true, failedAt: true, failureCategory: true, failureCode: true },
    }),
  ]);
  const activeRuns = await prisma.enterpriseWorkflowRun.count({ where: { organizationId, status: { in: ["QUEUED", "RUNNING", "WAITING", "PAUSED"] } } });
  return output(toolName, definitions.length + runs.length, `${definitions.length} définition(s) et ${runs.length} exécution(s) récente(s) lues; ${activeRuns} exécution(s) sont actives.`, { activeRuns, definitions, runs });
}

async function procurement(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  const access = await getEnterpriseProcurementAccess({ session: context.session, organizationId, moduleCode: "SUPPLIERS_PURCHASES", action: "read" });
  if (!access) throw new Error("SUPPLIERS_PURCHASES_ACCESS_DENIED");
  const { limit, start } = windowFor(args);
  const purchaseVisibility = enterprisePurchaseVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: access.canSeeAll });
  const [purchases, suppliers, activeSuppliers] = await Promise.all([
    prisma.enterprisePurchase.findMany({
      where: { AND: [purchaseVisibility, { createdAt: { gte: start } }] },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        reference: true, title: true, status: true, priority: true, currency: true,
        subtotalAmount: true, taxAmount: true, totalAmount: true, expectedAt: true,
        orderedAt: true, receivedAt: true, closedAt: true, createdAt: true,
        supplier: { select: { legalName: true, displayName: true, status: true } },
        items: { orderBy: { sortOrder: "asc" }, take: 12, select: { description: true, quantity: true, unit: true, unitPrice: true, taxRate: true, lineSubtotal: true, taxAmount: true, lineTotal: true } },
      },
    }),
    prisma.enterpriseSupplier.findMany({
      where: { organizationId, archivedAt: null, status: { in: ["ACTIVE", "PROSPECT", "SUSPENDED"] } },
      orderBy: { updatedAt: "desc" },
      take: Math.min(limit, 12),
      select: { legalName: true, displayName: true, supplierType: true, category: true, status: true, city: true, country: true, updatedAt: true },
    }),
    prisma.enterpriseSupplier.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } }),
  ]);
  return output(toolName, purchases.length + suppliers.length, `${purchases.length} achat(s) récent(s) et ${suppliers.length} fournisseur(s) lus; ${activeSuppliers} fournisseur(s) sont actifs.`, { activeSuppliers, purchases, suppliers });
}

async function documents(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  const access = await getEnterpriseProcurementAccess({ session: context.session, organizationId, moduleCode: "DOCUMENTS", action: "read" });
  if (!access) throw new Error("DOCUMENTS_ACCESS_DENIED");
  const { limit, start } = windowFor(args);
  const visibility = await enterpriseDocumentVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: access.canSeeAll });
  const items = await prisma.enterpriseDocument.findMany({
    where: { AND: [visibility, { updatedAt: { gte: start } }] },
    orderBy: { updatedAt: "desc" },
    take: limit,
    select: { title: true, description: true, documentType: true, category: true, status: true, visibility: true, currentVersion: true, expiresAt: true, createdAt: true, updatedAt: true },
  });
  const expiring = await prisma.enterpriseDocument.count({ where: { AND: [visibility, { expiresAt: { gte: new Date(), lte: new Date(Date.now() + 30 * 86_400_000) } }] } });
  return output(toolName, items.length, `${items.length} document(s) récent(s) lu(s); ${expiring} expirent dans les 30 prochains jours.`, { expiring, items });
}

async function reports(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  const access = await getEnterpriseFinanceAccess({ session: context.session, organizationId, moduleCode: "REPORTS", action: "read" });
  if (!access) throw new Error("REPORTS_ACCESS_DENIED");
  const { limit, start } = windowFor(args);
  const visibility = enterpriseReportVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: access.canSeeAll, limits: await reportLimits(organizationId, context.userId, access.canSeeAll) });
  const items = await prisma.enterpriseReport.findMany({
    where: { AND: [visibility, { generatedAt: { gte: start } }] },
    orderBy: { generatedAt: "desc" },
    take: limit,
    select: { reference: true, title: true, description: true, reportType: true, status: true, periodStart: true, periodEnd: true, currency: true, unitCode: true, sourcePolicyCode: true, freshnessAt: true, generatedAt: true },
  });
  const published = await prisma.enterpriseReport.count({ where: { AND: [visibility, { status: "PUBLISHED" }] } });
  return output(toolName, items.length, `${items.length} rapport(s) récent(s) lu(s); ${published} rapport(s) autorisé(s) sont publiés.`, { published, items });
}

async function customers(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "CRM_CUSTOMERS");
  const { limit } = windowFor(args);
  const items = await prisma.enterpriseBusinessParty.findMany({
    where: { organizationId, archivedAt: null },
    orderBy: { updatedAt: "desc" },
    take: limit,
    select: {
      code: true, partyType: true, legalName: true, displayName: true, status: true, createdAt: true, updatedAt: true,
      roles: { where: { archivedAt: null, status: "ACTIVE" }, select: { roleCode: true, status: true, validFrom: true, validUntil: true } },
    },
  });
  const [customersCount, prospectsCount, suppliersCount] = await Promise.all([
    prisma.enterpriseBusinessPartyRole.count({ where: { organizationId, archivedAt: null, status: "ACTIVE", roleCode: "CUSTOMER" } }),
    prisma.enterpriseBusinessPartyRole.count({ where: { organizationId, archivedAt: null, status: "ACTIVE", roleCode: "PROSPECT" } }),
    prisma.enterpriseBusinessPartyRole.count({ where: { organizationId, archivedAt: null, status: "ACTIVE", roleCode: "SUPPLIER" } }),
  ]);
  return output(toolName, items.length, `${items.length} tiers récent(s) lu(s).`, { metrics: { customers: customersCount, prospects: prospectsCount, suppliers: suppliersCount }, items });
}

async function catalog(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "CATALOG");
  const { limit } = windowFor(args);
  const items = await prisma.enterpriseCatalogItem.findMany({
    where: { organizationId, archivedAt: null },
    orderBy: { updatedAt: "desc" },
    take: limit,
    select: {
      code: true, sku: true, name: true, description: true, itemType: true, indicativeSalePrice: true, indicativeCost: true,
      currency: true, status: true, taxable: true, taxCode: true, trackInventory: true, updatedAt: true,
      category: { select: { code: true, name: true } },
      unitOfMeasure: { select: { code: true, name: true, symbol: true } },
      prices: { where: { archivedAt: null, status: "ACTIVE" }, orderBy: { effectiveFrom: "desc" }, take: 4, select: { priceType: true, amount: true, currency: true, taxRate: true, taxIncluded: true, effectiveFrom: true, effectiveUntil: true } },
    },
  });
  const [products, services, tracked] = await Promise.all([
    prisma.enterpriseCatalogItem.count({ where: { organizationId, archivedAt: null, itemType: "PRODUCT", status: "ACTIVE" } }),
    prisma.enterpriseCatalogItem.count({ where: { organizationId, archivedAt: null, itemType: "SERVICE", status: "ACTIVE" } }),
    prisma.enterpriseCatalogItem.count({ where: { organizationId, archivedAt: null, trackInventory: true, status: "ACTIVE" } }),
  ]);
  return output(toolName, items.length, `${items.length} article(s) de catalogue lu(s).`, { metrics: { products, services, tracked }, items });
}

async function sites(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "SITES_WAREHOUSES");
  const { limit } = windowFor(args);
  const scope = await retailInventoryVisibleSites(organizationId, context.userId);
  const items = await prisma.enterpriseSite.findMany({
    where: { organizationId, archivedAt: null, ...(scope.isolationEnabled ? { id: { in: scope.siteIds } } : {}) },
    orderBy: { name: "asc" },
    take: limit,
    select: {
      code: true, name: true, siteType: true, city: true, stateProvince: true, countryCode: true, timezone: true, status: true,
      warehouses: { where: { archivedAt: null }, orderBy: { name: "asc" }, take: 10, select: { code: true, name: true, warehouseType: true, status: true } },
    },
  });
  const warehouses = await prisma.enterpriseWarehouse.count({ where: { organizationId, archivedAt: null, status: "ACTIVE", ...(scope.isolationEnabled ? { siteId: { in: scope.siteIds } } : {}) } });
  return output(toolName, items.length, `${items.length} site(s) lu(s); ${warehouses} entrepôt(s) sont actifs.`, { warehouses, items });
}

async function crmPipeline(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "CRM_PIPELINE");
  const rolling = windowFor(args);
  const { limit } = rolling;
  const base: Prisma.EnterpriseOpportunityWhereInput = { organizationId, archivedAt: null };
  const openStatuses = ["OPEN", "QUALIFIED", "PROPOSAL", "NEGOTIATION"];
  const result = await prisma.$transaction(async tx => {
    const { start, end, timezone } = await commercialReadWindow(tx, organizationId, args, rolling);
    const where: Prisma.EnterpriseOpportunityWhereInput = { ...base, updatedAt: { gte: start, lte: end }, ...(args.currencyCode ? { currency: args.currencyCode } : {}) };
    const [items, groups, open, won, lost] = await Promise.all([
    tx.enterpriseOpportunity.findMany({
    where,
    orderBy: [{ expectedCloseDate: "asc" }, { updatedAt: "desc" }, { id: "asc" }],
    take: limit,
    select: { reference: true, name: true, description: true, status: true, estimatedValue: true, currency: true, probabilityPercent: true, expectedCloseDate: true, source: true, nextAction: true, nextActionAt: true, wonAt: true, lostAt: true, lostReason: true, updatedAt: true },
    }),
    tx.enterpriseOpportunity.groupBy({ where, by: ["currency", "status"], _sum: { estimatedValue: true }, _count: { _all: true, estimatedValue: true } }),
    tx.enterpriseOpportunity.count({ where: { ...base, status: { in: openStatuses } } }),
    tx.enterpriseOpportunity.count({ where: { ...base, status: "WON" } }),
    tx.enterpriseOpportunity.count({ where: { ...base, status: "LOST" } }),
    ]);
    return { items, groups, open, won, lost, start, end, timezone };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const filteredCount = (statuses?: readonly string[]) => result.groups.reduce((sum, group) =>
    sum + (!statuses || statuses.includes(group.status) ? group._count._all : 0), 0);
  return output(toolName, result.items.length, `${result.items.length} opportunité(s) affichée(s) sur ${filteredCount()} mises à jour dans la période. ${result.open} ouvertes dans l’ensemble de l’entreprise.`, {
    metrics: { open: result.open, won: result.won, lost: result.lost },
    metricsScope: "ORGANIZATION_ALL_DATES",
    filteredMetrics: { total: filteredCount(), open: filteredCount(openStatuses), won: filteredCount(["WON"]), lost: filteredCount(["LOST"]) },
    filteredEstimatedValues: result.groups.map(group => ({
      currencyCode: group.currency,
      status: group.status,
      opportunityCount: group._count._all,
      valuedOpportunityCount: group._count.estimatedValue,
      estimatedValue: group.currency ? group._sum.estimatedValue?.toFixed() ?? null : null,
    })),
    items: result.items,
    provenance: { source: "EnterpriseOpportunity", dateField: "updatedAt", periodStart: result.start, periodEnd: result.end, timezone: result.timezone, currencyCode: args.currencyCode ?? null, aggregateScope: "ALL_FILTERED_ROWS", monetaryMeaning: "ESTIMATED_PIPELINE_NOT_REVENUE" },
  });
}

async function sales(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "SALES_QUOTES_ORDERS");
  const rolling = windowFor(args);
  const perType = Math.max(1, Math.ceil(rolling.limit / 2));
  const base = { organizationId, archivedAt: null };
  const pendingStatuses = ["DRAFT", "PENDING_APPROVAL", "CONFIRMED", "IN_FULFILLMENT", "PARTIALLY_FULFILLED"];
  const result = await prisma.$transaction(async tx => {
    const { start, end, timezone } = await commercialReadWindow(tx, organizationId, args, rolling);
    const filter = { ...base, createdAt: { gte: start, lte: end }, ...(args.currencyCode ? { currency: args.currencyCode } : {}) };
    const quoteWhere: Prisma.EnterpriseQuoteWhereInput = filter;
    const orderWhere: Prisma.EnterpriseSalesOrderWhereInput = filter;
    const [quotes, orders, quoteGroups, orderGroups, pending] = await Promise.all([
    tx.enterpriseQuote.findMany({
      where: quoteWhere, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: perType,
      select: { reference: true, title: true, status: true, currency: true, subtotalAmount: true, discountAmount: true, taxAmount: true, totalAmount: true, validUntil: true, sentAt: true, acceptedAt: true, rejectedAt: true, convertedAt: true, createdAt: true, items: { orderBy: { sortOrder: "asc" }, take: 10, select: { description: true, quantity: true, unitPrice: true, discountAmount: true, taxAmount: true, lineTotal: true } } },
    }),
    tx.enterpriseSalesOrder.findMany({
      where: orderWhere, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: perType,
      select: { reference: true, title: true, status: true, currency: true, subtotalAmount: true, discountAmount: true, taxAmount: true, totalAmount: true, expectedFulfillmentAt: true, confirmedAt: true, fulfilledAt: true, closedAt: true, createdAt: true, items: { orderBy: { sortOrder: "asc" }, take: 10, select: { description: true, quantityOrdered: true, quantityFulfilled: true, unitPrice: true, discountAmount: true, taxAmount: true, lineTotal: true } } },
    }),
    tx.enterpriseQuote.groupBy({ where: quoteWhere, by: ["currency", "status"], _sum: { subtotalAmount: true, discountAmount: true, taxAmount: true, totalAmount: true }, _count: { _all: true } }),
    tx.enterpriseSalesOrder.groupBy({ where: orderWhere, by: ["currency", "status"], _sum: { subtotalAmount: true, discountAmount: true, taxAmount: true, totalAmount: true }, _count: { _all: true } }),
    tx.enterpriseSalesOrder.count({ where: { ...base, status: { in: pendingStatuses } } }),
    ]);
    return { quotes, orders, quoteGroups, orderGroups, pending, start, end, timezone };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const quoteCount = result.quoteGroups.reduce((sum, group) => sum + group._count._all, 0);
  const orderCount = result.orderGroups.reduce((sum, group) => sum + group._count._all, 0);
  return output(toolName, result.quotes.length + result.orders.length, `${result.quotes.length} devis sur ${quoteCount} et ${result.orders.length} commandes sur ${orderCount} affichés dans la période. ${result.pending} commande(s) ouvertes ou en traitement toutes dates confondues.`, {
    pending: result.pending,
    pendingScope: "ORGANIZATION_ALL_DATES",
    quotes: result.quotes,
    orders: result.orders,
    filteredMetrics: { quoteCount, orderCount, pendingOrders: commercialStatusCount(result.orderGroups, pendingStatuses) },
    quoteTotals: commercialAmountTotals(result.quoteGroups),
    orderTotals: commercialAmountTotals(result.orderGroups),
    provenance: { sources: ["EnterpriseQuote", "EnterpriseSalesOrder"], dateField: "createdAt", periodStart: result.start, periodEnd: result.end, timezone: result.timezone, currencyCode: args.currencyCode ?? null, aggregateScope: "ALL_FILTERED_ROWS", monetaryMeaning: "COMMERCIAL_DOCUMENT_VALUES_NOT_REVENUE", combineDocumentTypes: false },
  });
}

async function contracts(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "CONTRACTS");
  const { limit } = windowFor(args);
  const items = await prisma.enterpriseContract.findMany({
    where: { organizationId, archivedAt: null },
    orderBy: [{ endDate: "asc" }, { updatedAt: "desc" }],
    take: limit,
    select: { reference: true, contractType: true, title: true, description: true, status: true, startDate: true, endDate: true, indicativeAmount: true, currency: true, renewalMode: true, renewalNoticeDays: true, approvedAt: true, activatedAt: true, suspendedAt: true, terminatedAt: true, terminationReason: true, updatedAt: true },
  });
  const [active, expiring] = await Promise.all([
    prisma.enterpriseContract.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } }),
    prisma.enterpriseContract.count({ where: { organizationId, archivedAt: null, status: "ACTIVE", endDate: { gte: new Date(), lte: new Date(Date.now() + 30 * 86_400_000) } } }),
  ]);
  return output(toolName, items.length, `${items.length} contrat(s) lu(s); ${active} sont actifs et ${expiring} expirent sous 30 jours.`, { metrics: { active, expiring }, items });
}

async function inventory(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "INVENTORY_LOGISTICS");
  const { limit, start } = windowFor(args);
  const scope = await retailInventoryVisibleSites(organizationId, context.userId);
  const warehouseScope = scope.isolationEnabled ? { warehouse: { siteId: { in: scope.siteIds } } } : {};
  const balanceScope: Prisma.EnterpriseInventoryBalanceWhereInput = { organizationId, ...warehouseScope };
  const Exact = Prisma.Decimal.clone({ precision: 48 });
  const { items, movements, balanceTotals, totalItems } = await prisma.$transaction(async tx => {
    const itemWhere: Prisma.EnterpriseInventoryItemWhereInput = {
      organizationId, archivedAt: null, status: "ACTIVE",
      ...(scope.isolationEnabled ? { balances: { some: balanceScope } } : {}),
    };
    const [items, movements, totalItems] = await Promise.all([
      tx.enterpriseInventoryItem.findMany({
        where: itemWhere, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take: limit,
        select: {
          id: true, minimumQuantity: true, reorderQuantity: true, status: true, updatedAt: true,
          catalogItem: { select: { code: true, sku: true, name: true, itemType: true, indicativeSalePrice: true, indicativeCost: true, currency: true, unitOfMeasure: { select: { code: true, symbol: true } } } },
          balances: { where: balanceScope, orderBy: { id: "asc" }, take: 25, select: { quantityOnHand: true, quantityReserved: true, warehouse: { select: { code: true, name: true } }, storageLocation: { select: { code: true, name: true } }, stockLot: { select: { lotNumber: true, expiryDate: true } } } },
          _count: { select: { balances: { where: balanceScope } } },
        },
      }),
      tx.enterpriseStockMovement.findMany({
        where: { organizationId, occurredAt: { gte: start }, ...warehouseScope }, orderBy: [{ occurredAt: "desc" }, { id: "asc" }], take: limit,
        select: { movementType: true, direction: true, quantity: true, balanceAfter: true, occurredAt: true, reason: true, sourceEntityType: true, inventoryItem: { select: { catalogItem: { select: { code: true, name: true } } } }, warehouse: { select: { code: true, name: true } } },
      }),
      tx.enterpriseInventoryItem.count({ where: itemWhere }),
    ]);
    const balanceTotals = await tx.enterpriseInventoryBalance.groupBy({
      by: ["inventoryItemId"], where: { ...balanceScope, inventoryItemId: { in: items.map(item => item.id) } },
      _sum: { quantityOnHand: true, quantityReserved: true },
    });
    return { items, movements, balanceTotals, totalItems };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const totalsByItem = new Map(balanceTotals.map(row => [row.inventoryItemId, row._sum]));
  const normalized = items.map(({ id, _count, ...item }) => {
    const totals = totalsByItem.get(id);
    const onHand = new Exact(totals?.quantityOnHand?.toFixed() ?? "0");
    const reserved = new Exact(totals?.quantityReserved?.toFixed() ?? "0");
    // The threshold is company-wide; it cannot diagnose a single shop's stock.
    const isLowStock = scope.isolationEnabled || item.minimumQuantity === null ? null : onHand.lte(item.minimumQuantity.toFixed());
    return { ...item, quantityOnHand: onHand.toFixed(), quantityReserved: reserved.toFixed(), quantityAvailable: onHand.minus(reserved).toFixed(), isLowStock, balanceCount: _count.balances, balancesTruncated: _count.balances > item.balances.length };
  });
  const summary = `${normalized.length} article(s) sur ${totalItems} autorisé(s), ${movements.length} mouvement(s) récent(s). Les quantités par article couvrent tous ses soldes autorisés ; les détails sont limités. Les seuils globaux ne sont pas évalués par boutique.`;
  return output(toolName, normalized.length + movements.length, summary, {
    scope: scope.isolationEnabled ? "AUTHORIZED_SITES" : "ORGANIZATION",
    totalItems, returnedItems: normalized.length, lowStockCount: scope.isolationEnabled ? null : normalized.filter(item => item.isLowStock === true).length,
    lowStockCountScope: scope.isolationEnabled ? "NOT_APPLICABLE" : "RETURNED_ITEMS_ONLY", items: normalized, movements,
  });
}

async function hr(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  const access = await commonAccess(context, organizationId, "HUMAN_RESOURCES");
  const compensation = { baseCompensation: access.canAdminister, compensationCurrency: access.canAdminister };
  const { limit } = windowFor(args);
  const items = await prisma.enterpriseEmployee.findMany({
    where: { organizationId, archivedAt: null }, orderBy: [{ employmentStatus: "asc" }, { displayName: "asc" }], take: limit,
    select: { employeeNumber: true, displayName: true, positionCode: true, departmentId: true, siteId: true, hireDate: true, terminationDate: true, employmentStatus: true, employmentType: true, ...compensation, contracts: { where: { archivedAt: null, status: "ACTIVE" }, orderBy: { versionNumber: "desc" }, take: 1, select: { reference: true, contractType: true, status: true, startDate: true, endDate: true, jobTitle: true, ...compensation, payFrequency: access.canAdminister, standardHoursPerWeek: true } } },
  });
  const [active, withoutContract] = await Promise.all([
    prisma.enterpriseEmployee.count({ where: { organizationId, archivedAt: null, employmentStatus: "ACTIVE" } }),
    prisma.enterpriseEmployee.count({ where: { organizationId, archivedAt: null, employmentStatus: "ACTIVE", contracts: { none: { status: "ACTIVE", archivedAt: null } } } }),
  ]);
  return output(toolName, items.length, `${items.length} dossier(s) professionnel(s) RH lu(s); ${active} employés sont actifs.`, { metrics: { active, withoutContract }, items });
}

async function timeAttendance(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  const access = await commonAccess(context, organizationId, "TIME_ATTENDANCE");
  const { session } = context;
  const [approvalAccess, selfEmployee] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "approve", includeMutationCapabilities: false }),
    getActiveEnterpriseSelfEmployee(session, organizationId),
  ]);
  const attendanceScope = enterpriseAttendanceReadScope(access.canAdminister, selfEmployee?.id);
  const employeeApprovalScope = enterpriseEmployeeApprovalReadScope({
    canManage: access.canAdminister,
    selfEmployeeId: selfEmployee?.id,
    approverUserId: approvalAccess ? session.userId : undefined,
  });
  const { limit, start, end } = windowFor(args);
  const [attendance, leaves, timesheets] = await Promise.all([
    prisma.enterpriseAttendance.findMany({ where: { organizationId, ...attendanceScope, attendanceDate: { gte: start, lte: end } }, orderBy: { attendanceDate: "desc" }, take: limit, select: { attendanceDate: true, observedStartAt: true, observedEndAt: true, status: true, source: true, employee: { select: { employeeNumber: true, displayName: true } } } }),
    prisma.enterpriseLeaveRequest.findMany({ where: { organizationId, ...employeeApprovalScope, archivedAt: null, startDate: { lte: end }, endDate: { gte: start } }, orderBy: { startDate: "desc" }, take: limit, select: { reference: true, leaveType: true, startDate: true, endDate: true, partialDay: true, status: true, submittedAt: true, decidedAt: true, employee: { select: { employeeNumber: true, displayName: true } } } }),
    prisma.enterpriseTimesheet.findMany({ where: { organizationId, ...employeeApprovalScope, archivedAt: null, periodEnd: { gte: start }, periodStart: { lte: end } }, orderBy: { periodEnd: "desc" }, take: limit, select: { reference: true, periodStart: true, periodEnd: true, status: true, totalDeclaredMinutes: true, totalApprovedMinutes: true, submittedAt: true, approvedAt: true, employee: { select: { employeeNumber: true, displayName: true } } } }),
  ]);
  return output(toolName, attendance.length + leaves.length + timesheets.length, `${attendance.length} présence(s), ${leaves.length} congé(s) et ${timesheets.length} feuille(s) de temps lus.`, { attendance, leaves, timesheets });
}

async function payroll(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  const access = await commonAccess(context, organizationId, "PAYROLL_OPERATIONS");
  const { session } = context;
  const approvalAccess = await getEnterpriseCommonDomainAccess({
    session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "approve", includeMutationCapabilities: false,
  });
  const actorScope = enterprisePayrollRunReadScope({
    canManage: access.canAdminister,
    approverUserId: approvalAccess ? session.userId : undefined,
    preparerUserId: access.canWrite ? session.userId : undefined,
  });
  const authorized = { organizationId, archivedAt: null, ...actorScope };
  const { limit, start } = windowFor(args);
  const runs = await prisma.enterprisePayrollRun.findMany({
    where: { ...authorized, createdAt: { gte: start } }, orderBy: { createdAt: "desc" }, take: limit,
    select: {
      reference: true, status: true, currency: true, employeeCount: true, grossAmount: true, bonusAmount: true, deductionAmount: true, netAmount: true,
      preparedAt: true, submittedAt: true, approvedAt: true, rejectedAt: true, rejectionReason: true, createdAt: true,
      payrollPeriod: { select: { code: true, name: true, periodStart: true, periodEnd: true, payDate: true, status: true } },
      items: { take: 12, orderBy: { netAmount: "desc" }, select: { baseGrossAmount: true, approvedTimeMinutes: true, bonusAmount: true, deductionAmount: true, grossAmount: true, netAmount: true, status: true, employee: { select: { employeeNumber: true, displayName: true } } } },
    },
  });
  const pendingApproval = await prisma.enterprisePayrollRun.count({ where: { ...authorized, status: "PENDING_APPROVAL" } });
  return output(toolName, runs.length, `${runs.length} run(s) de paie récent(s) lu(s); ${pendingApproval} restent en attente d’approbation.`, { pendingApproval, runs });
}

async function projects(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "PROJECTS_SERVICES");
  const { limit } = windowFor(args);
  const items = await prisma.enterpriseProject.findMany({
    where: { organizationId, archivedAt: null }, orderBy: [{ status: "asc" }, { targetEndDate: "asc" }, { updatedAt: "desc" }], take: limit,
    select: { reference: true, name: true, description: true, projectType: true, status: true, currency: true, indicativeBudget: true, startDate: true, targetEndDate: true, completedAt: true, progressPercent: true, updatedAt: true, _count: { select: { members: true, milestones: true, deliverables: true, risks: true, issues: true } } },
  });
  const [active, overdue, risks] = await Promise.all([
    prisma.enterpriseProject.count({ where: { organizationId, archivedAt: null, status: { in: ["ACTIVE", "IN_PROGRESS"] } } }),
    prisma.enterpriseProject.count({ where: { organizationId, archivedAt: null, targetEndDate: { lt: new Date() }, status: { notIn: ["COMPLETED", "CLOSED", "CANCELLED"] } } }),
    prisma.enterpriseProjectRisk.findMany({ where: { organizationId, status: "OPEN", severity: { in: ["HIGH", "CRITICAL"] } }, orderBy: { updatedAt: "desc" }, take: Math.min(limit, 12), select: { reference: true, title: true, category: true, probability: true, impact: true, severity: true, status: true, mitigationPlan: true, dueDate: true } }),
  ]);
  return output(toolName, items.length + risks.length, `${items.length} projet(s) lu(s); ${active} sont actifs, ${overdue} en retard et ${risks.length} risque(s) élevé(s) ouverts sont remontés.`, { metrics: { active, overdue, highRisks: risks.length }, items, risks });
}

async function deliverables(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "TIME_DELIVERABLES");
  const { limit, start, end } = windowFor(args);
  const [items, timesheets] = await Promise.all([
    prisma.enterpriseProjectDeliverable.findMany({
      where: { organizationId, dueDate: { gte: start, lte: end } }, orderBy: { dueDate: "asc" }, take: limit,
      select: { reference: true, name: true, description: true, status: true, dueDate: true, submittedAt: true, acceptedAt: true, changesRequestedAt: true, rejectedAt: true, reviewComment: true, project: { select: { reference: true, name: true, status: true } }, milestone: { select: { reference: true, name: true, status: true, dueDate: true } } },
    }),
    prisma.enterpriseTimesheet.findMany({ where: { organizationId, archivedAt: null, periodEnd: { gte: start }, periodStart: { lte: end } }, orderBy: { periodEnd: "desc" }, take: Math.min(limit, 12), select: { reference: true, periodStart: true, periodEnd: true, status: true, totalDeclaredMinutes: true, totalApprovedMinutes: true, employee: { select: { employeeNumber: true, displayName: true } } } }),
  ]);
  return output(toolName, items.length + timesheets.length, `${items.length} livrable(s) et ${timesheets.length} feuille(s) de temps associables à la période ont été lus.`, { items, timesheets });
}

async function assets(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "ASSETS_MAINTENANCE");
  const { limit, start } = windowFor(args);
  const [items, maintenance, incidents] = await Promise.all([
    prisma.enterpriseAsset.findMany({ where: { organizationId, archivedAt: null }, orderBy: { updatedAt: "desc" }, take: limit, select: { code: true, name: true, description: true, serialNumber: true, acquisitionDate: true, indicativeValue: true, currency: true, status: true, condition: true, warrantyEndsAt: true, updatedAt: true, category: { select: { code: true, name: true } }, site: { select: { code: true, name: true } }, storageLocation: { select: { code: true, name: true } } } }),
    prisma.enterpriseAssetMaintenance.findMany({ where: { organizationId, archivedAt: null, createdAt: { gte: start } }, orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }], take: limit, select: { reference: true, maintenanceType: true, title: true, status: true, priority: true, plannedAt: true, dueAt: true, startedAt: true, completedAt: true, indicativeCost: true, currency: true, notes: true } }),
    prisma.enterpriseAssetIncident.findMany({ where: { organizationId, archivedAt: null, status: { in: ["OPEN", "IN_PROGRESS"] } }, orderBy: { reportedAt: "desc" }, take: Math.min(limit, 12), select: { reference: true, incidentType: true, title: true, description: true, severity: true, status: true, occurredAt: true, reportedAt: true, resolvedAt: true, resolution: true } }),
  ]);
  return output(toolName, items.length + maintenance.length + incidents.length, `${items.length} actif(s), ${maintenance.length} maintenance(s) récente(s) et ${incidents.length} incident(s) ouvert(s) lus.`, { items, maintenance, incidents });
}

async function retailPos(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "RETAIL_POS");
  const { limit, start, end } = windowFor(args);
  const result = await prisma.$transaction(async tx => {
    const scope = await retailSitesForCapability(organizationId, context.userId, "VIEW_SALES", tx);
    const scopedStores = scope.isolationEnabled ? { siteId: { in: scope.siteIds } } : {};
    const organization = args.from && args.to
      ? await tx.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } })
      : null;
    const timezone = organization?.timezone || "UTC";
    const periodStart = args.from ? civilMidnightUtc(args.from, timezone) : start;
    const periodEnd = args.to ? new Date(civilMidnightUtc(followingCivilDate(args.to), timezone).getTime() - 1) : end;
    const where: Prisma.EnterpriseRetailSaleWhereInput = {
      organizationId,
      soldAt: { gte: periodStart, lte: periodEnd },
      ...scopedStores,
      ...(args.siteId ? { AND: [{ siteId: args.siteId }] } : {}),
      ...(args.currencyCode ? { currencyCode: args.currencyCode } : {}),
    };
    const completed = { ...where, status: "COMPLETED" };
    const [items, totalsByCurrency, totalsBySiteAndCurrency] = await Promise.all([
      tx.enterpriseRetailSale.findMany({
        where, orderBy: [{ soldAt: "desc" }, { id: "desc" }], take: limit,
        select: { siteId: true, number: true, status: true, currencyCode: true, subtotal: true, discountTotal: true, taxTotal: true, grandTotal: true, soldAt: true, reversalReason: true, reversedAt: true, lines: { take: 12, select: { description: true, quantity: true, unitPrice: true, discountAmount: true, taxAmount: true, lineTotal: true } }, tenders: { take: 8, select: { methodType: true, currencyCode: true, amount: true, reference: true, status: true, createdAt: true } } },
      }),
      tx.enterpriseRetailSale.groupBy({ where: completed, by: ["currencyCode"], _sum: { grandTotal: true }, _count: { _all: true } }),
      tx.enterpriseRetailSale.groupBy({ where: completed, by: ["siteId", "currencyCode"], _sum: { grandTotal: true }, _count: { _all: true } }),
    ]);
    return { periodStart, periodEnd, timezone: args.from ? timezone : null, items, totalsByCurrency, totalsBySiteAndCurrency };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  return output(
    toolName,
    result.items.length,
    `${result.items.length} vente(s) comptoir classique(s) affichée(s). Les totaux par boutique et devise couvrent toutes les ventes terminées dans le périmètre filtré.`,
    {
      ...result,
      siteId: args.siteId ?? null,
      currencyCode: args.currencyCode ?? null,
      provenance: { source: "RETAIL_POS_CLASSIC_SALES", status: "COMPLETED", aggregateScope: "ALL_FILTERED_ROWS" },
    },
  );
}

async function mobileMoney(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "MOBILE_MONEY_AGENCY");
  const rolling = windowFor(args);
  const result = await prisma.$transaction(async tx => {
    const { where: authorizedScope, visibleSites } = await mobileMoneyOperationReadScope(tx, organizationId, context.userId);
    const { start, end, timezone } = await commercialReadWindow(tx, organizationId, args, rolling);
    // A selected shop only narrows the canonical cash-account authority.
    const requestedAccounts = args.siteId ? (await tx.enterpriseFinancialAccount.findMany({
      where: { organizationId, siteId: args.siteId, accountType: "CASH" }, select: { id: true },
    })).map(account => account.id) : null;
    const where: Prisma.EnterpriseMobileMoneyTransactionWhereInput = {
      ...authorizedScope, occurredAt: { gte: start, lte: end },
      ...(requestedAccounts !== null ? { AND: [{ cashAccountId: { in: requestedAccounts } }] } : {}),
      ...(args.currencyCode ? { currencyCode: args.currencyCode } : {}),
    };
    const confirmed = { ...where, status: "CONFIRMED" };
    const amounts = { principalAmount: true, customerFeeAmount: true, providerCommissionAmount: true, cashEffectAmount: true, floatEffectAmount: true } as const;
    const [items, byCurrency, byOperation] = await Promise.all([
      tx.enterpriseMobileMoneyTransaction.findMany({
        where, orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: rolling.limit,
        select: { number: true, providerCode: true, transactionType: true, currencyCode: true, principalAmount: true, customerFeeAmount: true, providerCommissionAmount: true, feeCollectionMode: true, cashEffectAmount: true, floatEffectAmount: true, externalReference: true, status: true, occurredAt: true, reversalReason: true, reversedAt: true },
      }),
      tx.enterpriseMobileMoneyTransaction.groupBy({ where: confirmed, by: ["currencyCode"], _sum: amounts, _count: { _all: true }, orderBy: { currencyCode: "asc" } }),
      tx.enterpriseMobileMoneyTransaction.groupBy({ where: confirmed, by: ["currencyCode", "transactionType"], _sum: amounts, _count: { _all: true }, orderBy: [{ currencyCode: "asc" }, { transactionType: "asc" }] }),
    ]);
    return { items, byCurrency, byOperation, start, end, timezone, scoped: visibleSites !== null };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const confirmedCount = result.byCurrency.reduce((sum, row) => sum + row._count._all, 0);
  return output(toolName, Math.max(result.items.length, confirmedCount), `${result.items.length} transaction(s) Mobile Money affichée(s) ; ${confirmedCount} confirmée(s) sur le périmètre filtré. Le principal transféré n’est pas le chiffre d’affaires.`, {
    totalsByCurrency: result.byCurrency, totalsByOperationAndCurrency: result.byOperation, items: result.items,
    siteId: args.siteId ?? null, currencyCode: args.currencyCode ?? null, periodStart: result.start, periodEnd: result.end, timezone: result.timezone,
    scope: result.scoped ? "AUTHORIZED_CASH_ACCOUNTS" : "ORGANIZATION",
    provenance: { source: "EnterpriseMobileMoneyTransaction", dateField: "occurredAt", status: "CONFIRMED", aggregateScope: "ALL_FILTERED_ROWS", monetaryMeaning: "PRINCIPAL_NOT_REVENUE", excludesFxTransfers: true },
  });
}

async function telco(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "TELCO_TOPUPS");
  const rolling = windowFor(args);
  const result = await prisma.$transaction(async tx => {
    // Keep the canonical history route's tender-account boundary, including its archived-account restriction.
    const visibleSites = await retailFinanceReadSiteScope(organizationId, context.userId, "VIEW_SALES", tx);
    const permittedTenderAccountIds = visibleSites === null ? null : (await tx.enterpriseFinancialAccount.findMany({
      where: { organizationId, siteId: { in: visibleSites }, archivedAt: null },
      select: { id: true },
    })).map(account => account.id);
    const requestedAccounts = args.siteId ? (await tx.enterpriseFinancialAccount.findMany({
      where: { organizationId, siteId: args.siteId, ...(visibleSites !== null ? { archivedAt: null } : {}) },
      select: { id: true },
    })).map(account => account.id) : null;
    const { start, end, timezone } = await commercialReadWindow(tx, organizationId, args, rolling);
    const where: Prisma.EnterpriseTelcoTopupWhereInput = {
      organizationId, occurredAt: { gte: start, lte: end },
      ...(permittedTenderAccountIds !== null ? { tenderFinancialAccountId: { in: permittedTenderAccountIds } } : {}),
      ...(requestedAccounts !== null ? { AND: [{ tenderFinancialAccountId: { in: requestedAccounts } }] } : {}),
      ...(args.currencyCode ? { currencyCode: args.currencyCode } : {}),
    };
    const [items, byCurrency] = await Promise.all([
      tx.enterpriseTelcoTopup.findMany({
        where, orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: rolling.limit,
        select: { number: true, providerCode: true, offerLabel: true, currencyCode: true, saleAmount: true, operatorCost: true, marginAmount: true, externalReference: true, status: true, occurredAt: true, failureReason: true, reversalReason: true, reversedAt: true },
      }),
      tx.enterpriseTelcoTopup.groupBy({ where: { ...where, status: "SUCCESS" }, by: ["currencyCode"], _sum: { saleAmount: true, operatorCost: true, marginAmount: true }, _count: { _all: true }, orderBy: { currencyCode: "asc" } }),
    ]);
    return { items, byCurrency, start, end, timezone, scoped: visibleSites !== null };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const successCount = result.byCurrency.reduce((sum, row) => sum + row._count._all, 0);
  return output(toolName, Math.max(result.items.length, successCount), `${result.items.length} transaction(s) Télécom affichée(s) ; ${successCount} réussie(s) sur le périmètre filtré.`, {
    totalsByCurrency: result.byCurrency, items: result.items, siteId: args.siteId ?? null, currencyCode: args.currencyCode ?? null,
    periodStart: result.start, periodEnd: result.end, timezone: result.timezone,
    scope: result.scoped ? "AUTHORIZED_TENDER_ACCOUNTS" : "ORGANIZATION",
    provenance: { source: "EnterpriseTelcoTopup", dateField: "occurredAt", status: "SUCCESS", aggregateScope: "ALL_FILTERED_ROWS", monetaryMeaning: "TELCO_OPERATION_VALUES_NOT_POSTED_REVENUE" },
  });
}

async function retailClose(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "RETAIL_DAILY_CLOSE");
  const rolling = windowFor(args);
  // Match the canonical daily-close register's UTC business-date boundaries,
  // not the timestamp window used for sales or cash movements.
  const start = args.from ? new Date(args.from + "T00:00:00.000Z") : new Date(rolling.start);
  const end = args.to ? new Date(args.to + "T23:59:59.999Z") : rolling.end;
  const lineFilter: Prisma.EnterpriseRetailDailyCloseLineWhereInput = {
    organizationId, ...(args.currencyCode ? { currencyCode: args.currencyCode } : {}),
  };
  const result = await prisma.$transaction(async tx => {
    const visibleSites = await retailFinanceReadSiteScope(organizationId, context.userId, "CLOSE_CASH", tx);
    const where: Prisma.EnterpriseRetailDailyCloseWhereInput = {
      organizationId, businessDate: { gte: start, lte: end },
      ...(visibleSites !== null ? { siteId: { in: visibleSites } } : {}),
      ...(args.siteId ? { AND: [{ siteId: args.siteId }] } : {}),
      ...(args.currencyCode ? { lines: { some: lineFilter } } : {}),
    };
    const approvedLines: Prisma.EnterpriseRetailDailyCloseLineWhereInput = {
      ...lineFilter, dailyClose: { ...where, status: "APPROVED" },
    };
    const [items, statusCounts, shortages, surpluses] = await Promise.all([
      tx.enterpriseRetailDailyClose.findMany({
        where, orderBy: [{ businessDate: "desc" }, { id: "desc" }], take: rolling.limit,
        select: { siteId: true, number: true, businessDate: true, status: true, submittedAt: true, validatedAt: true, rejectedAt: true, rejectionReason: true, notes: true,
          lines: { where: lineFilter, orderBy: [{ currencyCode: "asc" }, { id: "asc" }], select: { accountType: true, currencyCode: true, systemClosingBalance: true, declaredBalance: true, differenceAmount: true, varianceReason: true } } },
      }),
      tx.enterpriseRetailDailyClose.groupBy({ where, by: ["status"], _count: { _all: true }, orderBy: { status: "asc" } }),
      tx.enterpriseRetailDailyCloseLine.groupBy({ where: { ...approvedLines, differenceAmount: { lt: 0 } }, by: ["currencyCode", "accountType"], _sum: { differenceAmount: true }, _count: { _all: true }, orderBy: [{ currencyCode: "asc" }, { accountType: "asc" }] }),
      tx.enterpriseRetailDailyCloseLine.groupBy({ where: { ...approvedLines, differenceAmount: { gt: 0 } }, by: ["currencyCode", "accountType"], _sum: { differenceAmount: true }, _count: { _all: true }, orderBy: [{ currencyCode: "asc" }, { accountType: "asc" }] }),
    ]);
    return { items, statusCounts, shortages, surpluses, scoped: visibleSites !== null };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const total = result.statusCounts.reduce((sum, row) => sum + row._count._all, 0);
  const approvedDiscrepancies = [
    ...result.shortages.map(row => ({ currencyCode: row.currencyCode, accountType: row.accountType, metric: "SHORTAGE", amount: row._sum.differenceAmount?.abs().toFixed() ?? null, lineCount: row._count._all })),
    ...result.surpluses.map(row => ({ currencyCode: row.currencyCode, accountType: row.accountType, metric: "SURPLUS", amount: row._sum.differenceAmount?.toFixed() ?? null, lineCount: row._count._all })),
  ];
  return output(toolName, total, `${result.items.length} clôture(s) affichée(s) sur ${total} autorisée(s). Les écarts des lignes approuvées sont ventilés par devise et type de compte, sans compensation entre manquants et excédents.`, {
    items: result.items, total, statusCounts: result.statusCounts, approvedDiscrepancies,
    scope: result.scoped ? "AUTHORIZED_SITES" : "ORGANIZATION",
    siteId: args.siteId ?? null, currencyCode: args.currencyCode ?? null, periodStart: start, periodEnd: end,
    provenance: { sources: ["EnterpriseRetailDailyClose", "EnterpriseRetailDailyCloseLine"], dateField: "businessDate", dateConvention: "UTC_REGISTER", aggregateScope: "ALL_FILTERED_ROWS", discrepancyStatus: "APPROVED", monetaryMeaning: "CLOSE_LINE_VARIANCES_NOT_LEDGER_POSTINGS", closingBalancesAreSnapshots: true },
  });
}

const RETAIL_TRACE_REQUIRED_MODULES: Record<RetailAiTraceMetric, readonly string[]> = {
  posSales: [],
  invoices: ["FINANCE_RECEIVABLES"],
  financeCollections: ["FINANCE_RECEIVABLES", "FINANCE_PAYMENTS"],
  postedSalesRevenue: ["FINANCE_ACCOUNTING"],
  mobileMoneyCommission: ["MOBILE_MONEY_AGENCY"],
  telcoMargin: ["TELCO_TOPUPS"],
};

async function retailFinancialTrace(context: AiToolRuntimeContext, organizationId: string, toolName: ErpAiReadToolCode, args: ErpReadArgs) {
  await commonAccess(context, organizationId, "RETAIL_POS");
  const metric = args.metric;
  if (!metric || !Object.prototype.hasOwnProperty.call(RETAIL_TRACE_REQUIRED_MODULES, metric)) throw new Error("RETAIL_TRACE_METRIC_REQUIRED");
  // Match the existing executive financial trace route; never grant a module
  // merely because its data is referenced from another module or by the model.
  const requiredAccess = await Promise.all(RETAIL_TRACE_REQUIRED_MODULES[metric].map(moduleCode =>
    resolveEnterpriseModuleAccess({ userId: context.userId, organizationId, moduleCode, action: "read" })));
  if (requiredAccess.some(decision => !decision.allowed)) throw new Error("RETAIL_TRACE_MODULE_ACCESS_DENIED");
  const rolling = windowFor(args);
  const result = await prisma.$transaction(async tx => {
    const membership = await tx.organizationMember.findFirst({
      where: { organizationId, userId: context.userId, status: "ACTIVE", removedAt: null, role: { in: ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"] } },
      select: { id: true },
    });
    if (!membership) throw new Error("RETAIL_TRACE_ACCESS_DENIED");
    if (args.siteId && !await tx.enterpriseSite.findFirst({ where: { organizationId, id: args.siteId }, select: { id: true } })) {
      throw new Error("RETAIL_SITE_NOT_FOUND");
    }
    const { start, end, timezone } = await commercialReadWindow(tx, organizationId, args, rolling);
    const trace = await readRetailFinancialTrace({ organizationId, metric, from: start, to: end, siteId: args.siteId, currency: args.currencyCode, page: 1, pageSize: rolling.limit }, tx);
    return { trace, start, end, timezone };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  return output(toolName, result.trace.totalLines, `${result.trace.totalLines} ligne(s) source pour l’indicateur ${metric}. Les autres métriques financières ne doivent pas être additionnées à celle-ci.`, {
    ...result.trace,
    periodStart: result.start, periodEnd: result.end, timezone: result.timezone,
    currencyCode: args.currencyCode ?? null, siteId: args.siteId ?? null,
    provenance: { source: "CANONICAL_RETAIL_FINANCIAL_TRACE", aggregateScope: "ALL_FILTERED_ROWS", certification: "PROVISIONAL_SOURCE_TRACE", combineMetrics: false, postedSalesScope: metric === "postedSalesRevenue" ? "ORGANIZATION_LEDGER_FILTERED_BY_SITE_IF_REQUESTED" : null },
  });
}

async function runTool(toolName: ErpAiReadToolCode, context: AiToolRuntimeContext, args: ErpReadArgs) {
  const organizationId = requireOrganization(context);
  switch (toolName) {
    case "ERP_TASKS_READ": return tasks(context, organizationId, toolName, args);
    case "ERP_REQUESTS_READ": return requests(context, organizationId, toolName, args);
    case "ERP_APPROVALS_READ": return approvals(context, organizationId, toolName, args);
    case "ERP_MEETINGS_READ": return meetings(context, organizationId, toolName, args);
    case "ERP_WORKFLOWS_READ": return workflows(context, organizationId, toolName, args);
    case "ERP_PROCUREMENT_READ": return procurement(context, organizationId, toolName, args);
    case "ERP_DOCUMENTS_READ": return documents(context, organizationId, toolName, args);
    case "ERP_REPORTS_READ": return reports(context, organizationId, toolName, args);
    case "ERP_CUSTOMERS_READ": return customers(context, organizationId, toolName, args);
    case "ERP_CATALOG_READ": return catalog(context, organizationId, toolName, args);
    case "ERP_SITES_READ": return sites(context, organizationId, toolName, args);
    case "ERP_CRM_PIPELINE_READ": return crmPipeline(context, organizationId, toolName, args);
    case "ERP_SALES_READ": return sales(context, organizationId, toolName, args);
    case "ERP_CONTRACTS_READ": return contracts(context, organizationId, toolName, args);
    case "ERP_INVENTORY_READ": return inventory(context, organizationId, toolName, args);
    case "ERP_HR_READ": return hr(context, organizationId, toolName, args);
    case "ERP_HR_AGGREGATES_READ": return readHrAggregate(context);
    case "ERP_TIME_ATTENDANCE_READ": return timeAttendance(context, organizationId, toolName, args);
    case "ERP_PAYROLL_READ": return payroll(context, organizationId, toolName, args);
    case "ERP_PROJECTS_READ": return projects(context, organizationId, toolName, args);
    case "ERP_DELIVERABLES_READ": return deliverables(context, organizationId, toolName, args);
    case "ERP_ASSETS_READ": return assets(context, organizationId, toolName, args);
    case "ERP_RETAIL_POS_READ": return retailPos(context, organizationId, toolName, args);
    case "ERP_RETAIL_FINANCIAL_TRACE_READ": return retailFinancialTrace(context, organizationId, toolName, args);
    case "ERP_MOBILE_MONEY_READ": return mobileMoney(context, organizationId, toolName, args);
    case "ERP_TELCO_READ": return telco(context, organizationId, toolName, args);
    case "ERP_RETAIL_CLOSE_READ": return retailClose(context, organizationId, toolName, args);
  }
}

function executor(toolName: ErpAiReadToolCode): AiToolExecutor {
  return async ({ args, context }) => {
    const parsed = ERP_AI_TOOL_INPUT_SCHEMAS[toolName].parse(args || {});
    return runTool(toolName, context, parsed);
  };
}

export const ERP_AI_TOOL_EXECUTORS = Object.fromEntries(
  ERP_AI_READ_SPECS.map((spec) => [spec.code, executor(spec.code)]),
) as Record<ErpAiReadToolCode, AiToolExecutor>;
