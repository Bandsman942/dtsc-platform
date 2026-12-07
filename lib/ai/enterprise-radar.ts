import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { AiToolRuntimeContext } from "@/lib/ai/tools/types";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";

export const enterpriseRadarRuleSchema = z.object({
  rule: z.enum(["CASH_PENDING_QUALIFICATION", "OVERDUE_RECEIVABLES"]),
  limit: z.number().int().min(1).max(25).default(12),
}).strict();

const moduleByRule = {
  CASH_PENDING_QUALIFICATION: "FINANCE_CASH",
  OVERDUE_RECEIVABLES: "FINANCE_RECEIVABLES",
} as const;

/**
 * Internal candidate only. No tool registration, scheduler, notification or
 * mutation. A future authenticated server caller must independently obtain
 * the user's stored Radar opt-in; never derive this flag from model arguments.
 * Until that caller is implemented this reader is deliberately not exposed.
 */
export async function readEnterpriseRadar(input: {
  context: AiToolRuntimeContext;
  serverVerifiedOptIn: boolean;
  args: unknown;
}) {
  if (input.serverVerifiedOptIn !== true) throw new Error("RADAR_OPT_IN_REQUIRED");
  const { context } = input;
  const organizationId = context.session.activeOrganizationId;
  if (!organizationId || context.session.activeContext !== "ORGANIZATION"
      || context.session.userId !== context.userId
      || (context.organizationId && context.organizationId !== organizationId)) {
    throw new Error("ORGANIZATION_CONTEXT_REQUIRED");
  }
  if (context.dataClassifications?.includes("SECRET")) throw new Error("RADAR_SENSITIVE_DATA_DENIED");
  const args = enterpriseRadarRuleSchema.parse(input.args);
  const access = await resolveEnterpriseModuleAccess({
    organizationId, userId: context.userId, moduleCode: moduleByRule[args.rule], action: "read",
  });
  if (!access.allowed) throw new Error("RADAR_MODULE_ACCESS_DENIED");
  const asOf = new Date();
  return prisma.$transaction(async tx => {
    if (args.rule === "CASH_PENDING_QUALIFICATION") {
      const sites = await retailFinanceReadSiteScope(organizationId, context.userId, "CLOSE_CASH", tx);
      const where: Prisma.EnterpriseCashDiscrepancyWhereInput = {
        organizationId, status: "PENDING_QUALIFICATION", amount: { not: 0 },
        cashSession: { organizationId, status: "CLOSED", ...(sites === null ? {} : { siteId: { in: sites } }) },
      };
      const [total, rows] = await Promise.all([
        tx.enterpriseCashDiscrepancy.count({ where }),
        tx.enterpriseCashDiscrepancy.findMany({
          where, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: args.limit,
          select: { amount: true, status: true, createdAt: true, cashSession: {
            select: { number: true, financialAccount: { select: { currencyCode: true } } },
          } },
        }),
      ]);
      return {
        rule: args.rule, asOf: asOf.toISOString(), total, truncated: total > rows.length,
        scope: sites === null ? "ORGANIZATION" : "AUTHORIZED_SITES",
        source: "EnterpriseCashDiscrepancy", timeBasis: "CURRENT_UNRESOLVED",
        // This rule deliberately does not treat a variance as a posted loss.
        items: rows.map(row => ({
          reference: row.cashSession.number, status: row.status,
          amount: row.amount.abs().toFixed(), direction: row.amount.isNegative() ? "SHORTAGE" : "SURPLUS",
          currencyCode: row.cashSession.financialAccount.currencyCode, createdAt: row.createdAt.toISOString(),
        })),
        businessRecordsChanged: false as const,
      };
    }

    const sites = await retailFinanceReadSiteScope(organizationId, context.userId, "VIEW_SALES", tx);
    const where: Prisma.EnterpriseReceivableWhereInput = {
      organizationId, status: "OPEN", outstandingAmount: { gt: 0 }, dueDate: { lt: asOf },
      ...(sites === null ? {} : { salesInvoice: { retailCheckout: { is: { siteId: { in: sites } } } } }),
    };
    const [groups, rows] = await Promise.all([
      tx.enterpriseReceivable.groupBy({ where, by: ["currencyCode"], _sum: { outstandingAmount: true }, _count: { _all: true }, orderBy: { currencyCode: "asc" } }),
      tx.enterpriseReceivable.findMany({
        where, orderBy: [{ dueDate: "asc" }, { id: "asc" }], take: args.limit,
        select: { outstandingAmount: true, dueDate: true, currencyCode: true, salesInvoice: { select: { number: true } } },
      }),
    ]);
    const total = groups.reduce((sum, group) => sum + group._count._all, 0);
    return {
      rule: args.rule, asOf: asOf.toISOString(), total, truncated: total > rows.length,
      scope: sites === null ? "ORGANIZATION" : "AUTHORIZED_CHECKOUT_SITES_ONLY",
      source: "EnterpriseReceivable", timeBasis: "CURRENT_OVERDUE_OPEN_BALANCE",
      totalsByCurrency: groups.map(group => ({ currencyCode: group.currencyCode, amount: group._sum.outstandingAmount?.toFixed() ?? null, count: group._count._all })),
      items: rows.map(row => ({ reference: row.salesInvoice.number, amount: row.outstandingAmount.toFixed(), currencyCode: row.currencyCode, dueDate: row.dueDate?.toISOString() ?? null })),
      businessRecordsChanged: false as const,
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
