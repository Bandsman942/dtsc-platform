import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { writeApiLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeBusinessDateRange, financeListParams } from "@/lib/enterprise/accounting/http";
import { prisma } from "@/lib/prisma";
import { businessPartyIdsNamed, businessPartyNames, financeViewTotals, settlementIsLate } from "@/lib/enterprise/accounting/finance-list-context";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";

type Params = { params: Promise<{ organizationId: string }> };
const BALANCE_VIEWS = ["TO_DUE", "D1_30", "D31_60", "D61_90", "D90_PLUS"] as const;

function startOfUtcDay(value = new Date()) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function addUtcDays(value: Date, days: number) {
  const copy = new Date(value);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function ageingWhere(value: string | null, overdue: boolean): Prisma.EnterpriseReceivableWhereInput {
  const today = startOfUtcDay();
  if (overdue) return { status: "OPEN", dueDate: { lt: today } };
  if (value === "TO_DUE") return { status: "OPEN", OR: [{ dueDate: null }, { dueDate: { gte: today } }] };
  if (value === "D1_30") return { status: "OPEN", dueDate: { gte: addUtcDays(today, -30), lt: today } };
  if (value === "D31_60") return { status: "OPEN", dueDate: { gte: addUtcDays(today, -60), lt: addUtcDays(today, -30) } };
  if (value === "D61_90") return { status: "OPEN", dueDate: { gte: addUtcDays(today, -90), lt: addUtcDays(today, -60) } };
  if (value === "D90_PLUS") return { status: "OPEN", dueDate: { lt: addUtcDays(today, -90) } };
  return {};
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_RECEIVABLES", "view");
  if (!auth.ok) return auth.response;
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;

  const { page, pageSize, search, status } = financeListParams(req);
  const retailScope = await retailFinanceReadSiteScope(organizationId, auth.session.userId, "VIEW_SALES");
  const siteReceivableScope: Prisma.EnterpriseReceivableWhereInput | null = retailScope === null ? null : {
    OR: [
      { salesInvoice: { retailCheckout: { is: null } } },
      { salesInvoice: { retailCheckout: { is: { siteId: { in: retailScope } } } } },
    ],
  };
  const url = new URL(req.url);
  const overdue = url.searchParams.get("overdue") === "true";
  const ageBucket = url.searchParams.get("ageBucket");
  const recordId = url.searchParams.get("recordId")?.trim() || undefined;
  const businessPartyId = url.searchParams.get("businessPartyId")?.trim() || undefined;
  const currencyCode = url.searchParams.get("currencyCode")?.trim().toUpperCase() || undefined;
  const hasAgeFilter = overdue || Boolean(ageBucket);
  const ageFilter = ageingWhere(ageBucket, overdue);

  const partyIds = await businessPartyIdsNamed(organizationId, search);

  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseReceivableWhereInput = {
    organizationId,
    ...((dates.from || dates.to) ? { dueDate: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    ...(siteReceivableScope ? { AND: [siteReceivableScope] } : {}),
    ...(recordId ? { id: recordId } : {}),
    ...(businessPartyId ? { businessPartyId } : {}),
    ...(currencyCode ? { currencyCode } : {}),
    ...(search ? { salesInvoice: { OR: [
      { number: { contains: search, mode: "insensitive" } },
      { notes: { contains: search, mode: "insensitive" } },
      { businessPartyId: { in: partyIds } },
    ] } } : {}),
  };
  const where: Prisma.EnterpriseReceivableWhereInput = { AND: [searched, !hasAgeFilter && status ? { status } : {}, ageFilter] };
  const today = startOfUtcDay();
  const [items, total, openByCurrency, overdueByCurrency, filtered, statuses, late, ...ageing] = await prisma.$transaction(async tx => {
    const result = await Promise.all([
    tx.enterpriseReceivable.findMany({
      where,
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { salesInvoice: true, _count: { select: { paymentAllocations: true, allocations: true } } },
    }),
    tx.enterpriseReceivable.count({ where }),
    tx.enterpriseReceivable.groupBy({
      by: ["currencyCode"],
      where: { organizationId, status: "OPEN", ...(siteReceivableScope ? { AND: [siteReceivableScope] } : {}) },
      _sum: { outstandingAmount: true },
      _count: { _all: true },
    }),
    tx.enterpriseReceivable.groupBy({
      by: ["currencyCode"],
      where: { organizationId, status: "OPEN", dueDate: { lt: today }, ...(siteReceivableScope ? { AND: [siteReceivableScope] } : {}) },
      _sum: { outstandingAmount: true },
      _count: { _all: true },
    }),
    tx.enterpriseReceivable.groupBy({ by: ["currencyCode"], where, _sum: { originalAmount: true, outstandingAmount: true } }),
    tx.enterpriseReceivable.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    tx.enterpriseReceivable.count({ where: { AND: [searched, ageingWhere(null, true)] } }),
    ...BALANCE_VIEWS.map((view) => tx.enterpriseReceivable.count({ where: { AND: [searched, ageingWhere(view, false)] } })),
    ]);
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "receivables", page, overdue, ageBucket } });
  const names = await businessPartyNames(organizationId, items.map((item) => item.businessPartyId));
  return NextResponse.json({
    items: items.map((item) => ({ ...item, partyName: names.get(item.businessPartyId) || null, isLate: settlementIsLate(item, today, ["OPEN"]) })),
    statusTotals: financeViewTotals(statuses, { LATE: late, ...Object.fromEntries(BALANCE_VIEWS.map((view, index) => [view, ageing[index]])) }),
    pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    metrics: { openByCurrency, overdueByCurrency },
    filteredTotals: filtered.flatMap(row => [
      { currencyCode: row.currencyCode, metric: "original", amount: row._sum.originalAmount?.toFixed() ?? "0" },
      { currencyCode: row.currencyCode, metric: "outstanding", amount: row._sum.outstandingAmount?.toFixed() ?? "0" },
    ]),
  });
}
