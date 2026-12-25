import type { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { financeTargetsToDecide } from "@/lib/enterprise/accounting/finance-list-context";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";

/** The shops whose accounts this person may reconcile, as their cash sessions already apply them. `null`: every shop. */
export const reconciliationSites = (organizationId: string, userId: string) => retailFinanceReadSiteScope(organizationId, userId, "CLOSE_CASH");

const accountOf = (sites: string[]) => ({ siteId: { in: sites } });

/**
 * The reconciliations this person may read: every one for the company, or those of the accounts of their shops. Two of
 * them stay open whatever the shop: the one they prepared, and the one whose decision was given to them.
 */
export async function visibleReconciliations(organizationId: string, userId: string): Promise<Prisma.EnterpriseReconciliationSessionWhereInput> {
  const sites = await reconciliationSites(organizationId, userId);
  if (sites === null) return { organizationId };
  const toDecide = await financeTargetsToDecide(organizationId, userId, "EnterpriseReconciliationSession");
  return { organizationId, OR: [{ financialAccount: accountOf(sites) }, { preparedByUserId: userId }, { approvedByUserId: userId }, { id: { in: toDecide } }] };
}

/** Out of sight is out of reach: a record of another shop answers as if it did not exist. */
export async function assertReconciliationVisible(organizationId: string, userId: string, sessionId: string) {
  const visible = await visibleReconciliations(organizationId, userId);
  const session = await prisma.enterpriseReconciliationSession.findFirst({ where: { AND: [visible, { id: sessionId }] }, select: { id: true } });
  if (!session) throw new EnterpriseAccountingError("RECONCILIATION_SESSION_NOT_FOUND", 404);
}

/** The accounts a person may start from: those of their shops, and the one of a reconciliation they can already open. */
export async function reconcilableAccounts(organizationId: string, userId: string): Promise<Prisma.EnterpriseFinancialAccountWhereInput> {
  const sites = await reconciliationSites(organizationId, userId);
  if (sites === null) return { organizationId };
  return { organizationId, OR: [accountOf(sites), { reconciliationSessions: { some: { preparedByUserId: userId, status: { in: ["DRAFT", "IN_PROGRESS"] } } } }] };
}

export async function assertReconciliationAccount(organizationId: string, userId: string, financialAccountId: string) {
  const sites = await reconciliationSites(organizationId, userId);
  if (sites === null) return;
  const account = await prisma.enterpriseFinancialAccount.findFirst({ where: { organizationId, id: financialAccountId, ...accountOf(sites) }, select: { id: true } });
  if (!account) throw new EnterpriseAccountingError("RECONCILIATION_ACCOUNT_INVALID", 404);
}

/** A statement can be reconciled once it is fully read, and once only. */
export const LIVE_RECONCILIATION_STATUSES = ["DRAFT", "IN_PROGRESS", "PENDING_VALIDATION", "COMPLETED"];
