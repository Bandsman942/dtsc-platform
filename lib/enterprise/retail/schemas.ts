import { Prisma } from "@prisma/client";
import { z } from "zod";
import { MOBILE_MONEY_FEE_COLLECTION_MODES, MOBILE_MONEY_TRANSACTION_TYPES, RETAIL_CLOSE_ACCOUNT_TYPES, RETAIL_TENDER_METHODS, TELCO_TOPUP_STATUSES } from "@/lib/enterprise/retail/constants";

const money = z.coerce.number().finite().nonnegative().max(1_000_000_000_000);
const positiveMoney = z.coerce.number().finite().positive().max(1_000_000_000_000);
const currency = z.string().trim().min(3).max(3).transform((value) => value.toUpperCase());
const phone = z.string().trim().min(5).max(40);
const id = z.string().trim().min(1).max(240);
const idempotencyKey = z.string().trim().min(8).max(180);

export const retailSaleQuantitySchema = z.union([z.number().finite(), z.string().trim().max(64)]).refine(value => {
  if (typeof value === "string" && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return false;
  const approximate = Number(value);
  return Number.isFinite(approximate) && approximate > 0 && approximate <= 1_000_000 && new Prisma.Decimal(value).decimalPlaces() <= 6;
}, "INVENTORY_PHYSICAL_QUANTITY_PRECISION").transform(Number);

export const retailProviderUpsertSchema = z.object({
  providerCode: z.string().trim().min(2).max(40).transform((value) => value.toUpperCase().replace(/[^A-Z0-9_]/g, "_")),
  label: z.string().trim().min(2).max(120),
  providerType: z.enum(["MOBILE_MONEY", "TELCO", "BOTH"]),
  mobileMoneyFloatAccountId: id.optional().nullable(),
  telcoFloatAccountId: id.optional().nullable(),
  settingsJson: z.record(z.string(), z.unknown()).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const retailSaleCreateSchema = z.object({
  warehouseId: id,
  storageLocationId: id.optional().nullable(),
  siteId: id.optional().nullable(),
  customerBusinessPartyId: id.optional().nullable(),
  currencyCode: currency,
  soldAt: z.coerce.date().optional(),
  idempotencyKey,
  lines: z.array(z.object({
    catalogItemId: id,
    inventoryItemId: id.optional().nullable(),
    stockLotId: id.optional().nullable(),
    quantity: retailSaleQuantitySchema,
    commercialQuantity: retailSaleQuantitySchema.optional(),
    commercialUnitId: id.optional(),
    conversionVersion: z.number().int().positive().max(2147483647).optional(),
    unitPrice: money,
    discountAmount: money.default(0),
    taxAmount: money.default(0),
  }).refine(line=>[line.commercialQuantity,line.commercialUnitId,line.conversionVersion].every(value=>value===undefined)||[line.commercialQuantity,line.commercialUnitId,line.conversionVersion].every(value=>value!==undefined),"INVENTORY_UNIT_CONVERSION_REQUIRED")).min(1).max(200),
  tenders: z.array(z.object({
    methodType: z.enum(RETAIL_TENDER_METHODS),
    financialAccountId: id.optional().nullable(),
    storedValueAccountId: id.optional().nullable(),
    amount: positiveMoney,
    reference: z.string().trim().max(160).optional().nullable(),
  }).superRefine((tender, ctx) => {
    if (tender.methodType === "STORE_CREDIT") {
      if (!tender.storedValueAccountId || tender.financialAccountId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Un avoir magasin exige un compte de crédit client, sans compte financier." });
      }
    } else if (!tender.financialAccountId || tender.storedValueAccountId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Choisissez un compte financier valide pour ce paiement." });
    }
  })).min(1).max(8),
}).superRefine((input, ctx) => {
  const seenAccounts = new Set<string>();
  input.tenders.forEach((tender, index) => {
    const source = `${tender.methodType === "STORE_CREDIT" ? "STORED" : "FINANCE"}:${tender.storedValueAccountId || tender.financialAccountId}`;
    if (seenAccounts.has(source)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Utilisez une seule ligne de paiement par compte financier.",
        path: ["tenders", index, "financialAccountId"],
      });
    }
    seenAccounts.add(source);
  });
});

export const retailSaleReverseSchema = z.object({
  revision: z.coerce.number().int().positive(),
  reason: z.string().trim().min(3).max(1000),
});

export const mobileMoneyCreateSchema = z.object({
  providerCode: z.string().trim().min(2).max(40).transform((value) => value.toUpperCase()),
  transactionType: z.enum(MOBILE_MONEY_TRANSACTION_TYPES),
  customerPhone: phone,
  currencyCode: currency,
  principalAmount: positiveMoney,
  customerFeeAmount: money.default(0),
  providerCommissionAmount: money.default(0),
  feeCollectionMode: z.enum(MOBILE_MONEY_FEE_COLLECTION_MODES).default("NONE"),
  cashAccountId: id,
  floatAccountId: id.optional().nullable(),
  externalReference: z.string().trim().max(160).optional().nullable(),
  occurredAt: z.coerce.date().optional(),
  idempotencyKey,
});

export const mobileMoneyReverseSchema = retailSaleReverseSchema;

export const telcoTopupCreateSchema = z.object({
  providerCode: z.string().trim().min(2).max(40).transform((value) => value.toUpperCase()),
  destinationPhone: phone,
  catalogItemId: id.optional().nullable(),
  offerLabel: z.string().trim().min(2).max(200),
  currencyCode: currency,
  saleAmount: positiveMoney,
  operatorCost: money,
  tenderFinancialAccountId: id,
  operatorFloatAccountId: id.optional().nullable(),
  externalReference: z.string().trim().max(160).optional().nullable(),
  status: z.enum(TELCO_TOPUP_STATUSES).default("SUCCESS"),
  failureReason: z.string().trim().max(500).optional().nullable(),
  occurredAt: z.coerce.date().optional(),
  idempotencyKey,
}).superRefine((input, ctx) => {
  if (input.operatorCost > input.saleAmount) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Le coût opérateur ne peut pas dépasser le prix de vente.", path: ["operatorCost"] });
  if (input.status === "FAILED" && !input.failureReason) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Précisez la raison de l’échec.", path: ["failureReason"] });
});

export const telcoTopupReverseSchema = retailSaleReverseSchema;

export const retailDailyCloseCreateSchema = z.object({
  businessDate: z.coerce.date(),
  siteId: id.optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  approverUserId: id.optional(),
  idempotencyKey,
  lines: z.array(z.object({
    financialAccountId: id,
    accountType: z.enum(RETAIL_CLOSE_ACCOUNT_TYPES),
    cashSessionId: id.optional(),
    cashSessionRevision: z.coerce.number().int().positive().optional(),
    expectedSessionAmount: z.coerce.number().finite().min(-1_000_000_000_000).max(1_000_000_000_000).optional(),
    declaredBalance: money,
    varianceReason: z.string().trim().max(1000).optional().nullable(),
    denominations: z.array(z.object({ denomination: positiveMoney, quantity: z.coerce.number().int().nonnegative().max(1_000_000) })).max(40).optional().default([]),
  })).min(1).max(30),
}).superRefine((input, ctx) => {
  if (input.lines.some((line) => line.accountType === "CASH") && !input.approverUserId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["approverUserId"],
      message: "Choisissez le validateur Finance qui contrôlera les caisses de cette clôture.",
    });
  }
});

export const retailDailyCloseDecisionSchema = z.object({
  revision: z.coerce.number().int().positive(),
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().max(1000).optional().nullable(),
}).superRefine((input, ctx) => {
  if (input.decision === "REJECT" && !input.reason) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Précisez le motif du refus.", path: ["reason"] });
});
