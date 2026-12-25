import type { Prisma } from "@prisma/client";

/** What a person can narrow the movements to. A till, a Mobile Money counter or a payment write their own detailed types (#1389). */
export const TREASURY_MOVEMENT_FAMILIES = ["PAYMENT", "TRANSFER", "FUNDING", "FUNDING_REVERSAL", "TILL", "MOBILE_MONEY_COUNTER"] as const;

const FAMILY_FILTERS: Record<string, Prisma.EnterpriseTreasuryTransactionWhereInput> = {
  PAYMENT: { paymentId: { not: null } },
  TILL: { transactionType: { startsWith: "RETAIL_POS_" } },
  MOBILE_MONEY_COUNTER: { OR: [{ transactionType: { contains: "MOBILE_MONEY_" } }, { transactionType: { contains: "TELCO_TOPUP_" } }] },
};

/** One family, or one detailed type. A family stands apart, so that it never replaces the search of the person. */
export function treasuryMovementFilter(type: string | undefined): Prisma.EnterpriseTreasuryTransactionWhereInput {
  if (!type) return {};
  return FAMILY_FILTERS[type] ? { AND: [FAMILY_FILTERS[type]] } : { transactionType: type };
}
