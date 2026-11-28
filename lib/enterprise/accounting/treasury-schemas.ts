import { z } from "zod";
import { physicalCountRowsSchema } from "@/lib/enterprise/accounting/physical-count";
import { bankStatementBalanceIssues } from "@/lib/enterprise/accounting/bank-statement-balance-validation";

const currency = z.string().trim().regex(/^[A-Z]{3}$/);
const id = z.string().cuid();
const amount = z.union([z.string(), z.number()]).transform(String).refine((value) => /^-?\d+(\.\d{1,6})?$/.test(value));
const positiveAmount = amount.refine((value) => Number(value) > 0, { message: "Amount must be positive" });
const date = z.coerce.date();
const revision = z.coerce.number().int().positive();

export const financialAccountCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  accountType: z.enum(["CASH", "BANK", "MOBILE_MONEY", "CLEARING"]),
  currencyCode: currency,
  maskedReference: z.string().trim().max(120).optional(),
  openingBalance: amount.default("0"),
  ledgerAccountId: id,
  responsibleUserId: id.optional(),
  siteId: id.optional(),
  settingsJson: z.record(z.string(), z.unknown()).optional(),
});

export const financialAccountUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  maskedReference: z.string().trim().max(120).nullable().optional(),
  responsibleUserId: id.nullable().optional(),
  siteId: id.nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  revision,
}).refine((value) => Object.keys(value).some((key) => key !== "revision"), { message: "At least one editable field is required" });

export const financialAccountArchiveSchema = z.object({
  reason: z.string().trim().min(4).max(1000),
  revision,
});

const accountTransferBaseSchema = z.object({
  sourceFinancialAccountId: id,
  targetFinancialAccountId: id,
  sourceAmount: positiveAmount,
  transferDate: date,
});

export const accountTransferPreviewSchema = accountTransferBaseSchema.refine(
  (value) => value.sourceFinancialAccountId !== value.targetFinancialAccountId,
  { message: "Transfer accounts must differ" },
);

export const accountTransferSchema = accountTransferBaseSchema.extend({
  approverUserId: id,
}).refine(
  (value) => value.sourceFinancialAccountId !== value.targetFinancialAccountId,
  { message: "Transfer accounts must differ" },
);

export const transferTransitionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("APPROVE"), revision }),
  z.object({ action: z.literal("REJECT"), revision, reason: z.string().trim().min(4).max(1000) }),
  z.object({ action: z.literal("CONFIRM"), revision }),
]);

const fundingOperationBaseSchema = z.object({
  fundingType: z.enum(["CAPITAL_CONTRIBUTION", "SHAREHOLDER_ADVANCE", "LOAN_DRAW"]),
  financialAccountId: id,
  cashSessionId: id.optional(),
  amount: positiveAmount,
  operationDate: date,
  reference: z.string().trim().max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  counterpartyLedgerAccountId: id.optional(),
  approverUserId: id,
  idempotencyKey: z.string().trim().min(8).max(200).optional(),
});

export const fundingOperationCreateSchema = fundingOperationBaseSchema.superRefine((value, ctx) => {
  if (value.fundingType === "SHAREHOLDER_ADVANCE" && !value.counterpartyLedgerAccountId) {
    ctx.addIssue({ code: "custom", path: ["counterpartyLedgerAccountId"], message: "Shareholder advance liability account is required" });
  }
  if (value.fundingType !== "SHAREHOLDER_ADVANCE" && value.counterpartyLedgerAccountId) {
    ctx.addIssue({ code: "custom", path: ["counterpartyLedgerAccountId"], message: "Counterpart account is only allowed for shareholder advances" });
  }
});

export const fundingOperationTransitionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("APPROVE"), revision }),
  z.object({ action: z.literal("REJECT"), revision, reason: z.string().trim().min(4).max(1000) }),
  z.object({ action: z.literal("CONFIRM"), revision }),
]);

