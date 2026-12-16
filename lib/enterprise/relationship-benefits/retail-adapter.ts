import { Prisma } from "@prisma/client";
import { canUseModule } from "@/lib/billing/entitlements";
import { resolveEnterpriseIdentityRelationshipAccess } from "@/lib/enterprise/identity-links/access";
import {
  automaticRetailEffectSupported,
  calculateRetailRelationshipDiscount,
  countRelationshipBenefitUsages,
  evaluateRelationshipBenefitSnapshot,
  evaluateRelationshipBenefit,
  findActiveRelationshipsForBusinessParty,
  type RelationshipBenefitExecutionContext,
} from "@/lib/enterprise/relationship-benefits/enforcement";
import { normalizeEnterpriseModuleCode } from "@/lib/enterprise/module-registry";
import type {
  PricingDecision,
  RetailRelationshipBenefitPricingAdjustment,
} from "@/lib/enterprise/retail/commercial-engine";
import { prisma } from "@/lib/prisma";

export type RetailRelationshipBenefitEffect = {
  benefitId: string;
  benefitCode: string;
  benefitNameFr: string;
  benefitNameEn: string;
  identityLinkId: string;
  userId: string;
  amount: Prisma.Decimal;
  eligibleAmount: Prisma.Decimal;
  currencyCode: string;
  stackable: boolean;
  context: RelationshipBenefitExecutionContext;
};

export type RetailRelationshipBenefitResolution = {
  adjustment: RetailRelationshipBenefitPricingAdjustment | null;
  effects: RetailRelationshipBenefitEffect[];
};

export type RetailRelationshipLoyaltyEffect = {
  benefitId: string;
  identityLinkId: string;
  userId: string;
  programId: string;
  pointsPerCurrencyUnit: Prisma.Decimal;
  currencyCode: string;
  context: RelationshipBenefitExecutionContext;
};

export type RetailRelationshipCashbackEffect = {
  benefitId: string;
  identityLinkId: string;
  userId: string;
  percentage: Prisma.Decimal;
  eligibleAmount: Prisma.Decimal;
  eligibleCatalogItemIds: string[];
  currencyCode: string;
  context: RelationshipBenefitExecutionContext;
};

