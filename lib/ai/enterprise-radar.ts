import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { AiToolRuntimeContext } from "@/lib/ai/tools/types";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { retailFinanceReadSiteScope, retailInventoryVisibleSites } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";
import { enterpriseTaskVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { enterpriseBudgetVisibilityWhere, getEnterpriseFinanceAccess } from "@/lib/enterprise/finance/access";
import { getBudgetRegisterPositions } from "@/lib/enterprise/finance/commitments";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { radarEnabled } from "@/lib/enterprise-ai/radar-settings";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";

export const enterpriseRadarRuleSchema = z.object({
  rule: z.enum(["CASH_PENDING_QUALIFICATION", "OVERDUE_RECEIVABLES", "OVERDUE_TASKS", "BUDGET_NEGATIVE_AVAILABLE", "STOCK_PHYSICAL_LOW"]),
  limit: z.number().int().min(1).max(25).default(12),
}).strict();

const moduleByRule = {
  CASH_PENDING_QUALIFICATION: "FINANCE_CASH",
  OVERDUE_RECEIVABLES: "FINANCE_RECEIVABLES",
  OVERDUE_TASKS: "TASKS_OPERATIONS",
  BUDGET_NEGATIVE_AVAILABLE: "FINANCE_BUDGETS",
  STOCK_PHYSICAL_LOW: "INVENTORY_LOGISTICS",
} as const;

/**
 * On-demand only. Consent is read from the existing tenant settings, never
 * accepted from tool arguments. No agent registration, scheduling or writes
 * to business records.
 */
export async function readEnterpriseRadar(input: {
  context: AiToolRuntimeContext;
  args: unknown;
}) {
  const { context } = input;
  const organizationId = context.session.activeOrganizationId;
  if (!organizationId || context.session.activeContext !== "ORGANIZATION"
      || context.session.userId !== context.userId
      || (context.organizationId && context.organizationId !== organizationId)) {
    throw new EnterpriseDomainError("ORGANIZATION_CONTEXT_REQUIRED", 403);
  }
  if (context.dataClassifications?.includes("SECRET")) throw new EnterpriseDomainError("RADAR_SENSITIVE_DATA_DENIED", 403);
  const args = enterpriseRadarRuleSchema.parse(input.args);
  const aiAccess = await getEnterpriseAiAccess(context.session, organizationId, "read");
  if (!aiAccess?.canUseReadTools) throw new EnterpriseDomainError("RADAR_AI_ACCESS_DENIED", 403);
  const access = await resolveEnterpriseModuleAccess({
    organizationId, userId: context.userId, moduleCode: moduleByRule[args.rule], action: "read",
  });
  if (!access.allowed) throw new EnterpriseDomainError("RADAR_MODULE_ACCESS_DENIED", 403);
  // These two modules have object-level visibility in addition to module access.
  const taskAccess = args.rule === "OVERDUE_TASKS"
    ? await getEnterpriseCoreV2Access({ session: context.session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "read" }) : null;
  const budgetAccess = args.rule === "BUDGET_NEGATIVE_AVAILABLE"
    ? await getEnterpriseFinanceAccess({ session: context.session, organizationId, moduleCode: "FINANCE_BUDGETS", action: "read" }) : null;
  if ((args.rule === "OVERDUE_TASKS" && !taskAccess) || (args.rule === "BUDGET_NEGATIVE_AVAILABLE" && !budgetAccess)) {
    throw new EnterpriseDomainError("RADAR_OBJECT_ACCESS_DENIED", 403);
  }
  const asOf = new Date();
  return prisma.$transaction(async tx => {
    const settings = await tx.enterpriseAiSetting.findUnique({ where: { organizationId }, select: { enabled: true, allowReadTools: true, settingsJson: true } });
    if (!settings?.enabled || !settings.allowReadTools || !radarEnabled(settings.settingsJson)) throw new EnterpriseDomainError("RADAR_OPT_IN_REQUIRED", 403);
    if (args.rule === "STOCK_PHYSICAL_LOW") {
      const scope = await retailInventoryVisibleSites(organizationId, context.userId, tx);
      // A company-wide replenishment threshold is not evidence of a stock
      // shortage at a particular shop. Do not widen a scoped user's access.
      if (scope.isolationEnabled) throw new EnterpriseDomainError("RADAR_STOCK_SITE_THRESHOLD_UNAVAILABLE", 403);
      // Same physical on-hand basis as inventory/route.ts lowStock, not
      // sellable/FEFO availability. Include items with no balance rows.
      const rows = await tx.$queryRaw<Array<{
        id: string; code: string; name: string; unitCode: string; onHand: Prisma.Decimal; minimum: Prisma.Decimal; total: bigint;
      }>>(Prisma.sql`
        WITH balances AS (
          SELECT b."inventoryItemId", SUM(b."quantityOnHand") AS on_hand
          FROM "EnterpriseInventoryBalance" b
          JOIN "EnterpriseWarehouse" w ON w.id=b."warehouseId" AND w."organizationId"=b."organizationId"
          WHERE b."organizationId"=${organizationId}
          GROUP BY b."inventoryItemId"
        )
        SELECT i.id, c.code, c.name, u.code AS "unitCode", COALESCE(b.on_hand,0) AS "onHand",
          i."minimumQuantity" AS minimum, COUNT(*) OVER () AS total
        FROM "EnterpriseInventoryItem" i
        JOIN "EnterpriseCatalogItem" c ON c.id=i."catalogItemId" AND c."organizationId"=i."organizationId"
        JOIN "EnterpriseUnitOfMeasure" u ON u.id=c."unitOfMeasureId" AND u."organizationId"=c."organizationId"
        LEFT JOIN balances b ON b."inventoryItemId"=i.id
        WHERE i."organizationId"=${organizationId} AND i."archivedAt" IS NULL AND i.status='ACTIVE'
          AND i."minimumQuantity" IS NOT NULL AND COALESCE(b.on_hand,0)<=i."minimumQuantity"
        ORDER BY c.name ASC,i.id ASC LIMIT ${args.limit}
      `);
      const total = Number(rows[0]?.total ?? 0);
      return {
        rule: args.rule, asOf: asOf.toISOString(), total, truncated: total > rows.length,
        scope: "ORGANIZATION", source: "EnterpriseInventoryItem/EnterpriseInventoryBalance",
        timeBasis: "CURRENT_PHYSICAL_REPLENISHMENT_THRESHOLD",
        items: rows.map(row => ({ reference: row.id, catalogCode: row.code, title: row.name, unitCode: row.unitCode,
          quantityOnHand: row.onHand.toFixed(), minimumQuantity: row.minimum.toFixed() })),
        businessRecordsChanged: false as const,
      };
    }
    if (args.rule === "OVERDUE_TASKS") {
      const member = await tx.organizationMember.findFirst({ where: { organizationId, userId: context.userId, status: "ACTIVE", removedAt: null }, select: { id: true } });
      if (!member || !taskAccess) throw new EnterpriseDomainError("RADAR_OBJECT_ACCESS_DENIED", 403);
      const where: Prisma.EnterpriseTaskWhereInput = {
        AND: [enterpriseTaskVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: taskAccess.canSeeAll }),
          { dueAt: { lt: asOf }, status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] } }],
      };
      const [total, rows] = await Promise.all([
        tx.enterpriseTask.count({ where }),
        tx.enterpriseTask.findMany({ where, orderBy: [{ dueAt: "asc" }, { id: "asc" }], take: args.limit,
          select: { id: true, title: true, priority: true, status: true, dueAt: true } }),
      ]);
      return {
        rule: args.rule, asOf: asOf.toISOString(), total, truncated: total > rows.length,
        scope: taskAccess.canSeeAll ? "ORGANIZATION" : "OWN_OR_ASSIGNED",
        source: "EnterpriseTask", timeBasis: "CURRENT_OVERDUE_OPEN_TASKS",
        items: rows.map(row => ({ reference: row.id, title: row.title, priority: row.priority, status: row.status, dueAt: row.dueAt?.toISOString() ?? null })),
        businessRecordsChanged: false as const,
      };
    }
    if (args.rule === "BUDGET_NEGATIVE_AVAILABLE") {
      if (!budgetAccess) throw new EnterpriseDomainError("RADAR_OBJECT_ACCESS_DENIED", 403);
      // No certified shop-level budget projection exists: fail closed rather
      // than attribute enterprise commitments/expenses to the user's shop.
      const sites = await retailFinanceReadSiteScope(organizationId, context.userId, "VIEW_SALES", tx);
      if (sites !== null) throw new EnterpriseDomainError("RADAR_BUDGET_SITE_SCOPE_UNAVAILABLE", 403);
      const visibility = enterpriseBudgetVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: budgetAccess.canSeeAll });
      const where: Prisma.EnterpriseBudgetWhereInput = {
        AND: [visibility, { status: "ACTIVE", periodStart: { lte: asOf }, periodEnd: { gte: asOf } }],
      };
      const items: Array<{ reference: string; currencyCode: string; scenarioCode: string; versionNumber: number; planned: string; committedRemaining: string; actual: string; available: string }> = [];
      let total = 0;
      let scanned = 0;
      let after: string | undefined;
      // Scan all eligible budgets in bounded batches, using the exact same
      // per-line positions as the canonical budget register; never sum versions.
      while (true) {
        const budgets: Array<{ id: string; reference: string; currency: string; scenarioCode: string; versionNumber: number }> = await tx.enterpriseBudget.findMany({
          where: { AND: [where, ...(after ? [{ id: { gt: after } }] : [])] },
          orderBy: { id: "asc" }, take: 50,
          select: { id: true, reference: true, currency: true, scenarioCode: true, versionNumber: true },
        });
        if (!budgets.length) break;
        scanned += budgets.length;
        const positions = await getBudgetRegisterPositions(tx, organizationId, budgets.map(budget => budget.id));
        for (const budget of budgets) {
          const position = positions.get(budget.id);
          if (!position || !position.available.isNegative()) continue;
          total++;
          if (items.length < args.limit) items.push({
            reference: budget.reference, currencyCode: budget.currency, scenarioCode: budget.scenarioCode, versionNumber: budget.versionNumber,
            planned: position.planned.toFixed(), committedRemaining: position.committedRemaining.toFixed(), actual: position.actual.toFixed(), available: position.available.toFixed(),
          });
        }
        if (budgets.length < 50) break;
        after = budgets[budgets.length - 1].id;
      }
      return {
        rule: args.rule, asOf: asOf.toISOString(), total, scanned, truncated: total > items.length,
        scope: budgetAccess.canSeeAll ? "ORGANIZATION" : "OWN_BUDGETS",
        source: "CANONICAL_BUDGET_REGISTER_POSITIONS", timeBasis: "CURRENT_ACTIVE_BUDGET_PERIOD",
        items, businessRecordsChanged: false as const,
      };
    }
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
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15_000 });
}
