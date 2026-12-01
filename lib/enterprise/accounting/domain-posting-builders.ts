import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import type { PostingDocument } from "@/lib/enterprise/accounting/posting-registry";
import { verifySupplierReturnCreditTx } from "@/lib/enterprise/accounting/supplier-return-credit-reconciliation";
import { resolveEnterpriseBusinessDate } from "@/lib/enterprise/business-context";

export async function buildSupplierCreditNotePosting(tx: Prisma.TransactionClient, input: { organizationId: string; sourceEntityType: string; sourceEntityId: string }): Promise<PostingDocument> {
  const credit = await tx.enterpriseSupplierCreditNote.findFirst({ where: { id: input.sourceEntityId, organizationId: input.organizationId, status: { in: ["APPROVED", "POSTED"] } }, include: { supplierInvoice: true } });
  if (!credit) throw new EnterpriseAccountingError("SUPPLIER_CREDIT_NOTE_NOT_POSTABLE", 409);

  const items = await tx.enterpriseSupplierCreditNoteItem.findMany({ where: { organizationId: input.organizationId, supplierCreditNoteId: credit.id } });
  if (!items.length) throw new EnterpriseAccountingError("SUPPLIER_CREDIT_LINES_REQUIRED", 409);
  const linkedReturn = await verifySupplierReturnCreditTx(tx, input.organizationId, credit, items);
  const originalIds = items.map((line) => line.sourceInvoiceItemId).filter((id): id is string => Boolean(id));
  if (originalIds.length !== items.length) throw new EnterpriseAccountingError("SUPPLIER_CREDIT_ORIGIN_REQUIRED", 409);
  const originals = await tx.enterpriseSupplierInvoiceItem.findMany({
    where: { organizationId: input.organizationId, supplierInvoiceId: credit.supplierInvoiceId, id: { in: originalIds } },
    select: { id: true, expenseAccountId: true },
  });
  if (originals.length !== new Set(originalIds).size) throw new EnterpriseAccountingError("SUPPLIER_CREDIT_ORIGIN_INVALID", 409);
  const originById = new Map(originals.map((item) => [item.id, item]));
  const lines: PostingDocument["lines"] = [];
  const payableReduction=linkedReturn?.settlementPayableAmount ?? credit.grandTotal;
  const claimAmount=linkedReturn?.settlementClaimAmount ?? new Prisma.Decimal(0);
  if(payableReduction.lt(0)||claimAmount.lt(0)||!payableReduction.plus(claimAmount).equals(credit.grandTotal)) throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);
  if(payableReduction.gt(0)) lines.push({ accountMappingKey: "ACCOUNTS_PAYABLE", description: `Payable credit ${credit.number}`, debit: payableReduction, transactionCurrencyCode: credit.currencyCode, transactionAmount: payableReduction, businessPartyId: credit.supplierInvoice.businessPartyId, projectId: credit.supplierInvoice.projectId });
  if(claimAmount.gt(0)) lines.push({accountMappingKey:"SUPPLIER_RETURN_CLAIMS",description:`Supplier return claim ${credit.number}`,debit:claimAmount,transactionCurrencyCode:credit.currencyCode,transactionAmount:claimAmount,businessPartyId:credit.supplierInvoice.businessPartyId,projectId:credit.supplierInvoice.projectId});
  for (const item of items) {
    const original = originById.get(item.sourceInvoiceItemId!);
    if (!original) throw new EnterpriseAccountingError("SUPPLIER_CREDIT_ORIGIN_INVALID", 409);
    const baseKey = credit.supplierInvoice.purchaseReceiptId ? "GOODS_RECEIVED_CLEARING"
      : credit.supplierInvoice.assetId ? "FIXED_ASSET"
      : original.expenseAccountId ? `ACCOUNT_ID:${original.expenseAccountId}` : "OPERATING_EXPENSE";
    lines.push({ accountMappingKey: baseKey, description: `Supplier credit ${credit.number}: ${item.description}`,
      credit: linkedReturn && !item.taxRecoveryRequested && item.taxAmount.gt(0) ? item.totalAmount : item.netAmount, transactionCurrencyCode: credit.currencyCode, transactionAmount: linkedReturn && !item.taxRecoveryRequested && item.taxAmount.gt(0) ? item.totalAmount : item.netAmount,
      businessPartyId: credit.supplierInvoice.businessPartyId, projectId: credit.supplierInvoice.projectId,
      assetId: credit.supplierInvoice.assetId });
    if (item.taxAmount.gt(0) && !(linkedReturn && !item.taxRecoveryRequested)) lines.push({ accountMappingKey: item.taxRecoveryRequested ? "TAX_RECEIVABLE" : linkedReturn ? "GOODS_RECEIVED_CLEARING" : credit.supplierInvoice.purchaseReceiptId ? "INVENTORY"
        : credit.supplierInvoice.assetId ? "FIXED_ASSET" : baseKey,
      description: `Supplier tax reversal ${credit.number}: ${item.description}`,
      credit: item.taxAmount, transactionCurrencyCode: credit.currencyCode, transactionAmount: item.taxAmount,
      businessPartyId: credit.supplierInvoice.businessPartyId, projectId: credit.supplierInvoice.projectId,
      assetId: credit.supplierInvoice.assetId });
  }
  return { organizationId: input.organizationId, journalType: "PURCHASES", accountingDate: credit.creditDate,
    documentDate: credit.creditDate, reference: credit.number, description: `Supplier credit note ${credit.number}`,
    sourceModule: "FINANCE_PAYABLES", sourceEntityType: "EnterpriseSupplierCreditNote", sourceEntityId: credit.id,
    currencyCode: credit.currencyCode, lines };
}