export async function resolveRetailRelationshipCashbackEffects(args: {
  organizationId: string;
  customerBusinessPartyId: string | null | undefined;
  currencyCode: string;
  siteId?: string | null;
  channelCode?: string | null;
  soldAt?: Date | null;
  decisions: PricingDecision[];
}): Promise<RetailRelationshipCashbackEffect[]> {
  if (!args.customerBusinessPartyId || !args.decisions.length) return [];
  const [benefitsPermission, retailPermission] = await Promise.all([
    canUseModule(args.organizationId, "RELATIONSHIP_BENEFITS"),
    canUseModule(args.organizationId, "RETAIL_POS"),
  ]);
  if (!benefitsPermission.allowed || !retailPermission.allowed) return [];
  const links = (await findActiveRelationshipsForBusinessParty({
    organizationId: args.organizationId, businessPartyId: args.customerBusinessPartyId,
  })).filter((link): link is typeof link & { userId: string } => Boolean(link.userId));
  if (!links.length) return [];
  const authorizedLinks = (await Promise.all(links.map(async (link) => ({
    link,
    access: await resolveEnterpriseIdentityRelationshipAccess({
      userId: link.userId, organizationId: args.organizationId, identityLinkId: link.id,
    }),
  })))).filter(({ access }) => access.allowed && access.capabilities.includes("ENTERPRISE_BENEFITS")).map(({ link }) => link);
  if (!authorizedLinks.length) return [];
  const now = args.soldAt || new Date();
  const benefits = await prisma.enterpriseRelationshipBenefit.findMany({
    where: {
      organizationId: args.organizationId, benefitType: "CASHBACK", targetModuleCode: "RETAIL_POS",
      valueType: "PERCENT", actionCode: "NONE", stackable: true, status: "ACTIVE", archivedAt: null,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
    }, orderBy: [{ createdAt: "asc" }], take: 100,
  });
  if (!benefits.length) return [];
  const items = await prisma.enterpriseCatalogItem.findMany({
    where: { organizationId: args.organizationId, id: { in: args.decisions.map((item) => item.catalogItemId) }, archivedAt: null },
    select: { id: true, categoryId: true }, take: 200,
  });
  const categoryByItem = new Map(items.map((item) => [item.id, item.categoryId]));
  const context: RelationshipBenefitExecutionContext = {
    moduleCode: "RETAIL_POS",
    transactionAmount: Number(money(args.decisions.reduce((total, item) => total.plus(item.lineTotal), zero()))),
    currencyCode: args.currencyCode,
    businessPartyId: args.customerBusinessPartyId,
    siteId: args.siteId || null,
    channelCode: (args.channelCode || "POS").toUpperCase(),
    catalogItemIds: args.decisions.map((item) => item.catalogItemId),
    categoryIds: [...new Set(items.map((item) => item.categoryId).filter((value): value is string => Boolean(value)))],
    quantity: args.decisions.reduce((total, item) => total + Number(item.quantity), 0),
    occurredAt: now,
  };
  const effects: RetailRelationshipCashbackEffect[] = [];
  for (const benefit of benefits) {
    if (!benefit.valueDecimal?.gt(0) || benefit.valueDecimal.gt(100) ||
      (benefit.currencyCode && benefit.currencyCode !== args.currencyCode)) continue;
    const eligibleIndexes = eligibleDecisionIndexes(args.decisions, categoryByItem, benefit.conditionsJson);
    const eligibleAmount = money(eligibleIndexes.reduce((sum, index) => sum.plus(args.decisions[index].lineTotal), zero()));
    if (!eligibleAmount.gt(0)) continue;
    for (const link of authorizedLinks) {
      const decision = await evaluateRelationshipBenefit({
        organizationId: args.organizationId, userId: link.userId,
        identityLinkId: link.id, benefitId: benefit.id, context, requireBusinessContext: true,
      });
      if (!decision.evaluation.allowed) continue;
      effects.push({
        benefitId: benefit.id, identityLinkId: link.id, userId: link.userId,
        percentage: benefit.valueDecimal, eligibleAmount,
        eligibleCatalogItemIds: [...new Set(eligibleIndexes.map((index) => args.decisions[index].catalogItemId))],
        currencyCode: args.currencyCode, context,
      });
      break;
    }
  }
  return effects;
}

function loyaltyProgramId(settings: Prisma.JsonValue | null | undefined) {
  const value = objectValue(settings).retailLoyaltyProgramId;
  return typeof value === "string" && value.length > 0 ? value : null;
}

