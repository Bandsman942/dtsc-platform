import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { money, publishFinanceEvent } from "@/lib/enterprise/accounting/helpers";
import { postBusinessEventTx } from "@/lib/enterprise/accounting/posting-service";

function addMonthsUtc(date: Date, months: number) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

export async function createAssetAccountingProfile(
  organizationId: string,
  assetId: string,
  actorUserId: string,
  input: {
    capitalizationSourceType: string;
    capitalizationSourceId?: string;
    currencyCode: string;
    originalCost: string;
    residualValue: string;
    usefulLifeMonths: number;
    inServiceDate: Date;
    assetAccountId: string;
    accumulatedDepreciationAccountId: string;
    depreciationExpenseAccountId: string;
  },
) {
  return prisma.$transaction(async (tx) => {
    const asset = await tx.enterpriseAsset.findFirst({ where: { id: assetId, organizationId, archivedAt: null } });
    if (!asset) throw new EnterpriseAccountingError("ASSET_NOT_FOUND", 404);

    const existing = await tx.enterpriseAssetAccountingProfile.findUnique({
      where: { organizationId_assetId: { organizationId, assetId } },
    });
    if (existing) {
      const posting = await postBusinessEventTx(tx, organizationId, actorUserId, {
        postingEvent: "ASSET_CAPITALIZED",
        sourceEntityType: "EnterpriseAssetAccountingProfile",
        sourceEntityId: existing.id,
      });
      return { profile: existing, posting };
    }

    const accountIds = [input.assetAccountId, input.accumulatedDepreciationAccountId, input.depreciationExpenseAccountId];
    const accounts = await tx.enterpriseLedgerAccount.findMany({
      where: { organizationId, id: { in: accountIds }, isActive: true, archivedAt: null },
    });
    if (accounts.length !== 3) throw new EnterpriseAccountingError("ASSET_ACCOUNTING_ACCOUNTS_INVALID", 409);

    const originalCost = new Prisma.Decimal(input.originalCost);
    const residualValue = new Prisma.Decimal(input.residualValue);
    if (!originalCost.greaterThan(0) || residualValue.isNegative() || residualValue.greaterThanOrEqualTo(originalCost) || input.usefulLifeMonths <= 0) {
      throw new EnterpriseAccountingError("ASSET_DEPRECIATION_PARAMETERS_INVALID", 400);
    }

    const profile = await tx.enterpriseAssetAccountingProfile.create({
      data: {
        organizationId,
        assetId: asset.id,
        capitalizationSourceType: input.capitalizationSourceType,
        capitalizationSourceId: input.capitalizationSourceId || null,
        currencyCode: input.currencyCode,
        originalCost,
        residualValue,
        usefulLifeMonths: input.usefulLifeMonths,
        inServiceDate: input.inServiceDate,
        depreciationMethod: "STRAIGHT_LINE",
        depreciationFrequency: "MONTHLY",
        assetAccountId: input.assetAccountId,
        accumulatedDepreciationAccountId: input.accumulatedDepreciationAccountId,
        depreciationExpenseAccountId: input.depreciationExpenseAccountId,
      },
    });

    const depreciableAmount = originalCost.minus(residualValue);
    const monthly = money(depreciableAmount.dividedBy(input.usefulLifeMonths));
    let accumulated = new Prisma.Decimal(0);
    const schedules: Prisma.EnterpriseAssetDepreciationScheduleCreateManyInput[] = [];

    for (let index = 0; index < input.usefulLifeMonths; index += 1) {
      const amount = index === input.usefulLifeMonths - 1 ? money(depreciableAmount.minus(accumulated)) : monthly;
      const openingNetBookValue = money(originalCost.minus(accumulated));
      accumulated = accumulated.plus(amount);
      const closingNetBookValue = money(originalCost.minus(accumulated));
      const scheduledDate = addMonthsUtc(input.inServiceDate, index + 1);
      const periodCode = `${scheduledDate.getUTCFullYear()}-${String(scheduledDate.getUTCMonth() + 1).padStart(2, "0")}`;
      schedules.push({
        organizationId,
        assetAccountingProfileId: profile.id,
        periodCode,
        scheduledDate,
        openingNetBookValue,
        depreciationAmount: amount,
        closingNetBookValue,
        idempotencyKey: `${organizationId}:asset-depreciation:${profile.id}:${periodCode}`,
      });
    }

    await tx.enterpriseAssetDepreciationSchedule.createMany({ data: schedules });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseAssetAccountingProfile",
      entityId: profile.id,
      eventType: "ASSET_ACCOUNTING_PROFILE_CREATED",
      summary: `Asset ${asset.code} accounting profile created`,
      actorUserId,
      toStatus: "ACTIVE",
      metadataJson: {
        originalCost: originalCost.toFixed(),
        residualValue: residualValue.toFixed(),
        usefulLifeMonths: input.usefulLifeMonths,
        currency: input.currencyCode,
      },
    });
    const posting = await postBusinessEventTx(tx, organizationId, actorUserId, {
      postingEvent: "ASSET_CAPITALIZED",
      sourceEntityType: "EnterpriseAssetAccountingProfile",
      sourceEntityId: profile.id,
    });
    return { profile, posting };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function postAssetDepreciation(organizationId: string, scheduleId: string, actorUserId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseAssetDepreciationSchedule" WHERE id = ${scheduleId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const schedule = await tx.enterpriseAssetDepreciationSchedule.findFirst({
      where: { id: scheduleId, organizationId },
      include: { profile: true },
    });
    if (!schedule) throw new EnterpriseAccountingError("ASSET_DEPRECIATION_SCHEDULE_NOT_FOUND", 404);
    if (schedule.status === "POSTED") return schedule;
    if (!["PLANNED", "APPROVED"].includes(schedule.status) || schedule.profile.status !== "ACTIVE") {
      throw new EnterpriseAccountingError("ASSET_DEPRECIATION_NOT_ELIGIBLE", 409);
    }

    const posting = await postBusinessEventTx(tx, organizationId, actorUserId, {
      postingEvent: "ASSET_DEPRECIATION_POSTED",
      sourceEntityType: "EnterpriseAssetDepreciationSchedule",
      sourceEntityId: schedule.id,
    });
    await tx.enterpriseAssetDepreciationEntry.upsert({
      where: {
        organizationId_depreciationScheduleId: {
          organizationId,
          depreciationScheduleId: schedule.id,
        },
      },
      update: {},
      create: {
        organizationId,
        depreciationScheduleId: schedule.id,
        journalEntryId: posting.entry.id,
        amount: schedule.depreciationAmount,
        postedByUserId: actorUserId,
      },
    });
    const posted = await tx.enterpriseAssetDepreciationSchedule.update({
      where: { id: schedule.id },
      data: { status: "POSTED", journalEntryId: posting.entry.id, postedAt: new Date() },
    });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseAssetDepreciationSchedule",
      entityId: schedule.id,
      eventType: "ASSET_DEPRECIATION_POSTED",
      summary: `Asset depreciation ${schedule.periodCode} posted`,
      actorUserId,
      fromStatus: schedule.status,
      toStatus: "POSTED",
      metadataJson: { journalEntryId: posting.entry.id, amount: schedule.depreciationAmount.toFixed() },
    });
    return posted;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function runDueAssetDepreciation(organizationId: string, actorUserId: string, throughDate: Date) {
  const schedules = await prisma.enterpriseAssetDepreciationSchedule.findMany({
    where: { organizationId, status: "PLANNED", scheduledDate: { lte: throughDate }, profile: { status: "ACTIVE" } },
    orderBy: { scheduledDate: "asc" },
    take: 500,
  });
  const results = [];
  for (const schedule of schedules) results.push(await postAssetDepreciation(organizationId, schedule.id, actorUserId));
  return results;
}

