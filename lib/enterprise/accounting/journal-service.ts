import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { assertIndependentActor } from "@/lib/enterprise/accounting/access";
import { financeViewTotals } from "@/lib/enterprise/accounting/finance-list-context";
import { concurrentEditError } from "@/lib/enterprise/accounting/invoice-edit";
import { convertToFunctionalCurrency, getFinanceConfiguration } from "@/lib/enterprise/accounting/currency";
import { validateAccountingDimensions } from "@/lib/enterprise/accounting/accounting-dimension-validation";
import { assertActiveClientOrganization, financeReference, money, publishFinanceEvent, sumDecimals } from "@/lib/enterprise/accounting/helpers";
import { assertPeriodMatchesEntry } from "@/lib/enterprise/accounting/periods";
import type { journalEntryCreateSchema } from "@/lib/enterprise/accounting/schemas";
import type { z } from "zod";
import { prepareSycebnlQualifiedDraft, assertSycebnlSettlementCapacity, SYCEBNL_QUALIFIED_JOURNAL, SYCEBNL_QUALIFIED_SOURCE, type SycebnlQualifiedPosting } from "@/lib/enterprise/accounting/sycebnl-qualified-posting";

type JournalEntryCreateInput = z.infer<typeof journalEntryCreateSchema>;
type JournalTransitionAction = "SUBMIT" | "APPROVE" | "REJECT" | "CANCEL";

function validateBalancedLines(lines: Array<{ debit: Prisma.Decimal.Value; credit: Prisma.Decimal.Value }>, tolerance = new Prisma.Decimal("0.000001")) {
  const debit = sumDecimals(lines.map((line) => line.debit));
  const credit = sumDecimals(lines.map((line) => line.credit));
  if (debit.minus(credit).abs().greaterThan(tolerance)) {
    throw new EnterpriseAccountingError("JOURNAL_ENTRY_UNBALANCED", 409, { debit: debit.toFixed(), credit: credit.toFixed() });
  }
  if (!debit.greaterThan(0)) throw new EnterpriseAccountingError("JOURNAL_ENTRY_EMPTY", 400);
  return { debit: money(debit), credit: money(credit) };
}

async function assertAccountsPostable(
  tx: Prisma.TransactionClient,
  organizationId: string,
  accountIds: string[],
  options?: { manualEntry?: boolean },
) {
  const accounts = await tx.enterpriseLedgerAccount.findMany({
    where: { organizationId, id: { in: [...new Set(accountIds)] }, isActive: true, archivedAt: null },
  });
  if (accounts.length !== new Set(accountIds).size) throw new EnterpriseAccountingError("JOURNAL_ACCOUNT_INVALID", 409);
  const controlIds = accounts.filter(account => account.isControlAccount && !account.allowDirectPosting).map(account => account.id);
  // A caller cannot bypass this dedicated ledger by supplying a fake sourceEntityId.
  if (controlIds.length && await tx.enterpriseAccountMapping.count({ where: { organizationId, ledgerAccountId: { in: controlIds }, mappingKey: "SUPPLIER_RETURN_CLAIMS" } })) {
    throw new EnterpriseAccountingError("JOURNAL_DIRECT_POSTING_FORBIDDEN", 409);
  }
  if (options?.manualEntry && accounts.some((account) => !account.allowDirectPosting)) {
    throw new EnterpriseAccountingError("JOURNAL_DIRECT_POSTING_FORBIDDEN", 409);
  }
  return new Map(accounts.map((account) => [account.id, account]));
}

