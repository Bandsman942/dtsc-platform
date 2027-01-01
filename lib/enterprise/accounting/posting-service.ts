import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { PostingEvent } from "@/lib/enterprise/accounting/constants";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { assertFinanceReady } from "@/lib/enterprise/accounting/configuration-service";
import { resolveExchangeRate, snapshotExchangeRate } from "@/lib/enterprise/accounting/currency";
import { financeReference, idempotencyKey, money, publishFinanceEvent, sumDecimals } from "@/lib/enterprise/accounting/helpers";
import { getPostingPeriod } from "@/lib/enterprise/accounting/periods";
import { getPostingBuilderV2 } from "@/lib/enterprise/accounting/posting-registry-v2";
import type { PostingDocument, PostingLineDraft } from "@/lib/enterprise/accounting/posting-types";
import type { FrozenSupplierReturnDispatchBasis } from "@/lib/enterprise/accounting/supplier-return-fx-posting-basis";
import type { HistoricalSupplierReturnCreditBasis } from "@/lib/enterprise/accounting/supplier-return-fx-credit-posting-basis";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";
import { ensureSystemFiscalCalendarForDateTx } from "@/lib/enterprise/accounting/system-accounting-continuity";
import { capitalizeNonRecoverableAcquisitionCostTx } from "@/lib/enterprise/accounting/inventory-acquisition-cost-service";
import { assertAcquisitionJournalCorrectionAllowedTx } from "@/lib/enterprise/accounting/inventory-acquisition-cost-guards";
import { recordPostedTaxApplicationsTx } from "@/lib/enterprise/accounting/tax-engine";
import { onCompanyDayTx } from "@/lib/enterprise/accounting/company-day";

type PostingInput = {
  postingEvent: PostingEvent;
  sourceEntityType: string;
  sourceEntityId: string;
  postingVersion?: number;
};

function postingSemanticRequirements(document: PostingDocument) {
  const keys = new Set<string>();
  for (const line of document.lines) {
    if (!line.accountMappingKey.startsWith("ACCOUNT_ID:")) keys.add(line.accountMappingKey);
  }
  // Functional balance mappings are conditional by design. They are resolved
  // only if currency conversion creates an actual functional residual, so a
  // perfectly balanced FX transfer must not be blocked by unused gain/loss keys.
  return [...keys];
}

function postingStableKey(organizationId: string, input: PostingInput) {
  const postingVersion = input.postingVersion || 1;
  return idempotencyKey({ organizationId, ...input, postingVersion });
}