export async function disposeEnterpriseAsset(
  organizationId: string,
  profileId: string,
  actorUserId: string,
  input: { disposalDate: Date; proceedsAmount: string; proceedsCurrencyCode: string; reason: string },
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseAssetAccountingProfile" WHERE id = ${profileId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const profile = await tx.enterpriseAssetAccountingProfile.findFirst({
      where: { id: profileId, organizationId, status: "ACTIVE" },
      include: { schedules: { where: { status: "POSTED", scheduledDate: { lte: input.disposalDate } } }, disposals: true },
    });
    if (!profile || profile.disposals.some((disposal) => disposal.status !== "CANCELLED")) throw new EnterpriseAccountingError("ASSET_NOT_DISPOSABLE", 409);
    if (input.proceedsCurrencyCode !== profile.currencyCode) {
      throw new EnterpriseAccountingError("ASSET_DISPOSAL_CURRENCY_MISMATCH", 409);
    }

    const accumulated = profile.schedules.reduce<Prisma.Decimal>((total, schedule) => total.plus(schedule.depreciationAmount), new Prisma.Decimal(0));
    const netBookValue = money(profile.originalCost.minus(accumulated));
    const proceeds = new Prisma.Decimal(input.proceedsAmount);
    if (proceeds.isNegative()) throw new EnterpriseAccountingError("ASSET_DISPOSAL_PROCEEDS_INVALID", 400);
    const gainLoss = money(proceeds.minus(netBookValue));

    const disposal = await tx.enterpriseAssetDisposal.create({
      data: {
        organizationId,
        assetAccountingProfileId: profile.id,
        disposalDate: input.disposalDate,
        proceeds,
        currencyCode: profile.currencyCode,
        grossValue: profile.originalCost,
        accumulatedDepreciation: accumulated,
        netBookValue,
        gainLoss,
        createdByUserId: actorUserId,
        status: "DRAFT",
      },
    });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseAssetDisposal",
      entityId: disposal.id,
      eventType: "ASSET_DISPOSAL_PREPARED",
      summary: "Asset disposal prepared",
      actorUserId,
      toStatus: "DRAFT",
      metadataJson: {
        grossValue: profile.originalCost.toFixed(),
        accumulatedDepreciation: accumulated.toFixed(),
        netBookValue: netBookValue.toFixed(),
        proceeds: proceeds.toFixed(),
        gainLoss: gainLoss.toFixed(),
        currency: profile.currencyCode,
        reason: input.reason.slice(0, 500),
      },
    });
    return disposal;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/** A prepared disposal has moved nothing yet: it is cancelled, kept in the history, and its asset can be disposed of again. */
