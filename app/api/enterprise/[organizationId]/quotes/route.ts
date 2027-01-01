import { commercialAmountTotals, commercialPageTotals, commercialStatusCount } from "@/lib/enterprise/common/analytics";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { quoteCreateSchema } from "@/lib/enterprise/crm-sales/schemas";
import { createEnterpriseQuote } from "@/lib/enterprise/crm-sales/service";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "SALES_QUOTES_ORDERS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") || 20) || 20));
  const search = url.searchParams.get("search")?.trim() || "";
  const status = url.searchParams.get("status")?.trim().toUpperCase() || "";
  const id = url.searchParams.get("id")?.trim() || "";
  const businessPartyId = url.searchParams.get("businessPartyId")?.trim() || "";
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  const allowedStatuses = new Set(["DRAFT","SENT","ACCEPTED","REJECTED","EXPIRED","CONVERTED","CANCELLED"]);
  if (status && !allowedStatuses.has(status)) {
    return NextResponse.json({ error: "SALES_STATUS_INVALID", message: "Sélectionnez un statut reconnu." }, { status: 400 });
  }
  if (search.length > 120) {
    return NextResponse.json({ error: "SALES_SEARCH_TOO_LONG", message: "Limitez la recherche à 120 caractères." }, { status: 400 });
  }
  // The quote/order stores only businessPartyId; resolve names against the
  // canonical enterprise party register, within the same organization.
  const matchingParties = search ? await prisma.enterpriseBusinessParty.findMany({
    where: { organizationId, archivedAt: null, OR: [
      { legalName: { contains: search, mode: "insensitive" } },
      { displayName: { contains: search, mode: "insensitive" } },
      { code: { contains: search, mode: "insensitive" } },
    ] },
    select: { id: true },
    take: 1001,
  }) : [];
  if (matchingParties.length > 1000) {
    return NextResponse.json({ error: "SALES_SEARCH_TOO_BROAD", message: "Trop de clients correspondent : affinez la recherche." }, { status: 422 });
  }
  const clientIds = matchingParties.map((party) => party.id);
  const base: Prisma.EnterpriseQuoteWhereInput = { organizationId, archivedAt: null };
  const where: Prisma.EnterpriseQuoteWhereInput = {
    ...base,
    ...(search ? { OR: [
      { title: { contains: search, mode: "insensitive" } },
      { reference: { contains: search, mode: "insensitive" } },
      ...(clientIds.length ? [{ businessPartyId: { in: clientIds } }] : []),
    ] } : {}),
    ...((dates.from || dates.to) ? { createdAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    ...(status ? { status } : {}),
    ...(businessPartyId ? { businessPartyId } : {}),
    ...(id ? { id } : {}),
  };
  const { items, total, filteredGroups, generalGroups } = await prisma.$transaction(async tx => {
    const [items, total, filteredGroups, generalGroups] = await Promise.all([
    tx.enterpriseQuote.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        items: { orderBy: { sortOrder: "asc" }, take: 50 },
      },
    }),
    tx.enterpriseQuote.count({ where }),
    tx.enterpriseQuote.groupBy({ by: ["currency", "status"], where, _sum: { subtotalAmount: true, discountAmount: true, taxAmount: true, totalAmount: true }, _count: { _all: true } }),
    tx.enterpriseQuote.groupBy({ by: ["currency", "status"], where: base, _sum: { subtotalAmount: true, discountAmount: true, taxAmount: true, totalAmount: true }, _count: { _all: true } }),
    ]);
    return { items, total, filteredGroups, generalGroups };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const draft = commercialStatusCount(filteredGroups, ["DRAFT"]);
  const sent = commercialStatusCount(filteredGroups, ["SENT"]);
  const accepted = commercialStatusCount(filteredGroups, ["ACCEPTED"]);
  const converted = commercialStatusCount(filteredGroups, ["CONVERTED"]);
  const generalMetrics = { draft: commercialStatusCount(generalGroups, ["DRAFT"]), sent: commercialStatusCount(generalGroups, ["SENT"]), accepted: commercialStatusCount(generalGroups, ["ACCEPTED"]), converted: commercialStatusCount(generalGroups, ["CONVERTED"]) };
  const partyIds = [...new Set(items.map((item) => item.businessPartyId))];
  const parties = partyIds.length
    ? await prisma.enterpriseBusinessParty.findMany({
        where: { organizationId, id: { in: partyIds }, archivedAt: null },
        select: { id: true, code: true, legalName: true, displayName: true },
      })
    : [];
  const partyById = new Map(parties.map((party) => [party.id, party]));
  const projectedItems = items.map((item) => ({
    ...item,
    businessParty: partyById.get(item.businessPartyId) || null,
  }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "quotes", page } });
  return NextResponse.json({
    items: projectedItems,
    filteredTotals: commercialAmountTotals(filteredGroups),
    generalTotals: commercialAmountTotals(generalGroups),
    pageTotals: commercialPageTotals(items),
    generalMetrics,
    pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    metrics: { draft, sent, accepted, converted },
    canManage: access.canManage,
    canWrite: access.canWrite,
  });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-quote-create:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "SALES_QUOTES_ORDERS", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = quoteCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "QUOTE_INPUT_INVALID", req);
  try {
    const quote = await createEnterpriseQuote(organizationId, session.userId, parsed.data);
    await Promise.allSettled([
      writeAuditLog({ userId: session.userId, action: "ENTERPRISE_QUOTE_CREATED", entity: "EnterpriseQuote", entityId: quote.id, request: req, metadata: { organizationId, totalAmount: quote.totalAmount.toString(), currency: quote.currency } }),
      writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "quotes" } }),
    ]);
    return NextResponse.json({ ok: true, quote }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "QUOTE_CREATE_FAILED", req);
  }
}
