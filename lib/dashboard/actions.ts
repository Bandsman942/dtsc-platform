import {
  enterpriseApprovalVisibilityWhere,
  enterpriseRequestVisibilityWhere,
  enterpriseTaskVisibilityWhere,
  getEnterpriseCoreV2Access,
} from "@/lib/enterprise/core-v2/access";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";
import { openRequestStatuses, openTaskStatuses } from "./metrics";

export const dashboardActionModules = {
  task: "TASKS_OPERATIONS", request: "INTERNAL_REQUESTS", approval: "VALIDATIONS",
  invoice: "FINANCE_RECEIVABLES", payment: "FINANCE_PAYMENTS", cash: "FINANCE_CASH",
} as const;
export type DashboardActionKind = keyof typeof dashboardActionModules;

export type DashboardAction = {
  href: string;
  title: string | null;
  kind: DashboardActionKind;
  dueAt: string | null;
  priority?: string;
};

const previewSize = 12;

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
) {
  const allowed = new Set(enabled);
  const userId = session.userId;
  const scope = { organizationId, userId, canSeeAll: false };
  const access = (kind: DashboardActionKind) => allowed.has(dashboardActionModules[kind])
    ? getEnterpriseCoreV2Access({ session, organizationId, moduleCode: dashboardActionModules[kind], action: "read" })
    : null;
  const financeAccess = (kind: "invoice" | "payment" | "cash") => allowed.has(dashboardActionModules[kind])
    ? resolveEnterpriseModuleCapabilities({ userId, organizationId, moduleCode: dashboardActionModules[kind] })
    : null;
  const [tasks, requests, approvals, invoice, payment, cash] = await Promise.all([
    access("task"),
    access("request"),
    access("approval"),
    financeAccess("invoice"),
    financeAccess("payment"),
    financeAccess("cash"),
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
    task: Boolean(tasks),
    request: Boolean(requests),
    approval: Boolean(approvals),
    invoice: Boolean(canIssueInvoice && invoiceSites === null),
    payment: Boolean(canConfirmPayment && paymentSites === null),
    cash: Boolean(canCloseCash && (cashSites === null || cashSites.length > 0)),
  };
  const kinds = (Object.keys(permitted) as DashboardActionKind[]).filter((kind) => permitted[kind]);
  const selectedKind = selection.kind && permitted[selection.kind] ? selection.kind : undefined;
  const includes = (kind: DashboardActionKind) => permitted[kind] && (!selectedKind || selectedKind === kind);
  const page = selectedKind ? selection.page : 1;
  const skip = (page - 1) * previewSize;
  const reads = await Promise.all([
    includes("task") ? (async () => {
      const where = { ...enterpriseTaskVisibilityWhere(scope), status: { in: openTaskStatuses }, assignedToUserId: userId };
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
      const where = { ...enterpriseRequestVisibilityWhere(scope), status: { in: openRequestStatuses }, assignedToUserId: userId };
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
      const where = { ...enterpriseApprovalVisibilityWhere(scope), status: "PENDING", approverUserId: userId };
      const [count, rows] = await Promise.all([
        prisma.enterpriseApproval.count({ where }),
        prisma.enterpriseApproval.findMany({ where, select: { id: true }, orderBy: [{ requestedAt: "asc" }, { id: "asc" }], skip, take: previewSize }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: workCoordinationDeepLink("APPROVAL", row.id),
        title: null,
        kind: "approval",
        dueAt: null,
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
  ]);
  const visible = reads.flatMap((read) => read ?? []);
  const items = visible.flatMap((read) => read.items);
  items.sort((left, right) => (left.dueAt ?? "\uffff").localeCompare(right.dueAt ?? "\uffff"));
  const total = visible.reduce((sum, read) => sum + read.count, 0);
  return { total, items: items.slice(0, previewSize), kinds, selectedKind, page, pageCount: Math.max(1, Math.ceil(total / previewSize)) };
}