export async function buildExpensePosting(tx: Prisma.TransactionClient, input: { organizationId: string; sourceEntityType: string; sourceEntityId: string }): Promise<PostingDocument> {
  const expense = await tx.enterpriseExpense.findFirst({ where: { id: input.sourceEntityId, organizationId: input.organizationId, status: "APPROVED", accountedAt: null }, include: { budgetLine: true } });
  if (!expense || ["SUPPLIER_INVOICE_PROJECTION", "ALREADY_ACCOUNTED"].includes(expense.accountingTreatment)) throw new EnterpriseAccountingError("EXPENSE_NOT_DIRECTLY_POSTABLE", 409);
  if (expense.purchaseId || expense.supplierId || ["STOCK_PURCHASE", "FIXED_ASSET", "TAX_PAYMENT"].includes(expense.category || "")) throw new EnterpriseAccountingError("EXPENSE_REQUIRES_SPECIALIZED_ACCOUNTING", 409);
  let expenseAccountKey = "OPERATING_EXPENSE";
  if (expense.budgetLine?.accountCode) {
    const account = await tx.enterpriseLedgerAccount.findFirst({ where: { organizationId: input.organizationId, code: expense.budgetLine.accountCode, isActive: true, archivedAt: null, allowDirectPosting: true, accountType: { in: ["EXPENSE", "OTHER_EXPENSE"] } }, select: { id: true } });
    if (!account) throw new EnterpriseAccountingError("EXPENSE_BUDGET_ACCOUNT_NOT_POSTABLE", 409);
    expenseAccountKey = `ACCOUNT_ID:${account.id}`;
  }
  const counterpart = expense.accountingTreatment === "EMPLOYEE_REIMBURSEMENT" ? "EMPLOYEE_PAYABLE" : "EXPENSE_CLEARING";
  return {
    organizationId: input.organizationId,
    journalType: "GENERAL",
    accountingDate: expense.expenseDate,
    documentDate: expense.expenseDate,
    reference: expense.reference,
    description: `Expense ${expense.reference}`,
    sourceModule: "BUDGETS_EXPENSES",
    sourceEntityType: "EnterpriseExpense",
    sourceEntityId: expense.id,
    currencyCode: expense.currency,
    lines: [
      { accountMappingKey: expenseAccountKey, description: expense.title, debit: expense.amount, transactionCurrencyCode: expense.currency, transactionAmount: expense.amount, departmentId: expense.departmentId, siteId: expense.siteId },
      { accountMappingKey: counterpart, description: expense.title, credit: expense.amount, transactionCurrencyCode: expense.currency, transactionAmount: expense.amount, departmentId: expense.departmentId, siteId: expense.siteId },
    ],
  };
}

/** Settle the liability created by a directly posted expense using the canonical
 * payment and treasury transaction. The charge is NEVER booked again here. */
