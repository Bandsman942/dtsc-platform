import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { journalEntryCreateSchema } from "@/lib/enterprise/accounting/schemas";
import { getFinanceConfiguration } from "@/lib/enterprise/accounting/currency";
import { isSycebnlRdcOrganization, SYCEBNL_QUALIFIED_TEMPLATE } from "@/lib/enterprise/accounting/sycebnl-qualified-template";

export const SYCEBNL_QUALIFIED_JOURNAL = "SYC-P";
export const SYCEBNL_QUALIFIED_SOURCE = "SYCEBNL_QUALIFIED";

const base = z.object({
  fiscalPeriodId: z.string().min(1),
  accountingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }).transform(value => new Date(value)),
  reference: z.string().trim().min(3).max(120),
  description: z.string().trim().min(12).max(500),
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
  amount: z.string().regex(/^(?:0|[1-9]\d{0,13})(?:\.\d{1,6})?$/).refine(value => /[1-9]/.test(value)),
});
const id = z.string().trim().min(1).max(120);
export const sycebnlQualifiedPostingSchema = z.discriminatedUnion("kind", [
  base.extend({ kind: z.literal("COST_OF_SALES"), basis: z.literal("SOLD_MERCHANDISE"), inventoryItemId: id }).strict(),
  base.extend({ kind: z.literal("GOODS_RECEIVED_CLEARING"), basis: z.literal("DOMESTIC_RECEIPT_WITHOUT_VAT_OR_INVOICE"), businessPartyId: id, inventoryItemId: id }).strict(),
  base.extend({ kind: z.literal("GOODS_RECEIVED_INVOICED"), basis: z.literal("FULL_MATCH_WITHOUT_VAT"), originalEntryId: id, businessPartyId: id }).strict(),
  base.extend({ kind: z.literal("ASSET_CLEARING"), basis: z.literal("PURCHASE_NOT_YET_CAPITALIZED"), assetId: id, businessPartyId: id, accountCode: z.enum(["2131", "2441", "2442"]) }).strict(),
  base.extend({ kind: z.literal("EXPENSE_CLEARING"), basis: z.literal("IDENTIFIED_DEBT_NOT_YET_RECORDED"), businessPartyId: id, creditorType: z.enum(["SUPPLIER", "EMPLOYEE", "OTHER"]), accountCode: z.literal("6281") }).strict(),
  base.extend({ kind: z.literal("EXPENSE_SETTLEMENT"), basis: z.enum(["FULL_PAYMENT","PARTIAL_PAYMENT"]), originalEntryId: id, businessPartyId: id, financialAccountId: id }).strict(),
  base.extend({ kind: z.literal("CASH_VARIANCE_EXPENSE"), basis: z.literal("FINAL_NON_RECOVERABLE_SHORTAGE"), financialAccountId: id }).strict(),
  base.extend({ kind: z.literal("CASH_VARIANCE_INCOME"), basis: z.literal("FINAL_SURPLUS_BELONGING_TO_ENTITY"), financialAccountId: id }).strict(),
]);

export type SycebnlQualifiedPosting = z.infer<typeof sycebnlQualifiedPostingSchema>;
const debtAccounts = { SUPPLIER: "4011", EMPLOYEE: "4286", OTHER: "4712" } as const;
type SignedAccount = readonly [code: string, side: "D" | "C"];

// Caller holds the original-entry lock inside a Serializable transaction.
// Active drafts reserve capacity; reversed entries have a compensating entry.
export async function assertSycebnlSettlementCapacity(tx: Prisma.TransactionClient, organizationId:string, originalEntryId:string, originalAmount:Prisma.Decimal, amount:Prisma.Decimal, excludeEntryId?:string) {
  const existing=await tx.enterpriseJournalEntry.aggregate({where:{organizationId,sourceModule:SYCEBNL_QUALIFIED_SOURCE,sourceEntityType:"EXPENSE_SETTLEMENT",sourceEntityId:originalEntryId,status:{in:["DRAFT","PENDING_APPROVAL","APPROVED","POSTED"]},...(excludeEntryId?{id:{not:excludeEntryId}}:{})},_sum:{totalDebit:true,totalCredit:true}});
  const used=existing._sum.totalDebit??new Prisma.Decimal(0),credits=existing._sum.totalCredit??new Prisma.Decimal(0);
  if(!originalAmount.gt(0)||!amount.gt(0)||used.lt(0)||!used.eq(credits)||used.plus(amount).gt(originalAmount))throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_ORIGINAL_MISMATCH",409);
}

