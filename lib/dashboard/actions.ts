import {
  enterpriseApprovalVisibilityWhere,
  enterpriseMeetingVisibilityWhere,
  enterpriseRequestVisibilityWhere,
  enterpriseTaskVisibilityWhere,
  getEnterpriseCoreV2Access,
} from "@/lib/enterprise/core-v2/access";
import { enterpriseBusinessDateStart, formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { lotExpiryDateKey } from "@/lib/enterprise/inventory/lot-allocation";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";
import { retailFinanceReadSiteScope, retailInventoryVisibleSites } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";
import type { Prisma } from "@prisma/client";
import { openRequestStatuses, openTaskStatuses } from "./metrics";

export const dashboardActionModules = {
  task: "TASKS_OPERATIONS", request: "INTERNAL_REQUESTS", approval: "VALIDATIONS",
  meeting: "MEETINGS", invoice: "FINANCE_RECEIVABLES", payment: "FINANCE_PAYMENTS", cash: "FINANCE_CASH",
  expiry: "INVENTORY_LOGISTICS",
} as const;
export type DashboardActionKind = keyof typeof dashboardActionModules;

export type DashboardAction = {
  href: string;
  title: string | null;
  kind: DashboardActionKind;
  dueAt: string | null;
  priority?: string;
  targetEntityType?: string;
  inProgress?: boolean;
};

const previewSize = 12;

async function inventoryExpiryScope(session: SessionPayload, organizationId: string) {
  const access = await getEnterpriseCommonDomainAccess({
    session, organizationId, moduleCode: dashboardActionModules.expiry, includeMutationCapabilities: false,
  });
  if (!access) return null;
  try {
    return await retailInventoryVisibleSites(organizationId, session.userId);
  } catch (error) {
    if (error instanceof EnterpriseRetailError && error.status === 403) return null;
    throw error;
  }
}

export function readDashboardActionPage(search: { action?: string | string[]; actionPage?: string | string[] }) {
  const kind = Object.keys(dashboardActionModules).find((value): value is DashboardActionKind => value === search.action);
  const page = typeof search.actionPage === "string" && /^\d+$/.test(search.actionPage) ? Number(search.actionPage) : 1;
  return {
    kind,
    page: kind && Number.isSafeInteger(page) && page > 0 && (page - 1) * previewSize <= 2_147_483_647 ? page : 1,
  };
}

export async function getDashboardActions(
  session: SessionPayload,
  organizationId: string,
  enabled: string[],
  selection: { kind?: DashboardActionKind; page: number } = { page: 1 },
  now = new Date(),
  timezone = "UTC",
  options: { assignedWorkOnly?: boolean; deadline?: "overdue" | "soon"; specializedApprovals?:boolean } = {},
) {
  // The action inbox is stricter than the dashboard's informational agenda.
  // Opt-in restriction does not change existing dashboard callers.
  const allowed = new Set(options.assignedWorkOnly
    ? enabled.filter(code => ["TASKS_OPERATIONS", "INTERNAL_REQUESTS", "VALIDATIONS"].includes(code))
    : enabled);
  const userId = session.userId;
  const scope = { organizationId, userId, canSeeAll: false };
  const access = (kind: DashboardActionKind) => allowed.has(dashboardActionModules[kind])
    ? getEnterpriseCoreV2Access({ session, organizationId, moduleCode: dashboardActionModules[kind], action: "read" })
    : null;
  const financeAccess = (kind: "invoice" | "payment" | "cash") => allowed.has(dashboardActionModules[kind])
    ? resolveEnterpriseModuleCapabilities({ userId, organizationId, moduleCode: dashboardActionModules[kind] })
    : null;
  const [tasks, requests, approvals, meetings, invoice, payment, cash, expiry] = await Promise.all([
    access("task"),
    access("request"),
    access("approval"),
    access("meeting"),
    financeAccess("invoice"),
    financeAccess("payment"),
    financeAccess("cash"),
    allowed.has(dashboardActionModules.expiry) ? inventoryExpiryScope(session, organizationId) : null,
  ]);
  const canIssueInvoice = invoice?.canRead && invoice.canManage;
  const canConfirmPayment = payment?.canRead && payment.canWrite;
  const canCloseCash = cash?.canRead && cash.canManage;
  const [invoiceSites, paymentSites, cashSites] = await Promise.all([
    canIssueInvoice ? retailFinanceReadSiteScope(organizationId, userId, "VIEW_SALES") : null,
    canConfirmPayment ? retailFinanceReadSiteScope(organizationId, userId, "COLLECT_PAYMENT") : null,
    canCloseCash ? retailFinanceReadSiteScope(organizationId, userId, "CLOSE_CASH") : null,
  ]);
  const permitted: Record<DashboardActionKind, boolean> = {
    task: Boolean(tasks && (!options.assignedWorkOnly || tasks.canWrite || tasks.canManage)),
    request: Boolean(requests && (!options.assignedWorkOnly || requests.canWrite || requests.canManage)),
    approval: Boolean(approvals && (!options.assignedWorkOnly || approvals.canApprove || approvals.canManage)),
    meeting: Boolean(meetings),
    invoice: Boolean(canIssueInvoice && invoiceSites === null),
    payment: Boolean(canConfirmPayment && paymentSites === null),
    cash: Boolean(canCloseCash && (cashSites === null || cashSites.length > 0)),
    expiry: Boolean(expiry),
  };
  const kinds = (Object.keys(permitted) as DashboardActionKind[]).filter((kind) => permitted[kind]);
  const selectedKind = selection.kind && permitted[selection.kind] ? selection.kind : undefined;
  const includes = (kind: DashboardActionKind) => permitted[kind] && (!selectedKind || selectedKind === kind) && (!options.deadline || kind==="task" || kind==="request");
  const deadlineWhere = options.deadline==="overdue"?{dueAt:{lt:now}}:options.deadline==="soon"?{dueAt:{gte:now,lte:new Date(now.getTime()+86400000)}}:{};
  const page = selectedKind ? selection.page : 1;
  const skip = (page - 1) * previewSize;
  const reads = await Promise.all([
    includes("task") ? (async () => {
      const where = { ...enterpriseTaskVisibilityWhere(scope), status: { in: openTaskStatuses }, assignedToUserId: userId, ...deadlineWhere };
      const [count, rows] = await Promise.all([
        prisma.enterpriseTask.count({ where }),
        prisma.enterpriseTask.findMany({ where, select: { id: true, title: true, dueAt: true, priority: true }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }], skip, take: previewSize }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: workCoordinationDeepLink("TASK", row.id),
        title: row.title,
        kind: "task",
        dueAt: row.dueAt?.toISOString() ?? null,
        priority: row.priority,
      }));
      return { count, items };
    })() : null,
    includes("request") ? (async () => {
      const where = { ...enterpriseRequestVisibilityWhere(scope), status: { in: openRequestStatuses }, assignedToUserId: userId, ...deadlineWhere };
      const [count, rows] = await Promise.all([
        prisma.enterpriseRequest.count({ where }),
        prisma.enterpriseRequest.findMany({ where, select: { id: true, title: true, dueAt: true, priority: true }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }], skip, take: previewSize }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: workCoordinationDeepLink("REQUEST", row.id),
        title: row.title,
        kind: "request",
        dueAt: row.dueAt?.toISOString() ?? null,
        priority: row.priority,
      }));
      return { count, items };
    })() : null,
    includes("approval") ? (async () => {
      const auditedTargets = [
        {moduleCode:"TASKS_OPERATIONS",types:["EnterpriseTask"]},
        {moduleCode:"INTERNAL_REQUESTS",types:["EnterpriseRequest"]},
        ...(options.specializedApprovals?[
          {moduleCode:"SUPPLIERS_PURCHASES",types:["EnterprisePurchase"]},
          {moduleCode:"FINANCE_BUDGETS",types:["EnterpriseBudget","EnterpriseExpense"]},
        ]:[]),
      ];
      const eligibleTypes=options.assignedWorkOnly?(await Promise.all(auditedTargets.map(async entry=>{
        const capability=await resolveEnterpriseModuleCapabilities({organizationId,userId,moduleCode:entry.moduleCode});
        return capability.canRead&&capability.canApprove?entry.types:[];
      }))).flat():[];
      const targetScopes: Prisma.EnterpriseApprovalWhereInput[] = [{targetEntityType:{in:eligibleTypes}}];
      if(options.assignedWorkOnly){
        const pendingBase:Prisma.EnterpriseApprovalWhereInput={organizationId,approverUserId:userId,status:"PENDING",archivedAt:null,requestedByUserId:{not:userId}};
        // Only invoke the heavier domain readers when there is an actual
        // assigned approval to qualify. Reuse existing authorization contracts.
        const special=await prisma.enterpriseApproval.findMany({where:{...pendingBase,targetEntityType:{in:["EnterpriseMeeting","EnterpriseSupplierReturnRequest","EnterpriseInventoryReturnRecoveryAssessment"]}},distinct:["targetEntityType"],select:{targetEntityType:true},take:3});
        const pendingTypes=new Set(special.map(row=>row.targetEntityType));
        const extra=await Promise.all([
          pendingTypes.has("EnterpriseMeeting")?(async()=>{
            const rights=await resolveEnterpriseModuleCapabilities({organizationId,userId,moduleCode:"MEETINGS"});
            if(!rights.canRead||!rights.canApprove)return null;
            const {visibleMeetingSourceIds}=await import("@/lib/enterprise/core-v2/meeting-source-access");
            // The canonical reader excludes private linked meetings without
            // a personal relationship, even for tenant administrators.
            const ids=await visibleMeetingSourceIds(organizationId,userId);
            return {targetEntityType:"EnterpriseMeeting",targetEntityId:{in:ids}} satisfies Prisma.EnterpriseApprovalWhereInput;
          })().catch(()=>null):null,
          pendingTypes.has("EnterpriseSupplierReturnRequest")?(async()=>{
            const {requireSupplierReturnParticipantAccess,SUPPLIER_RETURN_TARGET}=await import("@/lib/enterprise/inventory/supplier-return-request-service");
            await requireSupplierReturnParticipantAccess(organizationId,userId,true);
            return {targetEntityType:SUPPLIER_RETURN_TARGET} satisfies Prisma.EnterpriseApprovalWhereInput;
          })().catch(()=>null):null,
          pendingTypes.has("EnterpriseInventoryReturnRecoveryAssessment")?(async()=>{
            const {requireRecoveryParticipantAccess,RECOVERY_ASSESSMENT_TARGET}=await import("@/lib/enterprise/inventory/custody-recovery-assessment");
            await requireRecoveryParticipantAccess(organizationId,userId,true);
            return {targetEntityType:RECOVERY_ASSESSMENT_TARGET} satisfies Prisma.EnterpriseApprovalWhereInput;
          })().catch(()=>null):null,
        ]);
        for(const entry of extra)if(entry)targetScopes.push(entry);
        const {specializedNotificationApprovalScopes}=await import("@/lib/notifications/specialized-approval-scope");
        targetScopes.push(...await specializedNotificationApprovalScopes(organizationId,userId));
      }
      const where:Prisma.EnterpriseApprovalWhereInput = { AND: [
        enterpriseApprovalVisibilityWhere(scope),
        { status: "PENDING", approverUserId: userId },
        ...(options.assignedWorkOnly ? [
          { requestedByUserId: { not: userId }, OR:targetScopes },
        ] : []),
      ] };
      const [count, rows] = await Promise.all([
        prisma.enterpriseApproval.count({ where }),
        prisma.enterpriseApproval.findMany({ where, select: { id: true, targetEntityType:true }, orderBy: [{ requestedAt: "asc" }, { id: "asc" }], skip, take: previewSize }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: workCoordinationDeepLink("APPROVAL", row.id),
        title: null,
        kind: "approval",
        ...(options.assignedWorkOnly?{targetEntityType:row.targetEntityType}:{}),
        dueAt: null,
      }));
      return { count, items };
    })() : null,
    includes("meeting") ? (async () => {
      const visibility = enterpriseMeetingVisibilityWhere(scope);
      const where = {
        ...visibility,
        status: { in: ["SCHEDULED", "IN_PROGRESS"] },
        startAt: { lte: new Date(now.getTime() + 86_400_000) },
        endAt: { gte: now },
      };
      const [count, rows] = await Promise.all([
        prisma.enterpriseMeeting.count({ where }),
        prisma.enterpriseMeeting.findMany({
          where, select: { id: true, title: true, startAt: true, status: true },
          orderBy: [{ startAt: "asc" }, { id: "asc" }], skip, take: previewSize,
        }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: workCoordinationDeepLink("MEETING", row.id),
        title: row.title, kind: "meeting", dueAt: row.startAt.toISOString(), inProgress: row.status === "IN_PROGRESS",
      }));
      return { count, items };
    })() : null,
    includes("invoice") ? (async () => {
      const where = { organizationId, status: "APPROVED", archivedAt: null };
      const [count, rows] = await Promise.all([
        prisma.enterpriseSalesInvoice.count({ where }),
        prisma.enterpriseSalesInvoice.findMany({
          where, select: { id: true, number: true, dueDate: true },
          orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { id: "asc" }], skip, take: previewSize,
        }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: `/enterprise-modules/FINANCE_RECEIVABLES?${new URLSearchParams({ invoiceId: row.id })}`,
        title: row.number, kind: "invoice", dueAt: row.dueDate?.toISOString() ?? null,
      }));
      return { count, items };
    })() : null,
    includes("payment") ? (async () => {
      const where = { organizationId, status: "APPROVED", financialAccountId: { not: null } };
      const [count, rows] = await Promise.all([
        prisma.enterprisePayment.count({ where }),
        prisma.enterprisePayment.findMany({
          where, select: { id: true, number: true }, orderBy: [{ paymentDate: "asc" }, { id: "asc" }], skip, take: previewSize,
        }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: `/enterprise-modules/FINANCE_PAYMENTS?${new URLSearchParams({ paymentId: row.id })}`,
        title: row.number, kind: "payment", dueAt: null,
      }));
      return { count, items };
    })() : null,
    includes("cash") ? (async () => {
      const where = {
        organizationId, cashierUserId: userId, status: "OPEN",
        ...(cashSites === null ? {} : { siteId: { in: cashSites } }),
        outgoingHandovers: { none: { status: "PENDING" } },
        incomingHandovers: { none: { status: "PENDING" } },
      };
      const [count, rows] = await Promise.all([
        prisma.enterpriseCashSession.count({ where }),
        prisma.enterpriseCashSession.findMany({
          where, select: { id: true, number: true }, orderBy: [{ openedAt: "asc" }, { id: "asc" }], skip, take: previewSize,
        }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: `/enterprise-modules/FINANCE_CASH?${new URLSearchParams({ cashSessionId: row.id })}`,
        title: row.number, kind: "cash", dueAt: null,
      }));
      return { count, items };
    })() : null,
    expiry && includes("expiry") ? (async () => {
      const warehouses = expiry.isolationEnabled ? await prisma.enterpriseWarehouse.findMany({
        where: { organizationId, siteId: { in: expiry.siteIds } }, select: { id: true },
      }) : null;
      const today = new Date(`${formatEnterpriseBusinessDate(now, timezone)}T00:00:00.000Z`);
      const horizon = new Date(today.getTime() + 31 * 86_400_000);
      const where = {
        organizationId, archivedAt: null, expiryDate: { lt: horizon },
        balances: { some: { organizationId, quantityOnHand: { gt: 0 } } },
        ...(warehouses ? { warehouseId: { in: warehouses.map(({ id }) => id) } } : {}),
      };
      const [count, rows] = await Promise.all([
        prisma.enterpriseStockLot.count({ where }),
        prisma.enterpriseStockLot.findMany({
          where, skip, take: previewSize, orderBy: [{ expiryDate: "asc" }, { id: "asc" }],
          select: { id: true, expiryDate: true, lotNumber: true, inventoryItem: { select: { catalogItem: { select: { name: true } } } } },
        }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: `/enterprise-modules/INVENTORY_LOGISTICS?${new URLSearchParams({ lotId: row.id })}`,
        title: `${row.inventoryItem.catalogItem.name} · ${row.lotNumber}`,
        kind: "expiry",
        dueAt: row.expiryDate ? enterpriseBusinessDateStart(lotExpiryDateKey(row.expiryDate), timezone).toISOString() : null,
      }));
      return { count, items };
    })() : null,
  ]);
  const visible = reads.flatMap((read) => read ?? []);
  const items = visible.flatMap((read) => read.items);
  items.sort((left, right) => (left.dueAt ?? "\uffff").localeCompare(right.dueAt ?? "\uffff"));
  const total = visible.reduce((sum, read) => sum + read.count, 0);
  return { total, items: items.slice(0, previewSize), kinds, selectedKind, page, pageCount: Math.max(1, Math.ceil(total / previewSize)) };
}