export async function buildExpenseSettlementPosting(tx: Prisma.TransactionClient, input: { organizationId: string; sourceEntityType: string; sourceEntityId: string }): Promise<PostingDocument> {
  const payment = await tx.enterprisePayment.findFirst({ where: { id: input.sourceEntityId, organizationId: input.organizationId, paymentType: "EXPENSE_SETTLEMENT", direction: "OUTBOUND", status: { in: ["CONFIRMED", "RECONCILED"] } }, include: { expense: true } });
  if (!payment?.expense || !payment.financialAccountId || !payment.expense.accountedAt || !payment.expense.journalEntryId || payment.expense.supplierInvoiceId || payment.expense.purchaseId || payment.expense.supplierId) throw new EnterpriseAccountingError("EXPENSE_SETTLEMENT_NOT_POSTABLE", 409);
  const account = await tx.enterpriseFinancialAccount.findFirst({ where: { id: payment.financialAccountId, organizationId: input.organizationId, status: "ACTIVE", archivedAt: null }, select: { ledgerAccountId: true, accountType: true } });
  if (!account) throw new EnterpriseAccountingError("PAYMENT_FINANCIAL_ACCOUNT_REQUIRED", 409);
  const counterpart = payment.expense.accountingTreatment === "EMPLOYEE_REIMBURSEMENT" ? "EMPLOYEE_PAYABLE" : "EXPENSE_CLEARING";
  return {
    organizationId: input.organizationId,
    journalType: account.accountType === "CASH" ? "CASH" : account.accountType === "MOBILE_MONEY" ? "MOBILE_MONEY" : "BANK",
    accountingDate: payment.paymentDate,
    documentDate: payment.paymentDate,
    reference: payment.number,
    description: `Expense settlement ${payment.expense.reference}`,
    sourceModule: "FINANCE_PAYMENTS",
    sourceEntityType: "EnterprisePayment",
    sourceEntityId: payment.id,
    currencyCode: payment.currencyCode,
    lines: [
      { accountMappingKey: counterpart, description: payment.expense.title, debit: payment.amount, transactionCurrencyCode: payment.currencyCode, transactionAmount: payment.amount, departmentId: payment.expense.departmentId, siteId: payment.expense.siteId },
      { accountMappingKey: `ACCOUNT_ID:${account.ledgerAccountId}`, description: payment.expense.title, credit: payment.amount, transactionCurrencyCode: payment.currencyCode, transactionAmount: payment.amount, departmentId: payment.expense.departmentId, siteId: payment.expense.siteId },
    ],
  };
}

export async function buildPayrollPosting(tx: Prisma.TransactionClient, input: { organizationId: string; sourceEntityType: string; sourceEntityId: string }): Promise<PostingDocument> {
  const run = await tx.enterprisePayrollRun.findFirst({ where: { id: input.sourceEntityId, organizationId: input.organizationId, status: "APPROVED" }, include: { payrollPeriod: true } });
  if (!run) throw new EnterpriseAccountingError("PAYROLL_RUN_NOT_POSTABLE", 409);
  const lines: PostingDocument["lines"] = [
    { accountMappingKey: "PAYROLL_EXPENSE", description: `Payroll ${run.reference}`, debit: run.grossAmount, transactionCurrencyCode: run.currency, transactionAmount: run.grossAmount },
    { accountMappingKey: "PAYROLL_PAYABLE", description: `Payroll net liability ${run.reference}`, credit: run.netAmount, transactionCurrencyCode: run.currency, transactionAmount: run.netAmount },
  ];
  const retained = run.grossAmount.minus(run.netAmount);
  if (retained.gt(0)) lines.push({ accountMappingKey: "PAYROLL_WITHHOLDING_PAYABLE", description: `Payroll withholding ${run.reference}`, credit: retained, transactionCurrencyCode: run.currency, transactionAmount: retained });
  return { organizationId: input.organizationId, journalType: "PAYROLL", accountingDate: run.payrollPeriod.payDate || run.payrollPeriod.periodEnd, documentDate: run.payrollPeriod.periodEnd, reference: run.reference, description: `Payroll ${run.reference}`, sourceModule: "HR_PAYROLL", sourceEntityType: "EnterprisePayrollRun", sourceEntityId: run.id, currencyCode: run.currency, lines };
}

