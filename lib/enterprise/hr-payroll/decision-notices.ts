import type { Prisma } from "@prisma/client";
import { tellDecision } from "@/lib/enterprise/accounting/finance-notices";

type HrDecision = {
  organizationId: string;
  approvalId: string;
  targetEntityType: "EnterpriseLeaveRequest" | "EnterpriseTimesheet";
  targetEntityId: string;
  requestedByUserId: string;
  employeeId: string;
  actorUserId: string;
  kind: "refused" | "approved" | "cancelled";
};

/** Where the person concerned reads their own leave or day: their HR space, which asks for no right on the module. */
export const myHrRecordLink = (targetEntityType: HrDecision["targetEntityType"], id: string) =>
  `/enterprise-modules/my-hr?${targetEntityType === "EnterpriseLeaveRequest" ? "leave" : "report"}=${encodeURIComponent(id)}`;

/** The account of an employee, when HR linked one that is still active. */
export async function employeeAccount(tx: Prisma.TransactionClient, organizationId: string, employeeId: string) {
  const employee = await tx.enterpriseEmployee.findFirst({ where: { id: employeeId, organizationId }, select: { organizationMemberId: true } });
  if (!employee?.organizationMemberId) return null;
  const member = await tx.organizationMember.findFirst({ where: { id: employee.organizationMemberId, organizationId, status: "ACTIVE", removedAt: null }, select: { userId: true } });
  return member?.userId ?? null;
}

/** A leave or a day is decided for someone: that person is told, and whoever asked for them when it was another. */
export async function tellHrDecision(tx: Prisma.TransactionClient, decision: HrDecision) {
  const { requestedByUserId, employeeId, ...notice } = decision;
  const account = await employeeAccount(tx, decision.organizationId, employeeId);
  if (account) await tellDecision(tx, { ...notice, recipientUserId: account, personal: true, targetUrl: myHrRecordLink(decision.targetEntityType, decision.targetEntityId) });
  if (requestedByUserId !== account) await tellDecision(tx, { ...notice, recipientUserId: requestedByUserId });
}
