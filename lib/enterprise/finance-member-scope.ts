import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** The company administrators see everything, always: no setting can take it from them. */
export const FINANCE_OWNER_ROLES = ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"];

type ScopeReader = Pick<Prisma.TransactionClient, "enterpriseFinanceMemberScope">;

/**
 * What the owner chose for this person (#1392). `chosen: false`: no choice was saved in this company yet, and the access
 * of before stays. From the first choice on, whoever is not named has not been authorized.
 */
export async function financeMemberDecision(organizationId: string, userId: string, database: ScopeReader = prisma): Promise<{ chosen: boolean; global: boolean }> {
  const own = await database.enterpriseFinanceMemberScope.findUnique({ where: { organizationId_userId: { organizationId, userId } }, select: { scope: true } });
  if (own) return { chosen: true, global: own.scope === "GLOBAL" };
  return { chosen: Boolean(await database.enterpriseFinanceMemberScope.findFirst({ where: { organizationId }, select: { id: true } })), global: false };
}