export async function buildInventoryAccountingPosting(tx: Prisma.TransactionClient, input: { organizationId: string; sourceEntityType: string; sourceEntityId: string }, kind: "RECEIPT" | "ISSUE" | "LOSS" | "SUPPLIER_RETURN" | "CUSTODY_RECOVERY"): Promise<PostingDocument> {
  const event = await tx.enterpriseInventoryAccountingEvent.findFirst({ where: { id: input.sourceEntityId, organizationId: input.organizationId, status: { in: ["PENDING", "APPROVED", "POSTED"] }, eventType: kind } });
  if (!event) throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_EVENT_NOT_POSTABLE", 409);
  const sourceMovement = await tx.enterpriseStockMovement.findFirst({
    where: { organizationId: input.organizationId, id: event.stockMovementId },
    select: { movementType:true, direction:true, sourceEntityType:true, sourceEntityId:true, quantity:true, inventoryItemId:true, warehouseId:true, stockLotId:true, inventoryItem: { select: { catalogItem: { select: { code: true, name: true } } } }, warehouse: { select: { siteId: true } } },
  });
  // A direct posting request must enforce the same transfer boundary as the valuation APIs.
  if (sourceMovement && (sourceMovement.movementType === "TRANSFER_IN" || sourceMovement.movementType === "TRANSFER_OUT" || sourceMovement.sourceEntityType === "EnterpriseStockTransfer")) throw new EnterpriseAccountingError("INVENTORY_TRANSFER_VALUATION_WORKFLOW_REQUIRED",409);
  if (kind === "LOSS" && sourceMovement?.movementType !== "LOT_WRITE_OFF") throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_EVENT_NOT_POSTABLE",409);
  if (kind === "ISSUE" && ["LOT_WRITE_OFF", "SUPPLIER_RETURN_OUT"].includes(sourceMovement?.movementType || "")) throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_EVENT_NOT_POSTABLE",409);
  if (kind === "SUPPLIER_RETURN") {
    if (!sourceMovement || sourceMovement.movementType !== "SUPPLIER_RETURN_OUT" || sourceMovement.direction !== "OUT" || sourceMovement.sourceEntityType !== "EnterpriseSupplierReturnRequest" || !sourceMovement.sourceEntityId) throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_EVENT_NOT_POSTABLE",409);
    const request = await tx.enterpriseSupplierReturnRequest.findFirst({ where: { organizationId: input.organizationId, id: sourceMovement.sourceEntityId, status: { in: ["APPROVED","DISPATCHED","RECONCILED"] } } });
    if (!request || (request.dispatchMovementId && request.dispatchMovementId !== event.stockMovementId) || (request.dispatchAccountingEventId && request.dispatchAccountingEventId !== event.id) ||
      request.inventoryItemId !== event.inventoryItemId || request.inventoryItemId !== sourceMovement.inventoryItemId || request.warehouseId !== sourceMovement.warehouseId || request.stockLotId !== sourceMovement.stockLotId ||
      Boolean(request.exactTotalCostBasis)!==Boolean(event.exactTotalCostBasis) || !request.quantity.equals(event.quantity) || !request.quantity.equals(sourceMovement.quantity) || !request.totalCost.equals(event.totalCost) || !request.unitCost.equals(event.unitCost) || request.currencyCode !== event.currencyCode) throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_EVENT_NOT_POSTABLE",409);
  }
  if (kind !== "CUSTODY_RECOVERY" && sourceMovement?.movementType === "CUSTODY_RECOVERY_IN") throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_EVENT_NOT_POSTABLE",409);
  if (kind === "CUSTODY_RECOVERY") {
    if(event.status!=="APPROVED"||event.journalEntryId||!sourceMovement||sourceMovement.movementType!=="CUSTODY_RECOVERY_IN"||sourceMovement.direction!=="IN"||sourceMovement.sourceEntityType!=="EnterpriseInventoryReturnRecoveryAssessment"||!sourceMovement.sourceEntityId)throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_EVENT_NOT_POSTABLE",409);
    const appraisal=await tx.enterpriseInventoryReturnRecoveryAssessment.findFirst({where:{organizationId:input.organizationId,id:sourceMovement.sourceEntityId,status:"APPROVED",custody:{status:"QUARANTINED"}},include:{custody:{include:{originalMovement:true}}}});
    const original=appraisal?.custody.originalMovement;
    if(!appraisal||!original||appraisal.custodyRevision!==appraisal.custody.revision||original.inventoryItemId!==event.inventoryItemId||original.inventoryItemId!==sourceMovement.inventoryItemId||original.warehouseId!==sourceMovement.warehouseId||original.stockLotId!==sourceMovement.stockLotId||!appraisal.quantity.equals(event.quantity)||!event.quantity.equals(sourceMovement.quantity)||!appraisal.proposedRecoveryAmount.equals(event.totalCost)||!event.quantity.times(event.unitCost).equals(event.totalCost)||appraisal.currencyCode!==event.currencyCode)throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_EVENT_NOT_POSTABLE",409);
    const origin=await tx.enterpriseJournalEntry.findFirst({where:{organizationId:input.organizationId,id:appraisal.originalIssueJournalId,status:"POSTED",sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:appraisal.originalIssueEventId,postingEvent:"INVENTORY_ISSUE_VALUED"}});
    if(!origin)throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_EVENT_NOT_POSTABLE",409);
  }
  const catalog = sourceMovement?.inventoryItem?.catalogItem;
  // Store the business designation in the immutable journal at posting time.
  // Technical source and inventory IDs remain on the structured dimensions.
  const article = sourceMovement?.inventoryItemId === event.inventoryItemId && catalog
    ? [catalog.name, catalog.code].filter(Boolean).join(" · ")
    : "";
  const narrative = article ? `${kind} catalog ${article}` : `${kind} catalog unavailable`;
  const recovery = kind === "CUSTODY_RECOVERY";
  const receipt = kind === "RECEIPT";
  const accountingDate = kind === "SUPPLIER_RETURN" || recovery ? new Date((await resolveEnterpriseBusinessDate(tx, input.organizationId, event.createdAt)) + "T00:00:00.000Z") : event.createdAt;
  return {
    organizationId: input.organizationId,
    journalType: "INVENTORY",
    accountingDate,
    documentDate: accountingDate,
    reference: event.stockMovementId,
    description: narrative,
    sourceModule: "FINANCE_INVENTORY",
    sourceEntityType: "EnterpriseInventoryAccountingEvent",
    sourceEntityId: event.id,
    currencyCode: event.currencyCode,
    lines: [
      { accountMappingKey: receipt || recovery ? "INVENTORY" : kind === "SUPPLIER_RETURN" ? "GOODS_RECEIVED_CLEARING" : kind === "LOSS" ? "OPERATING_EXPENSE" : "COST_OF_SALES", description: narrative, debit: event.totalCost, transactionCurrencyCode: event.currencyCode, transactionAmount: event.totalCost, inventoryItemId: event.inventoryItemId, siteId: sourceMovement?.warehouse.siteId },
      { accountMappingKey: recovery ? "COST_OF_SALES" : receipt ? "GOODS_RECEIVED_CLEARING" : "INVENTORY", description: narrative, credit: event.totalCost, transactionCurrencyCode: event.currencyCode, transactionAmount: event.totalCost, inventoryItemId: event.inventoryItemId, siteId: sourceMovement?.warehouse.siteId },
    ],
  };
}