export async function resolveRetailRelationshipLoyaltyEffects(args: {
  organizationId: string;
  customerBusinessPartyId: string | null | undefined;
  currencyCode: string;
  siteId?: string | null;
  channelCode?: string | null;
  soldAt?: Date | null;
  decisions: PricingDecision[];
}): Promise<RetailRelationshipLoyaltyEffect[]> {
  if (!args.customerBusinessPartyId || !args.decisions.length) return [];
  const [benefitsPermission, retailPermission] = await Promise.all([
    canUseModule(args.organizationId, "RELATIONSHIP_BENEFITS"),
    canUseModule(args.organizationId, "RETAIL_POS"),
  ]);
  if (!benefitsPermission.allowed || !retailPermission.allowed) return [];
  const links = (await findActiveRelationshipsForBusinessParty({
    organizationId: args.organizationId,
    businessPartyId: args.customerBusinessPartyId,
  })).filter((link): link is typeof link & { userId: string } => Boolean(link.userId));
  if (!links.length) return [];

  const now = args.soldAt || new Date();
  const benefits = await prisma.enterpriseRelationshipBenefit.findMany({
    where: {
      organizationId: args.organizationId,
      benefitType: "LOYALTY",
      targetModuleCode: "RETAIL_POS",
      valueType: "POINTS",
      actionCode: "NONE",
      stackable: true,
      status: "ACTIVE",
      archivedAt: null,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
    },
    orderBy: [{ createdAt: "asc" }],
    take: 100,
  });
  const candidates = benefits.filter((benefit) => benefit.valueDecimal?.gt(0) && loyaltyProgramId(benefit.settingsJson));
  if (!candidates.length) return [];
  const catalogItems = await prisma.enterpriseCatalogItem.findMany({
    where: { organizationId: args.organizationId, id: { in: args.decisions.map((item) => item.catalogItemId) }, archivedAt: null },
    select: { id: true, categoryId: true },
    take: 200,
  });
  const context: RelationshipBenefitExecutionContext = {
    moduleCode: "RETAIL_POS",
    transactionAmount: Number(args.decisions.reduce((total, item) => total.plus(item.lineTotal), zero()).toDecimalPlaces(6)),
    currencyCode: args.currencyCode,
    businessPartyId: args.customerBusinessPartyId,
    siteId: args.siteId || null,
    channelCode: (args.channelCode || "POS").toUpperCase(),
    catalogItemIds: args.decisions.map((item) => item.catalogItemId),
    categoryIds: [...new Set(catalogItems.map((item) => item.categoryId).filter((value): value is string => Boolean(value)))],
    quantity: args.decisions.reduce((total, item) => total + Number(item.quantity), 0),
    occurredAt: now,
  };
  const effects: RetailRelationshipLoyaltyEffect[] = [];
  for (const benefit of candidates) {
    const programId = loyaltyProgramId(benefit.settingsJson)!;
    for (const link of links) {
      const evaluated = await evaluateRelationshipBenefit({
        organizationId: args.organizationId,
        userId: link.userId,
        identityLinkId: link.id,
        benefitId: benefit.id,
        context,
        requireBusinessContext: true,
      });
      if (!evaluated.evaluation.allowed) continue;
      const program = await prisma.enterpriseRetailLoyaltyProgram.findFirst({
        where: { id: programId, organizationId: args.organizationId, status: "ACTIVE", archivedAt: null, currencyCode: args.currencyCode },
        select: { id: true, settingsJson: true, startsAt: true, endsAt: true },
      });
      const settings = program?.settingsJson;
      if (!program || (program.startsAt && program.startsAt > now) || (program.endsAt && program.endsAt <= now) ||
        (settings && typeof settings === "object" && !Array.isArray(settings) && (settings as Record<string, unknown>).autoEarn === true)) continue;
      effects.push({
        benefitId: benefit.id,
        identityLinkId: link.id,
        userId: link.userId,
        programId,
        pointsPerCurrencyUnit: benefit.valueDecimal!,
        currencyCode: args.currencyCode,
        context,
      });
      break;
    }
  }
  return effects;
}

function zero() {
  return new Prisma.Decimal(0);
}

function money(value: Prisma.Decimal.Value) {
  return new Prisma.Decimal(value).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
}