export const fundingOperationReverseSchema = z.object({
  revision,
  reason: z.string().trim().min(4).max(1000),
  accountingDate: date,
  cashSessionId: id.optional(),
});
export const cashSessionOpenSchema = z.object({ financialAccountId: id, openingAmount: amount, siteId: id.optional() });
export const cashCloseSchema = z.object({ countedClosingAmount: amount, closingReason: z.string().trim().min(3).max(1000).optional(), counts: z.array(z.object({ denomination: amount, quantity: z.coerce.number().int().nonnegative().max(1000000) })).max(100), revision });
export const cashValidateSchema = z.object({ approve: z.boolean(), reason: z.string().trim().min(1).max(1000).optional(), revision }).superRefine((value, ctx) => {
  if (!value.approve && (!value.reason || value.reason.length < 4)) {
    ctx.addIssue({ code: "custom", path: ["reason"], message: "Le motif de refus doit contenir au moins 4 caractères." });
  }
});
export const bankStatementSchema = z.object({ financialAccountId: id, reference: z.string().trim().min(1).max(120), statementDate: date, periodStart: date, periodEnd: date, currencyCode: currency, openingBalance: amount, closingBalance: amount, privateDocumentId: id.optional(), lines: z.array(z.object({ transactionDate: date, valueDate: date.optional(), description: z.string().trim().min(1).max(500), reference: z.string().trim().max(200).optional(), counterparty: z.string().trim().max(200).optional(), debit: amount.default("0"), credit: amount.default("0"), runningBalance: amount.optional() })).min(1).max(10000) }).superRefine((input,ctx)=>{ for(const issue of bankStatementBalanceIssues(input)) ctx.addIssue({code:"custom",path:issue.line?["lines",issue.line-1,issue.field]:[issue.field],message:issue.code}); });
export const reconciliationCreateSchema = z.object({ financialAccountId: id, bankStatementId: id.optional(), periodStart: date, periodEnd: date, physicalCounts: physicalCountRowsSchema.optional(), physicalCount: z.string().regex(/^\d{1,14}(\.\d{1,6})?$/).optional(), evidenceReference: z.string().trim().min(3).max(200).optional(), attest: z.literal(true).optional() });
export const reconciliationMatchSchema = z.object({ bankStatementLineId: id.optional(), paymentId: id.optional(), treasuryTransactionId: id.optional(), journalEntryId: id.optional(), matchedAmount: amount }).refine((v) => Boolean(v.bankStatementLineId || v.paymentId || v.treasuryTransactionId || v.journalEntryId));
export const reconciliationCompleteSchema = z.object({ revision });
export const closePrepareSchema = z.object({ fiscalPeriodId: id });
export const closeTransitionSchema = z.object({ action: z.enum(["SUBMIT", "APPROVE", "CLOSE", "REOPEN"]), reason: z.string().trim().min(3).max(1000).optional(), revision }).superRefine((v, ctx) => { if (v.action === "REOPEN" && !v.reason) ctx.addIssue({ code: "custom", path: ["reason"], message: "Reason required" }); });
export const statementGenerateSchema = z.object({ statementType: z.enum(["TRIAL_BALANCE", "GENERAL_LEDGER", "JOURNALS", "INCOME_STATEMENT", "BALANCE_SHEET", "CASH_FLOW", "AR_AGING", "AP_AGING", "TREASURY", "BUDGET_VS_ACTUAL", "TAX", "ASSET_REGISTER", "INVENTORY_VALUATION"]), periodStart: date, periodEnd: date, currencyCode: currency, publish: z.boolean().optional() });
export const inventoryReceiptValuationSchema = z.union([
  z.object({ unitCost: amount, totalCost: z.never().optional(), currencyCode: currency }),
  z.object({
    totalCost: positiveAmount.refine(value => /^\d{1,14}(\.\d{1,6})?$/.test(value)),
    unitCost: z.never().optional(),
    currencyCode: currency,
  }),
]);
export const inventoryIssueValuationSchema = z.object({ currencyCode: currency });
export const expensePostingSchema = z.object({ accountingTreatment: z.enum(["DIRECT_EXPENSE", "EMPLOYEE_REIMBURSEMENT", "PETTY_CASH"]), revision });
export const assetProfileSchema = z.object({ capitalizationSourceType: z.string().trim().min(2).max(80), capitalizationSourceId: id.optional(), currencyCode: currency, originalCost: amount, residualValue: amount, usefulLifeMonths: z.coerce.number().int().min(1).max(1200), inServiceDate: date, assetAccountId: id, accumulatedDepreciationAccountId: id, depreciationExpenseAccountId: id });
export const assetDisposalSchema = z.object({ disposalDate: date, proceedsAmount: amount, proceedsCurrencyCode: currency, reason: z.string().trim().min(3).max(1000) });
