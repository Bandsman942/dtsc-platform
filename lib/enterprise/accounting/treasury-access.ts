import type { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { financeTargetsToDecide } from "@/lib/enterprise/accounting/finance-list-context";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";

/**
 * Whose money a person sees (#1392). `null`: every account of the company. The owner and the enterprise administrators
 * always get `null`, even when they are also posted to a shop. Anyone else posted to shops gets the accounts of those
 * shops: an account without a shop, such as a central bank, belongs to the company.
 */
export const treasurySites = (organizationId: string, userId: string, capability: "CLOSE_CASH" | "OPEN_CASH" | "COLLECT_PAYMENT" = "CLOSE_CASH") => retailFinanceReadSiteScope(organizationId, userId, capability);

const accountIn = (sites: string[] | null): Prisma.EnterpriseFinancialAccountWhereInput => sites === null ? {} : { siteId: { in: sites } };

export async function visibleFinancialAccounts(organizationId: string, userId: string): Promise<Prisma.EnterpriseFinancialAccountWhereInput> {
  return { organizationId, ...accountIn(await treasurySites(organizationId, userId)) };
}

/** What hangs on one account: its movements, its statements. */
export async function visibleAccountRecords(organizationId: string, userId: string): Promise<{ organizationId: string; financialAccount?: Prisma.EnterpriseFinancialAccountWhereInput }> {
  const sites = await treasurySites(organizationId, userId);
  return sites === null ? { organizationId } : { organizationId, financialAccount: accountIn(sites) };
}

/** The accounts of this person, or `null` when they are all theirs. */
export async function visibleFinancialAccountIds(organizationId: string, userId: string, capability?: Parameters<typeof treasurySites>[2]): Promise<string[] | null> {
  const sites = await treasurySites(organizationId, userId, capability);
  if (sites === null) return null;
  // An archived account keeps its history readable.
  return (await prisma.enterpriseFinancialAccount.findMany({ where: { organizationId, ...accountIn(sites) }, select: { id: true } })).map((account) => account.id);
}

/** A transfer has two ends: it is read from either one. The person who prepared it or must decide it keeps it too. */
export async function visibleTransfers(organizationId: string, userId: string): Promise<Prisma.EnterpriseAccountTransferWhereInput> {
  const ids = await visibleFinancialAccountIds(organizationId, userId);
  if (ids === null) return { organizationId };
  const toDecide = await financeTargetsToDecide(organizationId, userId, "EnterpriseAccountTransfer");
  return { organizationId, OR: [{ sourceFinancialAccountId: { in: ids } }, { targetFinancialAccountId: { in: ids } }, { initiatedByUserId: userId }, { approvedByUserId: userId }, { id: { in: toDecide } }] };
}

export async function visibleFundingOperations(organizationId: string, userId: string): Promise<Prisma.EnterpriseFundingOperationWhereInput> {
  const sites = await treasurySites(organizationId, userId);
  if (sites === null) return { organizationId };
  const toDecide = await financeTargetsToDecide(organizationId, userId, "EnterpriseFundingOperation");
  return { organizationId, OR: [{ financialAccount: accountIn(sites) }, { initiatedByUserId: userId }, { approvedByUserId: userId }, { id: { in: toDecide } }] };
}

/** Out of sight is out of reach: money never moves through an account this person does not hold. */
export async function assertFinancialAccounts(organizationId: string, userId: string, accountIds: Array<string | null | undefined>, capability?: Parameters<typeof treasurySites>[2]) {
  const wanted = [...new Set(accountIds.filter((id): id is string => Boolean(id)))];
  if (!wanted.length) return;
  const visible = await visibleFinancialAccountIds(organizationId, userId, capability);
  if (visible !== null && wanted.some((id) => !visible.includes(id))) throw new EnterpriseAccountingError("TREASURY_ACCOUNT_NOT_FOUND", 404);
}

export async function assertTransferAccounts(organizationId: string, userId: string, transferId: string) {
  const transfer = await prisma.enterpriseAccountTransfer.findFirst({ where: { id: transferId, organizationId }, select: { sourceFinancialAccountId: true, targetFinancialAccountId: true } });
  if (!transfer) throw new EnterpriseAccountingError("TRANSFER_NOT_FOUND", 404);
  await assertFinancialAccounts(organizationId, userId, [transfer.sourceFinancialAccountId, transfer.targetFinancialAccountId]);
}

export async function assertFundingAccount(organizationId: string, userId: string, fundingOperationId: string) {
  const funding = await prisma.enterpriseFundingOperation.findFirst({ where: { id: fundingOperationId, organizationId }, select: { financialAccountId: true } });
  if (!funding) throw new EnterpriseAccountingError("FUNDING_OPERATION_NOT_FOUND", 404);
  await assertFinancialAccounts(organizationId, userId, [funding.financialAccountId]);
}

/** A person posted to shops opens or moves an account in those shops only: without a shop, it would leave their sight. */
export async function assertAccountSite(organizationId: string, userId: string, siteId: string | null | undefined) {
  const sites = await treasurySites(organizationId, userId);
  if (sites !== null && (!siteId || !sites.includes(siteId))) throw new EnterpriseAccountingError("TREASURY_ACCOUNT_SITE_REQUIRED", 403);
}