function objectValue(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function lineGross(decision: PricingDecision) {
  return money(decision.quantity.times(decision.resolvedUnitPrice));
}

function eligibleDecisionIndexes(
  decisions: PricingDecision[],
  categoryByCatalogItemId: Map<string, string | null>,
  conditionsJson: Prisma.JsonValue | null,
) {
  const conditions = objectValue(conditionsJson);
  const catalogItemIds = new Set(stringArray(conditions.catalogItemIds));
  const categoryIds = new Set(stringArray(conditions.categoryIds));
  return decisions
    .map((decision, index) => ({ decision, index }))
    .filter(({ decision }) => {
      if (catalogItemIds.size && !catalogItemIds.has(decision.catalogItemId)) return false;
      const categoryId = categoryByCatalogItemId.get(decision.catalogItemId) || null;
      if (categoryIds.size && (!categoryId || !categoryIds.has(categoryId))) return false;
      return true;
    })
    .map(({ index }) => index);
}

function allocateAmount(args: {
  amount: Prisma.Decimal;
  indexes: number[];
  basis: Prisma.Decimal[];
  capacity: Prisma.Decimal[];
  accumulated: Prisma.Decimal[];
}) {
  const activeIndexes = args.indexes.filter((index) => args.capacity[index].gt(0) && args.basis[index].gt(0));
  if (!activeIndexes.length || args.amount.lte(0)) return zero();
  const basisTotal = activeIndexes.reduce((sum, index) => sum.plus(args.basis[index]), zero());
  if (basisTotal.lte(0)) return zero();

  const cappedAmount = Prisma.Decimal.min(
    args.amount,
    activeIndexes.reduce((sum, index) => sum.plus(args.capacity[index]), zero()),
  );
  let allocated = zero();
  activeIndexes.forEach((index, position) => {
    const remaining = cappedAmount.minus(allocated);
    if (remaining.lte(0)) return;
    const raw =
      position === activeIndexes.length - 1
        ? remaining
        : money(cappedAmount.times(args.basis[index]).div(basisTotal));
    const lineAmount = money(Prisma.Decimal.min(raw, args.capacity[index]));
    if (lineAmount.lte(0)) return;
    args.accumulated[index] = money(args.accumulated[index].plus(lineAmount));
    args.capacity[index] = money(args.capacity[index].minus(lineAmount));
    allocated = money(allocated.plus(lineAmount));
  });
  return allocated;
}

export async function resolveRetailRelationshipBenefitPricing(args: {
  organizationId: string;
  customerBusinessPartyId?: string | null;
  currencyCode: string;
  siteId?: string | null;
  channelCode?: string | null;
  soldAt?: Date | null;
  decisions: PricingDecision[];
}): Promise<RetailRelationshipBenefitResolution> {
  if (!args.customerBusinessPartyId || !args.decisions.length) {
    return { adjustment: null, effects: [] };
  }

  const [benefitsModule, retailModule] = await Promise.all([
    canUseModule(args.organizationId, "RELATIONSHIP_BENEFITS"),
    canUseModule(args.organizationId, "RETAIL_POS"),
  ]);
  if (!benefitsModule.allowed || !retailModule.allowed) {
    return { adjustment: null, effects: [] };
  }

  const links = await findActiveRelationshipsForBusinessParty({
    organizationId: args.organizationId,
    businessPartyId: args.customerBusinessPartyId,
  });
  const linksWithUsers = links.filter(
    (link): link is typeof link & { userId: string } => Boolean(link.userId),
  );
  if (!linksWithUsers.length) return { adjustment: null, effects: [] };

  const accessDecisions = await Promise.all(
    linksWithUsers.map(async (link) => ({
      link,
      access: await resolveEnterpriseIdentityRelationshipAccess({
        userId: link.userId,
        organizationId: args.organizationId,
        identityLinkId: link.id,
      }),
    })),
  );
  const eligibleLinks = accessDecisions
    .filter(
      ({ access }) =>
        access.allowed && access.capabilities.includes("ENTERPRISE_BENEFITS"),
    )
    .map(({ link }) => link);
  if (!eligibleLinks.length) return { adjustment: null, effects: [] };

  const now = args.soldAt || new Date();
  const benefits = await prisma.enterpriseRelationshipBenefit.findMany({
    where: {
      organizationId: args.organizationId,
      status: "ACTIVE",
      archivedAt: null,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      ],
    },
    include: { audiences: true },
    orderBy: [{ createdAt: "asc" }],
    take: 200,
  });
  const retailBenefits = benefits.filter(
    (benefit) =>
      normalizeEnterpriseModuleCode(benefit.targetModuleCode || "") === "RETAIL_POS" &&
      automaticRetailEffectSupported(benefit),
  );
  if (!retailBenefits.length) return { adjustment: null, effects: [] };

  const benefitIds = retailBenefits.map((benefit) => benefit.id);
  const eligibleLinkIds = eligibleLinks.map((link) => link.id);
  const limitedBenefitIds = retailBenefits.filter((benefit) => benefit.usageLimitTotal !== null || benefit.usageLimitPerPeriod !== null).map((benefit) => benefit.id);
  const [assignments, usages, catalogItems] = await Promise.all([
    prisma.enterpriseRelationshipBenefitAssignment.findMany({
      where: {
        organizationId: args.organizationId,
        identityLinkId: { in: eligibleLinkIds },
        benefitId: { in: benefitIds },
      },
      select: { benefitId: true, identityLinkId: true, status: true, startsAt: true, endsAt: true },
      take: 2000,
    }),
    limitedBenefitIds.length ? prisma.$queryRaw<Array<{ benefitId: string; identityLinkId: string; total: bigint; period: bigint }>>(Prisma.sql`
      SELECT usage."benefitId", usage."identityLinkId", COUNT(*) AS total,
        COUNT(*) FILTER (WHERE benefit."usagePeriodDays" IS NOT NULL
          AND usage."requestedAt" >= ${now} - (benefit."usagePeriodDays" * INTERVAL '24 hours')) AS period
      FROM "EnterpriseRelationshipBenefitUsage" usage
      JOIN "EnterpriseIdentityLink" link ON link."id" = usage."identityLinkId"
        AND link."organizationId" = usage."organizationId" AND link."userId" = usage."userId"
      JOIN "EnterpriseRelationshipBenefit" benefit ON benefit."id" = usage."benefitId"
        AND benefit."organizationId" = usage."organizationId"
      WHERE usage."organizationId" = ${args.organizationId}
        AND usage."identityLinkId" IN (${Prisma.join(eligibleLinkIds)})
        AND usage."benefitId" IN (${Prisma.join(limitedBenefitIds)})
        AND usage."status" NOT IN ('REJECTED', 'CANCELLED')
      GROUP BY usage."benefitId", usage."identityLinkId"
    `) : Promise.resolve([]),
    prisma.enterpriseCatalogItem.findMany({
      where: {
        organizationId: args.organizationId,
        id: { in: args.decisions.map((decision) => decision.catalogItemId) },
        status: "ACTIVE",
        archivedAt: null,
      },
      select: { id: true, categoryId: true },
      take: 200,
    }),
  ]);

  const assignmentByBenefitAndLink = new Map(
    assignments.map((assignment) => [
      `${assignment.benefitId}:${assignment.identityLinkId}`,
      assignment,
    ]),
  );
  const countsByBenefitAndLink = new Map(usages.map((usage) => [
    `${usage.benefitId}:${usage.identityLinkId}`, { total: Number(usage.total), period: Number(usage.period) },
  ]));
  const categoryByCatalogItemId = new Map(
    catalogItems.map((item) => [item.id, item.categoryId]),
  );

  const transactionAmount = money(
    args.decisions.reduce((sum, decision) => sum.plus(decision.lineTotal), zero()),
  );
  const quantity = args.decisions.reduce(
    (sum, decision) => sum + Number(decision.quantity),
    0,
  );
  const context: RelationshipBenefitExecutionContext = {
    moduleCode: "RETAIL_POS",
    transactionAmount: Number(transactionAmount),
    currencyCode: args.currencyCode,
    businessPartyId: args.customerBusinessPartyId,
    siteId: args.siteId || null,
    channelCode: (args.channelCode || "POS").toUpperCase(),
    catalogItemIds: args.decisions.map((decision) => decision.catalogItemId),
    categoryIds: [...new Set(catalogItems.map((item) => item.categoryId).filter((value): value is string => Boolean(value)))],
    quantity,
    occurredAt: now,
  };

  const candidates = retailBenefits.flatMap((benefit) => {
    const eligibleLink = eligibleLinks.find((link) => {
      const key = `${benefit.id}:${link.id}`;
      const evaluation = evaluateRelationshipBenefitSnapshot({
        benefit,
        link,
        assignment: assignmentByBenefitAndLink.get(key) || null,
        usages: [],
        usageCounts: countsByBenefitAndLink.get(key) ?? { total: 0, period: 0 },
        context,
        now,
        requireBusinessContext: true,
      });
      return evaluation.allowed;
    });
    if (!eligibleLink || !benefit.valueDecimal) return [];

    const indexes = eligibleDecisionIndexes(
      args.decisions,
      categoryByCatalogItemId,
      benefit.conditionsJson,
    );
    if (!indexes.length) return [];
    const basis = indexes.reduce((sum, index) => {
      const gross = lineGross(args.decisions[index]);
      const amount = benefit.stackable
        ? Prisma.Decimal.max(zero(), gross.minus(args.decisions[index].discountAmount))
        : gross;
      return sum.plus(amount);
    }, zero());
    if (basis.lte(0)) return [];

    const amount = calculateRetailRelationshipDiscount({
      benefitType: benefit.benefitType,
      valueType: benefit.valueType,
      valueDecimal: benefit.valueDecimal,
      eligibleAmount: basis,
    });
    if (amount.lte(0)) return [];
    return [{ benefit, link: eligibleLink, indexes, amount }];
  });

  if (!candidates.length) return { adjustment: null, effects: [] };

  const stackable = candidates.filter((candidate) => candidate.benefit.stackable);
  const exclusive = candidates
    .filter((candidate) => !candidate.benefit.stackable)
    .sort((left, right) => right.amount.comparedTo(left.amount));

  const existingPromotionDiscount = args.decisions.reduce(
    (sum, decision) => sum.plus(decision.discountAmount),
    zero(),
  );
  const simulatedCapacity = args.decisions.map((decision) =>
    money(Prisma.Decimal.max(zero(), lineGross(decision).minus(decision.discountAmount))),
  );
  const simulatedAccumulated = args.decisions.map(() => zero());
  let stackableTotal = zero();
  for (const candidate of stackable) {
    const basis = args.decisions.map((decision, index) => {
      if (!candidate.indexes.includes(index)) return zero();
      return simulatedCapacity[index];
    });
    const eligibleAmount = candidate.indexes.reduce(
      (sum, index) => sum.plus(basis[index]),
      zero(),
    );
    const calculatedAmount = calculateRetailRelationshipDiscount({
      benefitType: candidate.benefit.benefitType,
      valueType: candidate.benefit.valueType,
      valueDecimal: candidate.benefit.valueDecimal!,
      eligibleAmount,
    });
    const appliedAmount = allocateAmount({
      amount: calculatedAmount,
      indexes: candidate.indexes,
      basis,
      capacity: simulatedCapacity,
      accumulated: simulatedAccumulated,
    });
    stackableTotal = money(stackableTotal.plus(appliedAmount));
  }
  const bestExclusive = exclusive[0] || null;
  const useExclusive =
    Boolean(bestExclusive) &&
    bestExclusive!.amount.gt(existingPromotionDiscount.plus(stackableTotal));
  const selected = useExclusive ? [bestExclusive!] : stackable;
  if (!selected.length) return { adjustment: null, effects: [] };

  const accumulated = args.decisions.map(() => zero());
  const capacity = args.decisions.map((decision) =>
    useExclusive
      ? lineGross(decision)
      : money(Prisma.Decimal.max(zero(), lineGross(decision).minus(decision.discountAmount))),
  );
  const effects: RetailRelationshipBenefitEffect[] = [];

  for (const candidate of selected) {
    const basis = args.decisions.map((decision, index) => {
      if (!candidate.indexes.includes(index)) return zero();
      return useExclusive ? lineGross(decision) : capacity[index];
    });
    const eligibleAmount = candidate.indexes.reduce(
      (sum, index) => sum.plus(basis[index]),
      zero(),
    );
    const calculatedAmount = calculateRetailRelationshipDiscount({
      benefitType: candidate.benefit.benefitType,
      valueType: candidate.benefit.valueType,
      valueDecimal: candidate.benefit.valueDecimal!,
      eligibleAmount,
    });
    const appliedAmount = allocateAmount({
      amount: calculatedAmount,
      indexes: candidate.indexes,
      basis,
      capacity,
      accumulated,
    });
    if (appliedAmount.lte(0)) continue;
    effects.push({
      benefitId: candidate.benefit.id,
      benefitCode: candidate.benefit.code,
      benefitNameFr: candidate.benefit.nameFr,
      benefitNameEn: candidate.benefit.nameEn,
      identityLinkId: candidate.link.id,
      userId: candidate.link.userId,
      amount: appliedAmount,
      eligibleAmount,
      currencyCode: args.currencyCode,
      stackable: candidate.benefit.stackable,
      context,
    });
  }

  if (!effects.length) return { adjustment: null, effects: [] };
  return {
    adjustment: {
      mode: useExclusive ? "REPLACE_RETAIL_RULES" : "STACK_WITH_RETAIL_RULES",
      benefitIds: effects.map((effect) => effect.benefitId),
      lineDiscounts: args.decisions
        .map((decision, index) => ({
          catalogItemId: decision.catalogItemId,
          amount: accumulated[index],
        }))
        .filter((line) => line.amount.gt(0)),
    },
    effects,
  };
}