export async function prepareSycebnlQualifiedDraft(tx: Prisma.TransactionClient, organizationId: string, input: SycebnlQualifiedPosting) {
  const [organization, chart, journal, configuration] = await Promise.all([
    tx.organization.findUnique({ where: { id: organizationId }, select: { sectorCode: true, country: true } }),
    tx.enterpriseChartOfAccounts.findFirst({ where: { organizationId, status: "ACTIVE", templateCode: SYCEBNL_QUALIFIED_TEMPLATE } }),
    tx.enterpriseJournal.findFirst({ where: { organizationId, code: SYCEBNL_QUALIFIED_JOURNAL, isActive: true, requiresApproval: true } }),
    getFinanceConfiguration(tx, organizationId),
  ]);
  if (!isSycebnlRdcOrganization(organization) || !chart || !journal || input.accountingDate < new Date("2024-01-01")) {
    throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_PLAN_REQUIRED", 409);
  }
  if (input.currencyCode !== configuration.functionalCurrencyCode) {
    throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_CURRENCY_REQUIRED", 409);
  }

  const linkedEntryId = "originalEntryId" in input ? input.originalEntryId : null;
  const sourceId = linkedEntryId ?? ("assetId" in input ? input.assetId : input.reference.toUpperCase());
  const sourceKind = input.kind.startsWith("CASH_VARIANCE_") ? "CASH_VARIANCE" : input.kind;
  const partialSettlement = input.kind === "EXPENSE_SETTLEMENT" && input.basis === "PARTIAL_PAYMENT";
  const fingerprint = createHash("sha256").update(JSON.stringify(partialSettlement ? [sourceKind, sourceId, input.reference.normalize("NFKC").toUpperCase()] : [sourceKind, sourceId])).digest("hex");
  const idempotencyKey = `sycebnl:v1:${fingerprint}`;
  if (await tx.enterpriseJournalEntry.findUnique({ where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } } })) {
    throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_DOCUMENT_ALREADY_RECORDED", 409);
  }

  const financial = "financialAccountId" in input
    ? await tx.enterpriseFinancialAccount.findFirst({
      where: { id: input.financialAccountId, organizationId, status: "ACTIVE", archivedAt: null, currencyCode: input.currencyCode },
      include: { ledgerAccount: true },
    })
    : null;
  if ("financialAccountId" in input) {
    const allowedCashCode = input.currencyCode === "CDF" ? "571" : "572";
    const validCash = financial?.accountType === "CASH" && financial.ledgerAccount.code === allowedCashCode;
    const validBank = input.kind === "EXPENSE_SETTLEMENT" && financial?.accountType === "BANK"
      && input.currencyCode === "CDF" && financial.ledgerAccount.code === "5211";
    if (!financial || financial.ledgerAccount.chartId !== chart.id || (!validCash && !validBank)) {
      throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_FINANCIAL_ACCOUNT_INVALID", 409);
    }
  }

  let originalDebtCode: string | undefined;
  if (linkedEntryId && "businessPartyId" in input) {
    const receipt = input.kind === "GOODS_RECEIVED_INVOICED";
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseJournalEntry" WHERE id = ${linkedEntryId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const original = await tx.enterpriseJournalEntry.findFirst({
      where: {
        organizationId, id: linkedEntryId, status: "POSTED", sourceModule: SYCEBNL_QUALIFIED_SOURCE,
        sourceEntityType: receipt ? "GOODS_RECEIVED_CLEARING" : "EXPENSE_CLEARING", journalId: journal.id,
        accountingDate: { lte: input.accountingDate },
      },
      include: { lines: { include: { ledgerAccount: true } } },
    });
    const allowedCodes = receipt ? ["4081"] : Object.values(debtAccounts);
    const debts = original?.lines.filter(line => allowedCodes.includes(line.ledgerAccount.code)
      && line.ledgerAccount.chartId === chart.id && line.credit.gt(0)) ?? [];
    const debt = debts.length === 1 ? debts[0] : undefined;
    if (!original || original.functionalCurrencyCode !== input.currencyCode || !original.totalDebit.eq(original.totalCredit)
      || !debt || !debt.debit.eq(0) || !debt.transactionAmount?.eq(debt.credit) || debt.businessPartyId !== input.businessPartyId || debt.transactionCurrencyCode !== input.currencyCode
      || (partialSettlement ? !debt.credit.gt(input.amount) : !debt.credit.eq(input.amount))) {
      throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_ORIGINAL_MISMATCH", 409);
    }
    if(input.kind==="EXPENSE_SETTLEMENT")await assertSycebnlSettlementCapacity(tx,organizationId,linkedEntryId,debt.credit,new Prisma.Decimal(input.amount));
    originalDebtCode = debt.ledgerAccount.code;
  }

  let accounts: readonly SignedAccount[];
  switch (input.kind) {
    case "COST_OF_SALES": accounts = [["6032", "D"], ["321", "C"]]; break;
    case "GOODS_RECEIVED_CLEARING": accounts = [["6021", "D"], ["4081", "C"], ["321", "D"], ["6032", "C"]]; break;
    case "GOODS_RECEIVED_INVOICED": accounts = [["4081", "D"], ["4011", "C"]]; break;
    case "ASSET_CLEARING": accounts = [[input.accountCode, "D"], [input.accountCode === "2131" ? "4811" : "4812", "C"]]; break;
    case "EXPENSE_CLEARING": accounts = [[input.accountCode, "D"], [debtAccounts[input.creditorType], "C"]]; break;
    case "EXPENSE_SETTLEMENT":
      if (!originalDebtCode || !financial) throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_ORIGINAL_MISMATCH", 409);
      accounts = [[originalDebtCode, "D"], [financial.ledgerAccount.code, "C"]]; break;
    case "CASH_VARIANCE_EXPENSE":
    case "CASH_VARIANCE_INCOME":
      if (!financial) throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_FINANCIAL_ACCOUNT_INVALID", 409);
      accounts = input.kind === "CASH_VARIANCE_EXPENSE"
        ? [["658", "D"], [financial.ledgerAccount.code, "C"]]
        : [[financial.ledgerAccount.code, "D"], ["7588", "C"]];
      break;
  }

  const ledger = await tx.enterpriseLedgerAccount.findMany({
    where: { organizationId, chartId: chart.id, code: { in: accounts.map(([code]) => code) }, isActive: true, archivedAt: null, allowDirectPosting: true },
  });
  const ledgerByCode = new Map(ledger.map(account => [account.code, account.id]));
  const lines = accounts.map(([code, side]) => {
    const ledgerAccountId = ledgerByCode.get(code);
    if (!ledgerAccountId) throw new EnterpriseAccountingError("SYCEBNL_QUALIFIED_ACCOUNT_REQUIRED", 409, { code });
    return {
      ledgerAccountId,
      businessPartyId: "businessPartyId" in input ? input.businessPartyId : undefined,
      inventoryItemId: "inventoryItemId" in input ? input.inventoryItemId : undefined,
      assetId: "assetId" in input ? input.assetId : undefined,
      siteId: financial?.siteId ?? undefined,
      debit: side === "D" ? input.amount : "0",
      credit: side === "C" ? input.amount : "0",
      transactionCurrencyCode: input.currencyCode,
      analyticReference: input.basis,
    };
  });
  return journalEntryCreateSchema.parse({
    journalId: journal.id, fiscalPeriodId: input.fiscalPeriodId, accountingDate: input.accountingDate,
    reference: input.reference, description: input.description, sourceModule: SYCEBNL_QUALIFIED_SOURCE,
    sourceEntityType: input.kind, sourceEntityId: linkedEntryId ?? fingerprint, idempotencyKey, lines,
  });
}