export async function cancelAssetDisposal(organizationId: string, profileId: string, disposalId: string, actorUserId: string, input: { revision: number; reason: string }) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseAssetDisposal" WHERE id = ${disposalId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const disposal = await tx.enterpriseAssetDisposal.findFirst({ where: { id: disposalId, organizationId, assetAccountingProfileId: profileId } });
    if (!disposal) throw new EnterpriseAccountingError("ASSET_DISPOSAL_NOT_FOUND", 404);
    if (disposal.revision !== input.revision) throw new EnterpriseAccountingError("ASSET_DISPOSAL_REVISION_CONFLICT", 409, { currentRevision: disposal.revision });
    if (disposal.status !== "DRAFT") throw new EnterpriseAccountingError("ASSET_DISPOSAL_NOT_CANCELLABLE", 409);
    const cancelled = await tx.enterpriseAssetDisposal.update({ where: { id: disposal.id }, data: { status: "CANCELLED", revision: { increment: 1 } } });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseAssetDisposal",
      entityId: disposal.id,
      eventType: "ASSET_DISPOSAL_CANCELLED",
      summary: "Asset disposal cancelled",
      actorUserId,
      fromStatus: "DRAFT",
      toStatus: "CANCELLED",
      metadataJson: { reason: input.reason.slice(0, 500) },
    });
    return cancelled;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/** Every disposal, whatever the asset, with the name of its asset, its entry and the reason it was prepared for. */