export function serializeRetailRelationshipBenefitEffects(
  effects: RetailRelationshipBenefitEffect[],
) {
  return effects.map((effect) => ({
    benefitId: effect.benefitId,
    benefitCode: effect.benefitCode,
    nameFr: effect.benefitNameFr,
    nameEn: effect.benefitNameEn,
    discountAmount: effect.amount.toFixed(),
    currencyCode: effect.currencyCode,
  }));
}


export async function applyRetailRelationshipBenefitEffectsTx(args: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  actorUserId: string;
  saleId: string;
  effects: RetailRelationshipBenefitEffect[];
}) {
  if (!args.effects.length) return [];

  const sale = await args.tx.enterpriseRetailSale.findFirst({
    where: { id: args.saleId, organizationId: args.organizationId },
    select: {
      id: true,
      customerBusinessPartyId: true,
      currencyCode: true,
      siteId: true,
      discountTotal: true,
    },
  });
  if (!sale) throw new Error("RELATIONSHIP_BENEFIT_EFFECT_SALE_NOT_FOUND");
  const effectTotal = args.effects.reduce(
    (sum, effect) => sum.plus(effect.amount),
    new Prisma.Decimal(0),
  );
  if (effectTotal.lte(0) || !sale.customerBusinessPartyId) {
    throw new Error("RELATIONSHIP_BENEFIT_EFFECT_SALE_MISMATCH");
  }

  const moduleRows = await args.tx.enterpriseModule.findMany({
    where: {
      organizationId: args.organizationId,
      moduleCode: { in: ["RELATIONSHIP_BENEFITS", "RETAIL_POS"] },
      isEnabled: true,
    },
    select: { moduleCode: true },
  });
  const enabled = new Set(moduleRows.map((item) => normalizeEnterpriseModuleCode(item.moduleCode)));
  if (!enabled.has("RELATIONSHIP_BENEFITS") || !enabled.has("RETAIL_POS")) {
    throw new Error("RELATIONSHIP_BENEFIT_EFFECT_MODULE_DISABLED");
  }

  const persisted = [];
  for (const effect of args.effects) {
    if (
      effect.context.businessPartyId !== sale.customerBusinessPartyId ||
      effect.currencyCode.toUpperCase() !== sale.currencyCode.toUpperCase() ||
      (effect.context.siteId && sale.siteId && effect.context.siteId !== sale.siteId)
    ) {
      throw new Error("RELATIONSHIP_BENEFIT_EFFECT_CONTEXT_MISMATCH");
    }
    const effectIdempotencyKey =
      `retail-sale:${args.saleId}:relationship-benefit:${effect.benefitId}`;
    await args.tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${args.organizationId + ":relationship-benefit:" + effect.identityLinkId + ":" + effect.benefitId})::bigint)`,
    );

    const existing = await args.tx.enterpriseRelationshipBenefitUsage.findUnique({
      where: {
        organizationId_effectIdempotencyKey: {
          organizationId: args.organizationId,
          effectIdempotencyKey,
        },
      },
    });
    if (existing) {
      if (
        existing.identityLinkId !== effect.identityLinkId ||
        existing.userId !== effect.userId ||
        existing.benefitId !== effect.benefitId ||
        existing.effectEntityId !== args.saleId
      ) {
        throw new Error("RELATIONSHIP_BENEFIT_EFFECT_IDEMPOTENCY_COLLISION");
      }
      persisted.push(existing);
      continue;
    }

    const [benefit, link, assignment] = await Promise.all([
      args.tx.enterpriseRelationshipBenefit.findFirst({
        where: {
          id: effect.benefitId,
          organizationId: args.organizationId,
        },
        include: { audiences: true },
      }),
      args.tx.enterpriseIdentityLink.findFirst({
        where: {
          id: effect.identityLinkId,
          organizationId: args.organizationId,
          userId: effect.userId,
        },
        select: {
          id: true,
          userId: true,
          requestedRelationType: true,
          requestedRoleCode: true,
          status: true,
          activatedAt: true,
          userDecisionAt: true,
          organizationDecisionAt: true,
          personIdentityId: true,
        },
      }),
      args.tx.enterpriseRelationshipBenefitAssignment.findFirst({
        where: {
          organizationId: args.organizationId,
          benefitId: effect.benefitId,
          identityLinkId: effect.identityLinkId,
        },
        select: {
          benefitId: true,
          status: true,
          startsAt: true,
          endsAt: true,
        },
      }),
    ]);

    if (!benefit || !link || !automaticRetailEffectSupported(benefit)) {
      throw new Error("RELATIONSHIP_BENEFIT_EFFECT_NOT_SUPPORTED");
    }
    const businessReference = await args.tx.enterprisePersonBusinessReference.findFirst({
      where: {
        organizationId: args.organizationId,
        personIdentityId: link.personIdentityId,
        businessPartyId: sale.customerBusinessPartyId,
        status: "ACTIVE",
        archivedAt: null,
      },
      select: { id: true },
    });
    if (!businessReference) {
      throw new Error("RELATIONSHIP_BENEFIT_EFFECT_BUSINESS_PARTY_MISMATCH");
    }
    const evaluationNow = effect.context.occurredAt
      ? effect.context.occurredAt instanceof Date ? effect.context.occurredAt : new Date(effect.context.occurredAt)
      : new Date();
    const evaluation = evaluateRelationshipBenefitSnapshot({
      benefit,
      link,
      assignment,
      usages: [],
      usageCounts: await countRelationshipBenefitUsages(args.tx, { organizationId: args.organizationId, benefitId: effect.benefitId, identityLinkId: effect.identityLinkId, userId: effect.userId }, benefit, evaluationNow),
      context: effect.context,
      now: evaluationNow,
      requireBusinessContext: true,
    });
    if (!evaluation.allowed) {
      const error = new Error(evaluation.reason) as Error & { code?: string };
      error.code = `RELATIONSHIP_BENEFIT_EFFECT_${evaluation.code}`;
      throw error;
    }
    const expectedEffectAmount = calculateRetailRelationshipDiscount({
      benefitType: benefit.benefitType,
      valueType: benefit.valueType,
      valueDecimal: benefit.valueDecimal!,
      eligibleAmount: effect.eligibleAmount,
    });
    if (
      effect.amount.lte(0) ||
      effect.eligibleAmount.lte(0) ||
      !expectedEffectAmount.equals(effect.amount) ||
      !effect.context.currencyCode ||
      effect.context.currencyCode.toUpperCase() !== effect.currencyCode.toUpperCase()
    ) {
      throw new Error("RELATIONSHIP_BENEFIT_EFFECT_AMOUNT_INVALID");
    }

    const usage = await args.tx.enterpriseRelationshipBenefitUsage.create({
      data: {
        organizationId: args.organizationId,
        benefitId: effect.benefitId,
        identityLinkId: effect.identityLinkId,
        userId: effect.userId,
        actionCode: "CLAIM",
        status: "CONSUMED",
        idempotencyKey: effectIdempotencyKey,
        executionMode: "AUTO_RETAIL",
        effectModuleCode: "RETAIL_POS",
        effectEntityType: "EnterpriseRetailSale",
        effectEntityId: args.saleId,
        effectAmount: effect.amount,
        effectCurrencyCode: effect.currencyCode,
        effectIdempotencyKey,
        effectMetadataJson: {
          businessPartyId: effect.context.businessPartyId || null,
          siteId: effect.context.siteId || null,
          channelCode: effect.context.channelCode || null,
          benefitCode: effect.benefitCode,
          eligibleAmount: effect.eligibleAmount.toFixed(),
        },
        requestedAt: new Date(),
        decidedAt: new Date(),
        consumedAt: new Date(),
        executedAt: new Date(),
        decidedByUserId: args.actorUserId,
      },
    });
    persisted.push(usage);
  }
  return persisted;
}

export async function reverseRetailRelationshipBenefitEffectsTx(args: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  saleId: string;
}) {
  return args.tx.enterpriseRelationshipBenefitUsage.updateMany({
    where: {
      organizationId: args.organizationId,
      effectModuleCode: "RETAIL_POS",
      effectEntityType: "EnterpriseRetailSale",
      effectEntityId: args.saleId,
      executionMode: "AUTO_RETAIL",
      status: "CONSUMED",
    },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      revision: { increment: 1 },
    },
  });
}