async function prepareFunctionalLines(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    sourceEntityType: string;
    sourceEntityId: string;
    accountingDate: Date;
    functionalCurrencyCode: string;
    lines: PostingLineDraft[];
    functionalBalanceMappings?: PostingDocument["functionalBalanceMappings"];
  },
) {
  const cache = new Map<string, Prisma.Decimal>();
  const prepared = [];
  for (const line of input.lines) {
    const account = await resolveSemanticPostingAccount(tx, {
      organizationId: input.organizationId,
      mappingKey: line.accountMappingKey,
      accountingDate: input.accountingDate,
    });
    const debitTransaction = new Prisma.Decimal(line.debit || 0);
    const creditTransaction = new Prisma.Decimal(line.credit || 0);
    const debitPositive = debitTransaction.gt(0);
    const creditPositive = creditTransaction.gt(0);
    if (debitTransaction.lt(0) || creditTransaction.lt(0) || debitPositive === creditPositive) {
      throw new EnterpriseAccountingError("POSTING_LINE_INVALID", 409, {
        mappingKey: line.accountMappingKey,
        debit: debitTransaction.toFixed(),
        credit: creditTransaction.toFixed(),
      });
    }
    const currencyPair = `${line.transactionCurrencyCode}:${input.functionalCurrencyCode}`;
    let rate = cache.get(currencyPair);
    if (!rate) {
      rate = await resolveExchangeRate(tx, {
        organizationId: input.organizationId,
        sourceCurrencyCode: line.transactionCurrencyCode,
        targetCurrencyCode: input.functionalCurrencyCode,
        rateDate: input.accountingDate,
      });
      cache.set(currencyPair, rate);
      await snapshotExchangeRate(tx, {
        organizationId: input.organizationId,
        sourceEntityType: input.sourceEntityType,
        sourceEntityId: input.sourceEntityId,
        sourceCurrencyCode: line.transactionCurrencyCode,
        targetCurrencyCode: input.functionalCurrencyCode,
        rateDate: input.accountingDate,
        rate,
        source: line.transactionCurrencyCode === input.functionalCurrencyCode ? "FUNCTIONAL" : "ENTERPRISE_RATE",
      });
    }
    const debit = money(debitTransaction.times(rate));
    const credit = money(creditTransaction.times(rate));
    prepared.push({
      ledgerAccountId: account.id,
      businessPartyId: line.businessPartyId || null,
      projectId: line.projectId || null,
      departmentId: line.departmentId || null,
      siteId: line.siteId || null,
      assetId: line.assetId || null,
      inventoryItemId: line.inventoryItemId || null,
      description: line.description,
      debit,
      credit,
      transactionCurrencyCode: line.transactionCurrencyCode,
      transactionAmount: new Prisma.Decimal(line.transactionAmount),
      exchangeRate: rate,
      functionalAmount: debit.gt(0) ? debit : credit,
    });
  }

  let totalDebit = money(sumDecimals(prepared.map((line) => line.debit)));
  let totalCredit = money(sumDecimals(prepared.map((line) => line.credit)));

  if (!totalDebit.equals(totalCredit) && input.functionalBalanceMappings) {
    const debitShortfall = totalDebit.lt(totalCredit);
    const difference = money(
      debitShortfall ? totalCredit.minus(totalDebit) : totalDebit.minus(totalCredit),
    );
    const mappingKey = debitShortfall
      ? input.functionalBalanceMappings.debitShortfall
      : input.functionalBalanceMappings.creditShortfall;
    const account = await resolveSemanticPostingAccount(tx, {
      organizationId: input.organizationId,
      mappingKey,
      accountingDate: input.accountingDate,
    });
    const zero = new Prisma.Decimal(0);
    prepared.push({
      ledgerAccountId: account.id,
      businessPartyId: null,
      projectId: null,
      departmentId: null,
      siteId: null,
      assetId: null,
      inventoryItemId: null,
      description: `Functional FX difference ${input.sourceEntityId}`,
      debit: debitShortfall ? difference : zero,
      credit: debitShortfall ? zero : difference,
      transactionCurrencyCode: input.functionalCurrencyCode,
      transactionAmount: difference,
      exchangeRate: new Prisma.Decimal(1),
      functionalAmount: difference,
    });
    totalDebit = money(sumDecimals(prepared.map((line) => line.debit)));
    totalCredit = money(sumDecimals(prepared.map((line) => line.credit)));
  }

  if (!totalDebit.equals(totalCredit)) {
    throw new EnterpriseAccountingError("POSTING_NOT_BALANCED", 409, {
      totalDebit: totalDebit.toFixed(),
      totalCredit: totalCredit.toFixed(),
    });
  }
  return { lines: prepared, totalDebit, totalCredit };
}

