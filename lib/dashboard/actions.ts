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

export type DashboardAction = {
  href: string;
  title: string | null;
  kind: "task" | "request" | "approval";
  dueAt: string | null;
};

const previewSize = 12;

export async function getDashboardActions(session: SessionPayload, organizationId: string, enabled: string[]) {
  const allowed = new Set(enabled);
  const userId = session.userId;
  const scope = { organizationId, userId, canSeeAll: false };
  const access = (moduleCode: string) => allowed.has(moduleCode)
    ? getEnterpriseCoreV2Access({ session, organizationId, moduleCode, action: "read" })
    : null;
  const [tasks, requests, approvals] = await Promise.all([
    access("TASKS_OPERATIONS"),
    access("INTERNAL_REQUESTS"),
    access("VALIDATIONS"),
  ]);
  const reads = await Promise.all([
    tasks ? (async () => {
      const where = { ...enterpriseTaskVisibilityWhere(scope), status: { in: openTaskStatuses }, assignedToUserId: userId };
      const [count, rows] = await Promise.all([
        prisma.enterpriseTask.count({ where }),
        prisma.enterpriseTask.findMany({ where, select: { id: true, title: true, dueAt: true }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }], take: previewSize }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: enterpriseModuleNotificationTarget("TASKS_OPERATIONS", row.id),
        title: row.title,
        kind: "task",
        dueAt: row.dueAt?.toISOString() ?? null,
      }));
      return { count, items };
    })() : null,
    requests ? (async () => {
      const where = { ...enterpriseRequestVisibilityWhere(scope), status: { in: openRequestStatuses }, assignedToUserId: userId };
      const [count, rows] = await Promise.all([
        prisma.enterpriseRequest.count({ where }),
        prisma.enterpriseRequest.findMany({ where, select: { id: true, title: true, dueAt: true }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }], take: previewSize }),
      ]);
      const items: DashboardAction[] = rows.map((row) => ({
        href: enterpriseModuleNotificationTarget("INTERNAL_REQUESTS", row.id),
        title: row.title,
        kind: "request",
        dueAt: row.dueAt?.toISOString() ?? null,
      }));
      return { count, items };
    })() : null,
    approvals ? (async () => {
      const where = { ...enterpriseApprovalVisibilityWhere(scope), status: "PENDING", approverUserId: userId };
      const [count, rows] = await Promise.all([
        prisma.enterpriseApproval.count({ where }),
        prisma.enterpriseApproval.findMany({ where, select: { id: true }, orderBy: [{ requestedAt: "asc" }, { id: "asc" }], take: previewSize }),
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
  return {
    total: visible.reduce((sum, read) => sum + read.count, 0),
    items: items.slice(0, previewSize),
  };
}
