import type { Prisma, PaymentStatus } from "@prisma/client";
import { normalizeConsoleSearch } from "./console-pagination";

export function consoleInterval(from?: string | null, until?: string | null) {
  if (!from && !until) return undefined;
  const gte = from ? new Date(from) : undefined;
  const lte = until ? new Date(until) : undefined;
  if ((gte && !Number.isFinite(gte.getTime())) || (lte && !Number.isFinite(lte.getTime())) || (gte && lte && gte > lte)) {
    return { gt: new Date(0), lt: new Date(0) };
  }
  return { gte, lte };
}

/** The payments of a company: paid in its name, or for one of its contracts. */
export function companyPayments(organizationId: string): Prisma.PaymentWhereInput {
  return { OR: [{ organizationId }, { organizationSubscription: { organizationId } }] };
}

export function consolePaymentWhere(input: { paymentStatus?: PaymentStatus; search?: string | null; from?: string | null; until?: string | null; organizationId?: string | null }): Prisma.PaymentWhereInput {
  const search = normalizeConsoleSearch(input.search);
  const range = consoleInterval(input.from, input.until);
  const term = { contains: search, mode: "insensitive" as const };
  return {
    ...(input.paymentStatus === "PAID" ? { paidAt: range } : { createdAt: range }),
    ...(input.paymentStatus ? { status: input.paymentStatus } : {}),
    AND: [
      ...(input.organizationId ? [companyPayments(input.organizationId)] : []),
      ...(search ? [{ OR: [
        { reference: term }, { providerReference: term },
        { user: { OR: [{ email: term }, { name: term }] } },
        { organization: { name: term } }, { organizationSubscription: { organization: { name: term } } },
      ] }] : []),
    ],
  };
}