export async function postBusinessEventTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorUserId: string,
  input: PostingInput,
  options?: { supplierInvoiceTransition?: true; supplierCreditTransition?: true; inventoryTransferTransition?: true; cashVarianceQualification?: true; supplierClaimRefundTransition?: true; supplierClaimCompensationTransition?: true; supplierReturnHistoricalDispatch?: {requestId:string;revision:number;frozen:FrozenSupplierReturnDispatchBasis} },
) {
  const version = input.postingVersion || 1;
  const historicalDispatch=options?.supplierReturnHistoricalDispatch;
  if(historicalDispatch){
    if(input.postingEvent!=="INVENTORY_SUPPLIER_RETURN_VALUED"||version!==1||input.sourceEntityType!=="EnterpriseInventoryAccountingEvent")
      throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);
    const {assertFrozenSupplierReturnDispatchAuthorityTx}=await import("@/lib/enterprise/accounting/supplier-return-fx-frozen-basis");
    assertFrozenSupplierReturnDispatchAuthorityTx(tx,organizationId,actorUserId,historicalDispatch);
  }
  if (input.postingEvent === "SUPPLIER_CLAIM_COMPENSATION_POSTED" &&
      (!options?.supplierClaimCompensationTransition || version !== 1 || input.sourceEntityType !== "EnterpriseSupplierClaimCompensation"))
    throw new EnterpriseAccountingError("SUPPLIER_RETURN_COMPENSATION_DRAFT_CONFLICT",409);
  if (input.postingEvent === "SUPPLIER_RETURN_REFUND_CONFIRMED" && (!options?.supplierClaimRefundTransition || version !== 1 || input.sourceEntityType !== "EnterprisePayment")) throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_DOMAIN_WORKFLOW_REQUIRED",409);
  if (["INVENTORY_TRANSFER_DISPATCHED","INVENTORY_TRANSFER_RECEIVED"].includes(input.postingEvent) && (!options?.inventoryTransferTransition || version!==1 || input.sourceEntityType!=="EnterpriseInventoryTransferValuation")) throw new EnterpriseAccountingError("INVENTORY_TRANSFER_VALUATION_WORKFLOW_REQUIRED",409);
  const stableKey = postingStableKey(organizationId, input);
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${stableKey}))`);
  const existingBatch = await tx.enterprisePostingBatch.findUnique({
    where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: stableKey } },
  });
  if (existingBatch?.status === "COMPLETED") {
    const existingEntry = await tx.enterpriseJournalEntry.findFirst({
      where: { organizationId, idempotencyKey: stableKey },
      include: { lines: true },
    });
    if (!existingEntry) throw new EnterpriseAccountingError("POSTING_BATCH_ENTRY_MISSING", 409);
    return { batch: existingBatch, entry: existingEntry, idempotent: true, historicalSupplierReturnCreditBasis: undefined as HistoricalSupplierReturnCreditBasis | undefined };
  }
  if (input.postingEvent === "CASH_VARIANCE_POSTED" && (!options?.cashVarianceQualification || input.sourceEntityType !== "EnterpriseCashDiscrepancy" || version !== 1)) throw new EnterpriseAccountingError("CASH_VARIANCE_QUALIFICATION_REQUIRED", 409);
  if (existingBatch?.status === "PROCESSING") throw new EnterpriseAccountingError("POSTING_ALREADY_PROCESSING", 409);
  if(input.postingEvent==="FX_CLOSING_REVALUATION_POSTED" || input.sourceEntityType==="EnterpriseFxRevaluation") {
    const {assertNoPendingHistoricalFxRevaluationTx}=await import("@/lib/enterprise/accounting/supplier-return-credit-reconciliation");
    await assertNoPendingHistoricalFxRevaluationTx(tx,organizationId);
  }
  const batch = existingBatch
    ? await tx.enterprisePostingBatch.update({
        where: { id: existingBatch.id },
        data: { status: "PROCESSING", errorCode: null, errorMessage: null },
      })
    : await tx.enterprisePostingBatch.create({
        data: {
          organizationId,
          reference: financeReference("POST"),
          postingEvent: input.postingEvent,
          sourceEntityType: input.sourceEntityType,
          sourceEntityId: input.sourceEntityId,
          postingVersion: version,
          idempotencyKey: stableKey,
          status: "PROCESSING",
          createdByUserId: actorUserId,
        },
      });
  const builder = getPostingBuilderV2(input.postingEvent);
  const built = await builder(tx, {
    organizationId,
    sourceEntityType: input.sourceEntityType,
    sourceEntityId: input.sourceEntityId,
  });
  // Every builder gives the moment of its source: the entry belongs to the day that the company was living (#1527).
  const accountingDate = await onCompanyDayTx(tx, organizationId, built.accountingDate);
  const sameMoment = built.documentDate?.getTime() === built.accountingDate.getTime();
  const document: PostingDocument = {
    ...built,
    accountingDate,
    documentDate: sameMoment ? accountingDate : built.documentDate ? await onCompanyDayTx(tx, organizationId, built.documentDate) : built.documentDate,
  };
  if (document.organizationId !== organizationId || document.sourceEntityId !== input.sourceEntityId) {
    throw new EnterpriseAccountingError("POSTING_SOURCE_SCOPE_MISMATCH", 409);
  }

  // Nonrecoverable stock VAT must never be posted as a stand-alone journal:
  // only the canonical invoice transition also creates the payable and marks
  // the approved document POSTED in this same Serializable transaction.
  if (input.postingEvent === "SUPPLIER_CREDIT_NOTE_POSTED" && (!options?.supplierCreditTransition || version !== 1)) {
    const linked = await tx.enterpriseSupplierReturnRequest.findFirst({where:{organizationId,supplierCreditNoteId:input.sourceEntityId},select:{id:true}});
    if (linked) throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);
  }
  const capitalizeAcquisition = input.postingEvent === "SUPPLIER_INVOICE_POSTED" &&
    document.lines.some(line => line.accountMappingKey === "INVENTORY");
  if (capitalizeAcquisition && (version !== 1 || input.sourceEntityType !== "EnterpriseSupplierInvoice" || !options?.supplierInvoiceTransition)) {
    throw new EnterpriseAccountingError("SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED", 409);
  }
  if (document.sourceEntityType === "EnterpriseInventoryAccountingEvent" &&
      (version !== 1 || input.sourceEntityType !== document.sourceEntityType)) {
    await assertAcquisitionJournalCorrectionAllowedTx(tx, organizationId, document);
  }

  // The system-managed hidden ledger receives a deterministic calendar-year
  // calendar only while that DTSC system chart remains active. Existing
  // customer-managed fiscal years are never reopened or replaced.
  await ensureSystemFiscalCalendarForDateTx(tx, organizationId, actorUserId, document.accountingDate);

  const configuration = await assertFinanceReady(tx, organizationId, {
    asOf: document.accountingDate,
    requiredMappingKeys: postingSemanticRequirements(document),
    requiredJournalTypes: [document.journalType],
  });
  // Foreign supplier return journals must never silently use the market rate
  // or be posted outside the source workflow. Other events keep their
  // existing conversion policy.
  if(input.postingEvent==="INVENTORY_SUPPLIER_RETURN_VALUED" &&
    (document.currencyCode!==configuration.functionalCurrencyCode)!==Boolean(historicalDispatch))
    throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);
  const historicalCredit=input.postingEvent==="SUPPLIER_CREDIT_NOTE_POSTED"&&document.currencyCode!==configuration.functionalCurrencyCode
    ? await tx.enterpriseSupplierReturnRequest.findFirst({where:{organizationId,supplierCreditNoteId:input.sourceEntityId},select:{id:true}})
    : null;
  if(historicalCredit&&(!options?.supplierCreditTransition||version!==1||input.sourceEntityType!=="EnterpriseSupplierCreditNote"))
    throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);
  let historicalSupplierReturnCreditBasis:HistoricalSupplierReturnCreditBasis|undefined;
  const [period, journal] = await Promise.all([
    getPostingPeriod(tx, organizationId, document.accountingDate, { allowSoftClosed: !historicalDispatch && !historicalCredit }),
    tx.enterpriseJournal.findFirst({
      where: { organizationId, journalType: document.journalType, isActive: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  if (!journal) throw new EnterpriseAccountingError("POSTING_JOURNAL_REQUIRED", 409, { journalType: document.journalType });
  const prepared = historicalDispatch ? await (async()=>{
    if(period.status!=="OPEN") throw new EnterpriseAccountingError("FINANCE_PERIOD_CLOSED",409);
    const {prepareFrozenSupplierReturnDispatchLinesTx,persistSupplierReturnDispatchPostingSnapshotTx}=
      await import("@/lib/enterprise/accounting/supplier-return-fx-posting-basis");
    const result=await prepareFrozenSupplierReturnDispatchLinesTx(tx,organizationId,actorUserId,{
      ...historicalDispatch,eventId:input.sourceEntityId,document,
      functionalCurrencyCode:configuration.functionalCurrencyCode,
    });
    await persistSupplierReturnDispatchPostingSnapshotTx(tx,organizationId,input.sourceEntityId,result);
    return result;
  })() : historicalCredit ? await (async()=>{
    if(period.status!=="OPEN") throw new EnterpriseAccountingError("FINANCE_PERIOD_CLOSED",409);
    const {prepareHistoricalSupplierReturnCreditLinesTx,persistHistoricalSupplierReturnCreditSnapshotTx}=
      await import("@/lib/enterprise/accounting/supplier-return-fx-credit-posting-basis");
    const result=await prepareHistoricalSupplierReturnCreditLinesTx(tx,organizationId,{
      requestId:historicalCredit.id,creditId:input.sourceEntityId,document,functionalCurrencyCode:configuration.functionalCurrencyCode,
    });
    await persistHistoricalSupplierReturnCreditSnapshotTx(tx,organizationId,input.sourceEntityId,result);
    historicalSupplierReturnCreditBasis=result.basis;
    return result;
  })() : await prepareFunctionalLines(tx, {
    organizationId,
    sourceEntityType: input.sourceEntityType,
    sourceEntityId: input.sourceEntityId,
    accountingDate: document.accountingDate,
    functionalCurrencyCode: configuration.functionalCurrencyCode,
    lines: document.lines,
    functionalBalanceMappings: document.functionalBalanceMappings,
  });
  const {assertHistoricalFxLedgerActivityAllowedTx}=await import("@/lib/enterprise/accounting/supplier-return-credit-reconciliation");
  await assertHistoricalFxLedgerActivityAllowedTx(tx,organizationId,prepared.lines,historicalSupplierReturnCreditBasis?historicalCredit?.id:undefined);
  const entry = await tx.enterpriseJournalEntry.create({
    data: {
      organizationId,
      number: financeReference(journal.sequencePrefix || journal.code || "JE"),
      journalId: journal.id,
      fiscalPeriodId: period.id,
      accountingDate: document.accountingDate,
      documentDate: document.documentDate || null,
      reference: document.reference || null,
      description: document.description,
      sourceModule: document.sourceModule,
      sourceEntityType: document.sourceEntityType,
      sourceEntityId: document.sourceEntityId,
      postingEvent: input.postingEvent,
      postingVersion: version,
      idempotencyKey: stableKey,
      status: "POSTED",
      totalDebit: prepared.totalDebit,
      totalCredit: prepared.totalCredit,
      functionalCurrencyCode: configuration.functionalCurrencyCode,
      preparedByUserId: actorUserId,
      approvedByUserId: actorUserId,
      postedByUserId: actorUserId,
      postedAt: new Date(),
      lines: { create: prepared.lines },
    },
    include: { lines: true, journal: true, fiscalPeriod: true },
  });
  if (capitalizeAcquisition) {
    // Tax evidence and the journal are visible to the writer but none of
    // them can commit unless the exact stock supplement and payable succeed.
    const items = await tx.enterpriseSupplierInvoiceItem.findMany({
      where: { organizationId, supplierInvoiceId: input.sourceEntityId },
      select: { id: true, taxBreakdownJson: true, taxRecoveryRequested: true },
    });
    await recordPostedTaxApplicationsTx(tx, { organizationId, sourceEntityType: "EnterpriseSupplierInvoiceItem", currencyCode: document.currencyCode, items });
    await capitalizeNonRecoverableAcquisitionCostTx(tx, organizationId, actorUserId, {
      invoiceId: input.sourceEntityId, invoiceJournalId: entry.id, postingBatchId: batch.id,
    });
  }
  const completedBatch = await tx.enterprisePostingBatch.update({
    where: { id: batch.id },
    data: { status: "COMPLETED", completedAt: new Date() },
  });
  await publishFinanceEvent(tx, {
    organizationId,
    entityType: input.sourceEntityType,
    entityId: input.sourceEntityId,
    eventType: input.postingEvent,
    summary: `${input.postingEvent} posted as ${entry.number}`,
    actorUserId,
    toStatus: "POSTED",
    metadataJson: {
      journalEntryId: entry.id,
      postingVersion: version,
      total: prepared.totalDebit.toFixed(),
      currency: configuration.functionalCurrencyCode,
    },
  });
  return { batch: completedBatch, entry, idempotent: false, historicalSupplierReturnCreditBasis };
}

export async function recordPostingFailure(
  organizationId: string,
  actorUserId: string,
  input: PostingInput,
  error: unknown,
) {
  const version = input.postingVersion || 1;
  const stableKey = postingStableKey(organizationId, input);
  const accountingError = error instanceof EnterpriseAccountingError ? error : null;
  const errorCode = accountingError?.code || "POSTING_FAILED";
  const errorMessage = accountingError
    ? JSON.stringify(accountingError.details || {}).slice(0, 500)
    : error instanceof Error
      ? error.message.slice(0, 500)
      : "Unknown posting error";

  const updated = await prisma.enterprisePostingBatch.updateMany({
    where: { organizationId, idempotencyKey: stableKey, status: { not: "COMPLETED" } },
    data: { status: "FAILED", errorCode, errorMessage, completedAt: null },
  }).catch(() => ({ count: 0 }));

  if (!updated.count) {
    await prisma.enterprisePostingBatch.create({
      data: {
        organizationId,
        reference: financeReference("POST"),
        postingEvent: input.postingEvent,
        sourceEntityType: input.sourceEntityType,
        sourceEntityId: input.sourceEntityId,
        postingVersion: version,
        idempotencyKey: stableKey,
        status: "FAILED",
        errorCode,
        errorMessage,
        createdByUserId: actorUserId,
      },
    }).catch(() => undefined);
  }
}

export async function postBusinessEvent(
  organizationId: string,
  actorUserId: string,
  input: PostingInput,
) {
  try {
    return await prisma.$transaction(
      (tx) => postBusinessEventTx(tx, organizationId, actorUserId, input),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 },
    );
  } catch (error) {
    await recordPostingFailure(organizationId, actorUserId, input, error);
    throw error;
  }
}