export async function createJournalEntryDraft(
  organizationId: string,
  actorUserId: string,
  input: JournalEntryCreateInput,
) {
  return prisma.$transaction(tx => writeJournalDraft(tx, organizationId, actorUserId, input), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function createSycebnlQualifiedJournalDraft(organizationId: string, actorUserId: string, input: SycebnlQualifiedPosting) {
  return prisma.$transaction(async tx => {
    const draft = await prepareSycebnlQualifiedDraft(tx, organizationId, input);
    return writeJournalDraft(tx, organizationId, actorUserId, draft, true);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/** The journal, the period, the accounts and the balance of a draft, checked the same way at its creation and at each correction. */
async function prepareJournalDraft(tx: Prisma.TransactionClient, organizationId: string, input: JournalEntryCreateInput, qualified: boolean) {
  await assertActiveClientOrganization(tx, organizationId);
  const [journal, configuration] = await Promise.all([
    tx.enterpriseJournal.findFirst({ where: { id: input.journalId, organizationId, isActive: true } }),
    getFinanceConfiguration(tx, organizationId),
  ]);
  if (!journal) throw new EnterpriseAccountingError("JOURNAL_NOT_FOUND", 404);
  if (!qualified && (journal.code === SYCEBNL_QUALIFIED_JOURNAL || input.sourceModule === SYCEBNL_QUALIFIED_SOURCE || input.idempotencyKey?.startsWith("sycebnl:v1:"))) {
    throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_INPUT_REQUIRED", 409);
  }
  await assertPeriodMatchesEntry(tx, organizationId, input.fiscalPeriodId, input.accountingDate, { allowSoftClosed: true });
  await assertAccountsPostable(tx, organizationId, input.lines.map((line) => line.ledgerAccountId), { manualEntry: qualified || !input.sourceEntityId });
  await validateAccountingDimensions(tx, organizationId, input.lines);

  const transactionCurrency = input.lines.find((line) => line.transactionCurrencyCode)?.transactionCurrencyCode || configuration.functionalCurrencyCode;
  const conversion = await convertToFunctionalCurrency(tx, {
    organizationId,
    sourceEntityType: input.sourceEntityType || "EnterpriseJournalEntryDraft",
    sourceEntityId: input.sourceEntityId || input.idempotencyKey || financeReference("FX"),
    currencyCode: transactionCurrency,
    amount: "1",
    accountingDate: input.accountingDate,
  });
  const preparedLines = input.lines.map((line) => {
    const debit = money(line.debit);
    const credit = money(line.credit);
    const amount = debit.greaterThan(0) ? debit : credit;
    const lineCurrency = line.transactionCurrencyCode || transactionCurrency;
    if (lineCurrency !== transactionCurrency) throw new EnterpriseAccountingError("JOURNAL_MULTIPLE_TRANSACTION_CURRENCIES", 409);
    const exchangeRate = line.exchangeRate ? new Prisma.Decimal(line.exchangeRate) : conversion.exchangeRate;
    return {
      ...line,
      debit: money(debit.times(exchangeRate)),
      credit: money(credit.times(exchangeRate)),
      transactionCurrencyCode: lineCurrency,
      transactionAmount: line.transactionAmount ? new Prisma.Decimal(line.transactionAmount) : amount,
      exchangeRate,
      functionalAmount: money(amount.times(exchangeRate)),
    };
  });
  const totals = validateBalancedLines(preparedLines);
  return { journal, configuration, totals, lines: preparedLines.map((line) => ({
    ledgerAccountId: line.ledgerAccountId,
    businessPartyId: line.businessPartyId || null,
    projectId: line.projectId || null,
    departmentId: line.departmentId || null,
    siteId: line.siteId || null,
    assetId: line.assetId || null,
    inventoryItemId: line.inventoryItemId || null,
    description: line.description || null,
    debit: line.debit,
    credit: line.credit,
    transactionCurrencyCode: line.transactionCurrencyCode,
    transactionAmount: line.transactionAmount,
    exchangeRate: line.exchangeRate,
    functionalAmount: line.functionalAmount,
    analyticReference: line.analyticReference || null,
  })) };
}

async function writeJournalDraft(tx: Prisma.TransactionClient, organizationId: string, actorUserId: string, input: JournalEntryCreateInput, qualified = false) {
  const { journal, configuration, totals, lines } = await prepareJournalDraft(tx, organizationId, input, qualified);
  const number = financeReference(journal.sequencePrefix || journal.code || "JE");
  const entry = await tx.enterpriseJournalEntry.create({
    data: {
      organizationId,
      number,
      journalId: journal.id,
      fiscalPeriodId: input.fiscalPeriodId,
      accountingDate: input.accountingDate,
      documentDate: input.documentDate || null,
      reference: input.reference || null,
      description: input.description,
      sourceModule: input.sourceModule || null,
      sourceEntityType: input.sourceEntityType || null,
      sourceEntityId: input.sourceEntityId || null,
      postingEvent: input.postingEvent || null,
      postingVersion: input.postingVersion,
      idempotencyKey: input.idempotencyKey || null,
      status: journal.requiresApproval ? "DRAFT" : "APPROVED",
      totalDebit: totals.debit,
      totalCredit: totals.credit,
      functionalCurrencyCode: configuration.functionalCurrencyCode,
      preparedByUserId: actorUserId,
      lines: { create: lines },
    },
    include: { lines: true, journal: true, fiscalPeriod: true },
  });
  await publishFinanceEvent(tx, {
    organizationId,
    entityType: "EnterpriseJournalEntry",
    entityId: entry.id,
    eventType: "JOURNAL_ENTRY_CREATED",
    summary: `Journal entry ${entry.number} created`,
    actorUserId,
    toStatus: entry.status,
    metadataJson: { journalType: journal.journalType, total: totals.debit.toFixed(), currency: configuration.functionalCurrencyCode },
  });
  return entry;
}

/** Nothing was approved or posted yet, and no other module wrote it: its author still holds this entry. */
export const JOURNAL_ENTRY_EDITABLE_STATUSES: readonly string[] = ["DRAFT", "REJECTED"];
export const journalEntryIsManual = (entry: { sourceModule?: string | null; sourceEntityId?: string | null; postingEvent?: string | null }) => !entry.sourceModule && !entry.sourceEntityId && !entry.postingEvent;

/** The author corrects a draft or a refused entry. It keeps its number and starts its approval again. */
export async function updateJournalEntryDraft(organizationId: string, entryId: string, actorUserId: string, revision: number, input: JournalEntryCreateInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseJournalEntry" WHERE id = ${entryId} AND "organizationId" = ${organizationId} FOR UPDATE`);
      const entry = await tx.enterpriseJournalEntry.findFirst({ where: { id: entryId, organizationId } });
      if (!entry) throw new EnterpriseAccountingError("JOURNAL_ENTRY_NOT_FOUND", 404);
      if (entry.preparedByUserId !== actorUserId) throw new EnterpriseAccountingError("JOURNAL_ENTRY_EDIT_ACTOR_FORBIDDEN", 403);
      if (!journalEntryIsManual(entry)) throw new EnterpriseAccountingError("JOURNAL_ENTRY_MANAGED_BY_SOURCE", 409);
      if (!JOURNAL_ENTRY_EDITABLE_STATUSES.includes(entry.status)) throw new EnterpriseAccountingError("JOURNAL_ENTRY_NOT_EDITABLE", 409);
      if (entry.revision !== revision) throw new EnterpriseAccountingError("JOURNAL_ENTRY_REVISION_CONFLICT", 409, { currentRevision: entry.revision });
      const { journal, configuration, totals, lines } = await prepareJournalDraft(tx, organizationId, { ...input, sourceModule: undefined, sourceEntityType: undefined, sourceEntityId: undefined, postingEvent: undefined, idempotencyKey: `${entry.id}:edit:${entry.revision}` }, false);
      await tx.enterpriseJournalLine.deleteMany({ where: { organizationId, journalEntryId: entry.id } });
      const updated = await tx.enterpriseJournalEntry.update({
        where: { id: entry.id },
        data: {
          journalId: journal.id,
          fiscalPeriodId: input.fiscalPeriodId,
          accountingDate: input.accountingDate,
          documentDate: input.documentDate || null,
          reference: input.reference || null,
          description: input.description,
          status: journal.requiresApproval ? "DRAFT" : "APPROVED",
          totalDebit: totals.debit,
          totalCredit: totals.credit,
          functionalCurrencyCode: configuration.functionalCurrencyCode,
          revision: { increment: 1 },
          lines: { create: lines },
        },
        include: { lines: true, journal: true, fiscalPeriod: true },
      });
      await publishFinanceEvent(tx, {
        organizationId,
        entityType: "EnterpriseJournalEntry",
        entityId: entry.id,
        eventType: "JOURNAL_ENTRY_UPDATED",
        summary: `Journal entry ${entry.number} corrected`,
        actorUserId,
        fromStatus: entry.status,
        toStatus: updated.status,
        metadataJson: { previousTotal: entry.totalDebit.toFixed(), total: totals.debit.toFixed(), currency: configuration.functionalCurrencyCode },
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    throw concurrentEditError(error, "JOURNAL_ENTRY_REVISION_CONFLICT");
  }
}

export async function transitionJournalEntry(
  organizationId: string,
  entryId: string,
  actorUserId: string,
  input: { action: "SUBMIT" | "APPROVE" | "REJECT" | "POST" | "CANCEL"; reason?: string; revision: number },
  /** Holds the accounting of the company: may clear the draft of someone else, since a draft blocks the close of its month. */
  options: { canManage?: boolean } = {},
) {
  if (input.action === "POST") return postJournalEntry(organizationId, entryId, actorUserId, input.revision);
  const action = input.action as JournalTransitionAction;
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseJournalEntry" WHERE id = ${entryId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const entry = await tx.enterpriseJournalEntry.findFirst({ where: { id: entryId, organizationId }, include: { journal: true } });
    if (!entry) throw new EnterpriseAccountingError("JOURNAL_ENTRY_NOT_FOUND", 404);
    if (entry.revision !== input.revision) throw new EnterpriseAccountingError("JOURNAL_ENTRY_REVISION_CONFLICT", 409, { currentRevision: entry.revision });
    if (["POSTED", "REVERSED"].includes(entry.status)) throw new EnterpriseAccountingError("POSTED_ENTRY_IMMUTABLE", 409);
    const transitions: Record<JournalTransitionAction, { from: string[]; to: string }> = {
      SUBMIT: { from: ["DRAFT"], to: "PENDING_APPROVAL" },
      APPROVE: { from: ["PENDING_APPROVAL"], to: "APPROVED" },
      REJECT: { from: ["PENDING_APPROVAL"], to: "REJECTED" },
      CANCEL: { from: ["DRAFT", "REJECTED"], to: "CANCELLED" },
    };
    const transition = transitions[action];
    if (!transition.from.includes(entry.status)) throw new EnterpriseAccountingError("JOURNAL_ENTRY_TRANSITION_INVALID", 409);
    if (action === "APPROVE") assertIndependentActor({ actorUserId, relatedUserIds: [entry.preparedByUserId], errorCode: "JOURNAL_ENTRY_SELF_APPROVAL_FORBIDDEN" });
    if (action === "CANCEL" && entry.preparedByUserId !== actorUserId && !options.canManage) throw new EnterpriseAccountingError("JOURNAL_ENTRY_CANCEL_ACTOR_FORBIDDEN", 403);
    const updated = await tx.enterpriseJournalEntry.update({
      where: { id: entry.id },
      data: {
        status: transition.to,
        approvedByUserId: action === "APPROVE" ? actorUserId : entry.approvedByUserId,
        revision: { increment: 1 },
      },
    });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseJournalEntry",
      entityId: entry.id,
      eventType: `JOURNAL_ENTRY_${action}`,
      summary: `Journal entry ${entry.number}: ${action}`,
      actorUserId,
      fromStatus: entry.status,
      toStatus: transition.to,
      metadataJson: input.reason ? { reason: input.reason.slice(0, 500) } : undefined,
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function postJournalEntry(organizationId: string, entryId: string, actorUserId: string, revision?: number) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseJournalEntry" WHERE id = ${entryId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const entry = await tx.enterpriseJournalEntry.findFirst({
      where: { id: entryId, organizationId },
      include: { lines: true, journal: true },
    });
    if (!entry) throw new EnterpriseAccountingError("JOURNAL_ENTRY_NOT_FOUND", 404);
    if (entry.status === "POSTED") return entry;
    if (revision && entry.revision !== revision) throw new EnterpriseAccountingError("JOURNAL_ENTRY_REVISION_CONFLICT", 409, { currentRevision: entry.revision });
    if (entry.status !== "APPROVED") throw new EnterpriseAccountingError("JOURNAL_ENTRY_NOT_APPROVED", 409);
    const qualified = entry.sourceModule === SYCEBNL_QUALIFIED_SOURCE;
    if (qualified && entry.sourceEntityId && ["GOODS_RECEIVED_INVOICED", "EXPENSE_SETTLEMENT"].includes(entry.sourceEntityType ?? "")) {
      const related = await tx.$queryRaw<{ status: string }[]>(Prisma.sql`SELECT status FROM "EnterpriseJournalEntry" WHERE id = ${entry.sourceEntityId} AND "organizationId" = ${organizationId} FOR UPDATE`);
      if (related[0]?.status !== "POSTED") throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_ORIGINAL_MISMATCH", 409);
      if(entry.sourceEntityType==="EXPENSE_SETTLEMENT"){
        const original=await tx.enterpriseJournalEntry.findFirst({where:{organizationId,id:entry.sourceEntityId,status:"POSTED",sourceModule:SYCEBNL_QUALIFIED_SOURCE,sourceEntityType:"EXPENSE_CLEARING",functionalCurrencyCode:entry.functionalCurrencyCode},select:{totalDebit:true,totalCredit:true}});
        if(!original||!original.totalDebit.eq(original.totalCredit))throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_ORIGINAL_MISMATCH",409);
        await assertSycebnlSettlementCapacity(tx,organizationId,entry.sourceEntityId,original.totalCredit,entry.totalDebit,entry.id);
      }
    }
    await assertPeriodMatchesEntry(tx, organizationId, entry.fiscalPeriodId, entry.accountingDate, { allowSoftClosed: !qualified });
    await assertAccountsPostable(tx, organizationId, entry.lines.map((line) => line.ledgerAccountId), { manualEntry: qualified || !entry.sourceEntityId });
    await validateAccountingDimensions(tx, organizationId, entry.lines);
    const totals = validateBalancedLines(entry.lines);
    if (!totals.debit.equals(entry.totalDebit) || !totals.credit.equals(entry.totalCredit)) {
      throw new EnterpriseAccountingError("JOURNAL_ENTRY_TOTALS_CHANGED", 409);
    }
    assertIndependentActor({ actorUserId, relatedUserIds: entry.journal.requiresApproval ? [entry.preparedByUserId] : [], errorCode: "JOURNAL_ENTRY_SELF_POST_FORBIDDEN" });
    const {assertHistoricalFxLedgerActivityAllowedTx}=await import("@/lib/enterprise/accounting/supplier-return-credit-reconciliation");
    await assertHistoricalFxLedgerActivityAllowedTx(tx,organizationId,entry.lines);
    const posted = await tx.enterpriseJournalEntry.update({
      where: { id: entry.id },
      data: { status: "POSTED", postedByUserId: actorUserId, postedAt: new Date(), revision: { increment: 1 } },
      include: { lines: true, journal: true, fiscalPeriod: true },
    });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseJournalEntry",
      entityId: entry.id,
      eventType: "JOURNAL_ENTRY_POSTED",
      summary: `Journal entry ${entry.number} posted`,
      actorUserId,
      fromStatus: entry.status,
      toStatus: "POSTED",
      metadataJson: { debit: totals.debit.toFixed(), credit: totals.credit.toFixed(), currency: entry.functionalCurrencyCode },
    });
    return posted;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function listJournalEntries(organizationId: string, input: { page: number; pageSize: number; status?: string; search?: string; dateFrom?: Date | null; dateTo?: Date | null; /** The entries whose decision waits for this person. */ toDecide?: string[]; onlyToDecide?: boolean }) {
  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseJournalEntryWhereInput = {
    organizationId,
    ...(input.dateFrom || input.dateTo ? { accountingDate: { ...(input.dateFrom ? { gte: input.dateFrom } : {}), ...(input.dateTo ? { lte: input.dateTo } : {}) } } : {}),
    ...(input.search ? { OR: [
      { number: { contains: input.search, mode: "insensitive" } },
      { reference: { contains: input.search, mode: "insensitive" } },
      { description: { contains: input.search, mode: "insensitive" } },
    ] } : {}),
  };
  const toDecide: Prisma.EnterpriseJournalEntryWhereInput = { status: "PENDING_APPROVAL", id: { in: input.toDecide || [] } };
  const where: Prisma.EnterpriseJournalEntryWhereInput = { AND: [searched, input.onlyToDecide ? toDecide : input.status ? { status: input.status } : {}] };
  const [items, total, grouped, statuses, toDecideCount] = await prisma.$transaction(async tx => {
    const result = await Promise.all([
    tx.enterpriseJournalEntry.findMany({
      where,
      orderBy: [{ accountingDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: { journal: true, fiscalPeriod: true, _count: { select: { lines: true } } },
    }),
    tx.enterpriseJournalEntry.count({ where }),
    tx.enterpriseJournalEntry.groupBy({ by: ["functionalCurrencyCode", "status"], where, _sum: { totalDebit: true, totalCredit: true } }),
    tx.enterpriseJournalEntry.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    tx.enterpriseJournalEntry.count({ where: { AND: [searched, toDecide] } }),
    ]);
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const filteredTotals = grouped.flatMap(row => [
    { currencyCode: row.functionalCurrencyCode, status: row.status, metric: "debit", amount: row._sum.totalDebit?.toFixed() ?? "0" },
    { currencyCode: row.functionalCurrencyCode, status: row.status, metric: "credit", amount: row._sum.totalCredit?.toFixed() ?? "0" },
  ]);
  return { items, filteredTotals, statusTotals: financeViewTotals(statuses, { TO_DECIDE: toDecideCount }), pagination: { page: input.page, pageSize: input.pageSize, total, pageCount: Math.max(1, Math.ceil(total / input.pageSize)) } };
}