export async function listAssetDisposals(organizationId: string, input: { page: number; pageSize: number; status?: string; search?: string; recordId?: string; from?: Date | null; to?: Date | null; canManage: boolean; canWrite: boolean }) {
  const named = input.search ? await prisma.enterpriseAsset.findMany({
    where: { organizationId, OR: [{ code: { contains: input.search, mode: "insensitive" } }, { name: { contains: input.search, mode: "insensitive" } }, { serialNumber: { contains: input.search, mode: "insensitive" } }] },
    select: { id: true }, take: 1000,
  }) : [];
  /** Every filter of the person except the status: the count of a status is the length of its list. */
  const searched: Prisma.EnterpriseAssetDisposalWhereInput = {
    organizationId,
    ...(input.recordId ? { id: input.recordId } : {}),
    ...(input.from || input.to ? { disposalDate: { ...(input.from ? { gte: input.from } : {}), ...(input.to ? { lte: input.to } : {}) } } : {}),
    ...(input.search ? { profile: { assetId: { in: named.map((asset) => asset.id) } } } : {}),
  };
  const where: Prisma.EnterpriseAssetDisposalWhereInput = { AND: [searched, input.status ? { status: input.status } : {}] };
  const [rows, total, statuses] = await Promise.all([
    prisma.enterpriseAssetDisposal.findMany({ where, orderBy: [{ disposalDate: "desc" }, { createdAt: "desc" }], skip: input.recordId ? 0 : (input.page - 1) * input.pageSize, take: input.pageSize, include: { profile: { select: { id: true, assetId: true, currencyCode: true } } } }),
    prisma.enterpriseAssetDisposal.count({ where }),
    prisma.enterpriseAssetDisposal.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
  ]);
  const [assets, entries, events] = rows.length ? await Promise.all([
    prisma.enterpriseAsset.findMany({ where: { organizationId, id: { in: rows.map((row) => row.profile.assetId) } }, select: { id: true, code: true, name: true } }),
    prisma.enterpriseJournalEntry.findMany({ where: { organizationId, id: { in: rows.flatMap((row) => row.journalEntryId ? [row.journalEntryId] : []) } }, select: { id: true, number: true } }),
    prisma.enterpriseOperationalEvent.findMany({ where: { organizationId, entityType: "EnterpriseAssetDisposal", eventType: "ASSET_DISPOSAL_PREPARED", entityId: { in: rows.map((row) => row.id) } }, select: { entityId: true, metadataJson: true } }),
  ]) : [[], [], []];
  const assetById = new Map(assets.map((asset) => [asset.id, asset]));
  const numberById = new Map(entries.map((entry) => [entry.id, entry.number]));
  const reasonOf = (id: string) => {
    const metadata = events.find((event) => event.entityId === id)?.metadataJson;
    return metadata && typeof metadata === "object" && !Array.isArray(metadata) && typeof metadata.reason === "string" ? metadata.reason : null;
  };
  return {
    items: rows.map((row) => ({
      ...row,
      asset: assetById.get(row.profile.assetId) || null,
      journalEntryNumber: row.journalEntryId ? numberById.get(row.journalEntryId) || null : null,
      reason: reasonOf(row.id),
      capabilities: { canPost: input.canManage && row.status === "DRAFT", canCancel: input.canWrite && row.status === "DRAFT" },
    })),
    pagination: { page: input.recordId ? 1 : input.page, pageSize: input.pageSize, total, pageCount: Math.max(1, Math.ceil(total / input.pageSize)) },
    statusTotals: Object.fromEntries(statuses.map((group) => [group.status, group._count._all])),
  };
}
