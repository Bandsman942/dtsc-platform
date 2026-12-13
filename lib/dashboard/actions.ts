import {
  enterpriseApprovalVisibilityWhere,
  enterpriseRequestVisibilityWhere,
  enterpriseTaskVisibilityWhere,
  getEnterpriseCoreV2Access,
} from "@/lib/enterprise/core-v2/access";
import { enterpriseModuleNotificationTarget } from "@/lib/notification-targets";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";
import { openRequestStatuses, openTaskStatuses } from "./metrics";

export const dashboardActionModules = { task: "TASKS_OPERATIONS", request: "INTERNAL_REQUESTS", approval: "VALIDATIONS" } as const;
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
  const access = (kind: DashboardActionKind) => (!selection.kind || selection.kind === kind) && allowed.has(dashboardActionModules[kind])
    ? getEnterpriseCoreV2Access({ session, organizationId, moduleCode: dashboardActionModules[kind], action: "read" })
    : null;
  const [tasks, requests, approvals] = await Promise.all([
    access("task"),
    access("request"),
    access("approval"),
  ]);
  const page = selection.kind ? selection.page : 1;
  const skip = (page - 1) * previewSize;
  const reads = await Promise.all([
    tasks ? (async () => {
      const where = { ...enterpriseTaskVisibilityWhere(scope), status: { in: openTaskStatuses }, assignedToUserId: userId };
      const [count, rows] = await Promise.all([
        prisma.enterpriseTask.count({ where }),
        prisma.enterpriseTask.findMany({ where, select: { id: true, title: true, dueAt: true, priority: true }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }], skip, take: previewSize }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: enterpriseModuleNotificationTarget("TASKS_OPERATIONS", row.id),
        title: row.title,
        kind: "task",
        dueAt: row.dueAt?.toISOString() ?? null,
        priority: row.priority,
      }));
      return { count, items };
    })() : null,
    requests ? (async () => {
      const where = { ...enterpriseRequestVisibilityWhere(scope), status: { in: openRequestStatuses }, assignedToUserId: userId };
      const [count, rows] = await Promise.all([
        prisma.enterpriseRequest.count({ where }),
        prisma.enterpriseRequest.findMany({ where, select: { id: true, title: true, dueAt: true, priority: true }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }], skip, take: previewSize }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: enterpriseModuleNotificationTarget("INTERNAL_REQUESTS", row.id),
        title: row.title,
        kind: "request",
        dueAt: row.dueAt?.toISOString() ?? null,
        priority: row.priority,
      }));
      return { count, items };
    })() : null,
    approvals ? (async () => {
      const where = { ...enterpriseApprovalVisibilityWhere(scope), status: "PENDING", approverUserId: userId };
      const [count, rows] = await Promise.all([
        prisma.enterpriseApproval.count({ where }),
        prisma.enterpriseApproval.findMany({ where, select: { id: true }, orderBy: [{ requestedAt: "asc" }, { id: "asc" }], skip, take: previewSize }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: enterpriseModuleNotificationTarget("VALIDATIONS", row.id),
        title: null,
        kind: "approval",
        dueAt: null,
      }));
      return { count, items };
    })() : null,
  ]);
  const visible = reads.flatMap((read) => read ?? []);
  const items = visible.flatMap((read) => read.items);
  items.sort((left, right) => (left.dueAt ?? "\uffff").localeCompare(right.dueAt ?? "\uffff"));
  const total = visible.reduce((sum, read) => sum + read.count, 0);
  return { total, items: items.slice(0, previewSize), page, pageCount: Math.max(1, Math.ceil(total / previewSize)) };
}
