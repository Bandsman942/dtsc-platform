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

export function consolePaymentWhere(input: { paymentStatus?: PaymentStatus; search?: string | null; from?: string | null; until?: string | null }): Prisma.PaymentWhereInput {
  const search = normalizeConsoleSearch(input.search);
  const range = consoleInterval(input.from, input.until);
  return {
    ...(input.paymentStatus === "PAID" ? { paidAt: range } : { createdAt: range }),
    ...(input.paymentStatus ? { status: input.paymentStatus } : {}),
    ...(search ? { OR: [{ reference: { contains: search, mode: "insensitive" } }, { providerReference: { contains: search, mode: "insensitive" } }, { user: { OR: [{ email: { contains: search, mode: "insensitive" } }, { name: { contains: search, mode: "insensitive" } }] } }] } : {}),
  };

}