export async function buildAssetCapitalizationPosting(tx: Prisma.TransactionClient, input: { organizationId: string; sourceEntityType: string; sourceEntityId: string }): Promise<PostingDocument> {
  const profile = await tx.enterpriseAssetAccountingProfile.findFirst({ where: { id: input.sourceEntityId, organizationId: input.organizationId, status: "ACTIVE" } });
  if (!profile) throw new EnterpriseAccountingError("ASSET_PROFILE_NOT_POSTABLE", 409);
  return {
    organizationId: input.organizationId,
    journalType: "ASSETS",
    accountingDate: profile.inServiceDate,
    documentDate: profile.inServiceDate,
    reference: profile.assetId,
    description: `Asset capitalization ${profile.assetId}`,
    sourceModule: "FINANCE_ASSETS",
    sourceEntityType: "EnterpriseAssetAccountingProfile",
    sourceEntityId: profile.id,
    currencyCode: profile.currencyCode,
    lines: [
      { accountMappingKey: `ACCOUNT_ID:${profile.assetAccountId}`, description: `Capitalized asset ${profile.assetId}`, debit: profile.originalCost, transactionCurrencyCode: profile.currencyCode, transactionAmount: profile.originalCost, assetId: profile.assetId },
      { accountMappingKey: "ASSET_CLEARING", description: `Asset capitalization clearing ${profile.assetId}`, credit: profile.originalCost, transactionCurrencyCode: profile.currencyCode, transactionAmount: profile.originalCost, assetId: profile.assetId },
    ],
  };
}


