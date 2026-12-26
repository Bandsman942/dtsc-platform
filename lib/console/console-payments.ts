import { PaymentStatus, Prisma } from "@prisma/client";
import { offerText } from "@/lib/billing/offer-text";
import { prisma } from "@/lib/prisma";

/** A payment belongs to a company directly, or through the contract it settles. */
export const paymentInclude = {
  user: { select: { id: true, name: true, email: true } },
  subscription: { select: { plan: { select: { name: true, nameEn: true } } } },
  organization: { select: { id: true, name: true, deletedAt: true } },
  organizationSubscription: { select: { plan: { select: { name: true, nameEn: true } }, organization: { select: { id: true, name: true, deletedAt: true } } } },
  invoice: { select: { number: true, status: true } },
} satisfies Prisma.PaymentInclude;

type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

/** Without a language, as in an export, the offer keeps its French name. */
export function consolePaymentItem(payment: PaymentRow, locale?: "fr" | "en") {
  const plan = payment.organizationSubscription?.plan || payment.subscription?.plan || null;
  const organization = payment.organization || payment.organizationSubscription?.organization || null;
  return {
    id: payment.id,
    reference: payment.reference,
    provider: payment.provider,
    providerReference: payment.providerReference,
    status: payment.status as string,
    amount: payment.amount.toFixed(2),
    currency: payment.currency,
    planName: plan && offerText(plan, locale).name,
    payerName: payment.user.name,
    payerEmail: payment.user.email,
    organization: organization ? { id: organization.id, name: organization.name, open: !organization.deletedAt } : null,
    invoiceNumber: payment.invoice?.number || null,
    invoiceStatus: payment.invoice?.status as string | undefined ?? null,
    createdAt: payment.createdAt.toISOString(),
    paidAt: payment.paidAt?.toISOString() || null,
  };
}

export type ConsolePaymentItem = ReturnType<typeof consolePaymentItem>;

export const PAYMENT_OUTCOMES = ["RECEIVED", "PENDING", "FAILED", "CANCELED"] as const;
export type PaymentOutcome = (typeof PAYMENT_OUTCOMES)[number];
export type PaymentTotal = { currency: string; outcome: PaymentOutcome; count: number; amount: string };

const OUTCOME: Record<PaymentStatus, PaymentOutcome> = { PAID: "RECEIVED", ACCEPTED: "RECEIVED", PENDING: "PENDING", FAILED: "FAILED", CANCELED: "CANCELED" };

/** One total per currency and outcome. Two currencies are never added together. */
export async function paymentTotals(where: Prisma.PaymentWhereInput): Promise<PaymentTotal[]> {
  const rows = await prisma.payment.groupBy({ by: ["currency", "status"], where, _sum: { amount: true }, _count: { _all: true } });
  const totals = new Map<string, { currency: string; outcome: PaymentOutcome; count: number; sum: Prisma.Decimal }>();
  for (const row of rows) {
    const outcome = OUTCOME[row.status];
    const key = `${row.currency}:${outcome}`;
    const total = totals.get(key) || { currency: row.currency, outcome, count: 0, sum: new Prisma.Decimal(0) };
    totals.set(key, { ...total, count: total.count + row._count._all, sum: total.sum.plus(row._sum.amount || 0) });
  }
  return [...totals.values()]
    .sort((a, b) => PAYMENT_OUTCOMES.indexOf(a.outcome) - PAYMENT_OUTCOMES.indexOf(b.outcome) || a.currency.localeCompare(b.currency))
    .map(({ sum, ...total }) => ({ ...total, amount: sum.toFixed(2) }));
}
