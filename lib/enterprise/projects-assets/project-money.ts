import { Prisma } from "@prisma/client";
import { getEnterpriseAccountingAccess } from "@/lib/enterprise/accounting/access";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

export type ProjectMoney = { currency: string; count: number; total: string; paid: string; outstanding: string };
/** An invoice that exists for the accounts: a draft or a cancelled one is not money yet. */
const COUNTED = ["ISSUED", "POSTED", "PARTIALLY_PAID", "OVERDUE", "PAID"];

type Group = { currencyCode: string; _count: { _all: number }; _sum: { grandTotal: Prisma.Decimal | null; amountPaid: Prisma.Decimal | null; amountCredited: Prisma.Decimal | null; outstandingAmount: Prisma.Decimal | null } };
const rows = (groups: Group[]): ProjectMoney[] => groups.map(({ currencyCode, _count, _sum }) => ({
  currency: currencyCode,
  count: _count._all,
  // What the customer or the supplier agreed to in the end: a credit note takes its part away.
  total: new Prisma.Decimal(_sum.grandTotal ?? 0).minus(_sum.amountCredited ?? 0).toFixed(2),
  paid: (_sum.amountPaid ?? new Prisma.Decimal(0)).toFixed(2),
  outstanding: (_sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(2),
}));

/**
 * The invoices attached to a project, one line for each currency and never a margin: wages and expenses without an
 * invoice are not in it. `null` says that this person may not read them. Someone limited to some shops reads nothing
 * here: a total that leaves invoices out would be a false one.
 */
export async function readProjectMoney(session: SessionPayload, organizationId: string, projectId: string): Promise<{ customers: ProjectMoney[] | null; suppliers: ProjectMoney[] | null }> {
  const [receivables, payables] = await Promise.all([
    getEnterpriseAccountingAccess({ session, organizationId, moduleCode: "FINANCE_RECEIVABLES", action: "view" }),
    getEnterpriseAccountingAccess({ session, organizationId, moduleCode: "FINANCE_PAYABLES", action: "view" }),
  ]);
  if ((!receivables && !payables) || (await retailFinanceReadSiteScope(organizationId, session.userId, "VIEW_SALES")) !== null) return { customers: null, suppliers: null };
  const where = { organizationId, projectId, archivedAt: null, status: { in: COUNTED } };
  const read = { by: ["currencyCode" as const], where, _count: { _all: true as const }, _sum: { grandTotal: true as const, amountPaid: true as const, amountCredited: true as const, outstandingAmount: true as const }, orderBy: { currencyCode: "asc" as const } };
  const [customers, suppliers] = await Promise.all([
    receivables ? prisma.enterpriseSalesInvoice.groupBy(read) : null,
    payables ? prisma.enterpriseSupplierInvoice.groupBy(read) : null,
  ]);
  return { customers: customers && rows(customers), suppliers: suppliers && rows(suppliers) };
}