export async function buildFundingOperationPosting(
  tx: Prisma.TransactionClient,
  input: { organizationId: string; sourceEntityType: string; sourceEntityId: string },
): Promise<PostingDocument> {
  const funding = await tx.enterpriseFundingOperation.findFirst({
    where: { id: input.sourceEntityId, organizationId: input.organizationId, status: "CONFIRMED" },
    include: { financialAccount: true, counterpartyLedgerAccount: true },
  });
  if (!funding) throw new EnterpriseAccountingError("FUNDING_OPERATION_NOT_POSTABLE", 409);
  const journalType = funding.financialAccount.accountType === "CASH"
    ? "CASH"
    : funding.financialAccount.accountType === "MOBILE_MONEY"
      ? "MOBILE_MONEY"
      : funding.financialAccount.accountType === "CLEARING"
        ? "GENERAL"
        : "BANK";
  const counterpart = funding.fundingType === "CAPITAL_CONTRIBUTION"
    ? "EQUITY_CAPITAL"
    : funding.fundingType === "LOAN_DRAW"
      ? "BORROWINGS"
      : funding.counterpartyLedgerAccountId
        ? `ACCOUNT_ID:${funding.counterpartyLedgerAccountId}`
        : null;
  if (!counterpart) throw new EnterpriseAccountingError("FUNDING_COUNTERPART_ACCOUNT_REQUIRED", 409);
  if (funding.fundingType === "SHAREHOLDER_ADVANCE" && funding.counterpartyLedgerAccount?.accountType !== "LIABILITY") {
    throw new EnterpriseAccountingError("FUNDING_COUNTERPART_ACCOUNT_INVALID", 409);
  }
  return {
    organizationId: input.organizationId,
    journalType,
    accountingDate: funding.operationDate,
    documentDate: funding.operationDate,
    reference: funding.reference || funding.number,
    description: `Funding ${funding.number}`,
    sourceModule: "FINANCE_TREASURY",
    sourceEntityType: "EnterpriseFundingOperation",
    sourceEntityId: funding.id,
    currencyCode: funding.currencyCode,
    lines: [
      {
        accountMappingKey: `ACCOUNT_ID:${funding.financialAccount.ledgerAccountId}`,
        description: `Funding received ${funding.number}`,
        debit: funding.amount,
        transactionCurrencyCode: funding.currencyCode,
        transactionAmount: funding.amount,
      },
      {
        accountMappingKey: counterpart,
        description: `Funding counterpart ${funding.number}`,
        credit: funding.amount,
        transactionCurrencyCode: funding.currencyCode,
        transactionAmount: funding.amount,
      },
    ],
  };
}

export async function buildBankChargePosting(tx: Prisma.TransactionClient, input: { organizationId: string; sourceEntityType: string; sourceEntityId: string }): Promise<PostingDocument> {
  const transaction = await tx.enterpriseTreasuryTransaction.findFirst({ where: { id: input.sourceEntityId, organizationId: input.organizationId, transactionType: "BANK_CHARGE", direction: "OUTBOUND", status: "CONFIRMED" }, include: { financialAccount: true } });
  if (!transaction) throw new EnterpriseAccountingError("BANK_CHARGE_NOT_POSTABLE", 409);
  return { organizationId: input.organizationId, journalType: "BANK", accountingDate: transaction.transactionDate, documentDate: transaction.transactionDate, reference: transaction.reference, description: `Bank charge ${transaction.reference || transaction.id}`, sourceModule: "FINANCE_BANK", sourceEntityType: "EnterpriseTreasuryTransaction", sourceEntityId: transaction.id, currencyCode: transaction.currencyCode, lines: [
    { accountMappingKey: "BANK_CHARGES", description: "Bank charge", debit: transaction.amount, transactionCurrencyCode: transaction.currencyCode, transactionAmount: transaction.amount },
    { accountMappingKey: `ACCOUNT_ID:${transaction.financialAccount.ledgerAccountId}`, description: "Bank charge", credit: transaction.amount, transactionCurrencyCode: transaction.currencyCode, transactionAmount: transaction.amount },
  ] };
}
