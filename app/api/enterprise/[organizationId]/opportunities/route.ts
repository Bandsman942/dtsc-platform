import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { enterpriseDomainErrorResponse } from "@/lib/enterprise/common/http";
import { OPEN_OPPORTUNITY_STATUSES } from "@/lib/enterprise/crm-sales/constants";
import { opportunityCreateSchema } from "@/lib/enterprise/crm-sales/schemas";
import { createEnterpriseOpportunity } from "@/lib/enterprise/crm-sales/service";
import { notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CRM_PIPELINE", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") || 20) || 20));
  const search = url.searchParams.get("search")?.trim() || "";
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  if (search.length > 120) return NextResponse.json({ error: "SEARCH_TOO_LONG", message: "Limitez la recherche à 120 caractères." }, { status: 400 });
  const status = url.searchParams.get("status")?.trim().toUpperCase() || "";
  const ownerUserId = url.searchParams.get("ownerUserId")?.trim() || "";
  const businessPartyId = url.searchParams.get("businessPartyId")?.trim() || "";
  // Include matching canonical customer names without widening the tenant boundary.
  const customerMatches = search ? await prisma.enterpriseBusinessParty.findMany({
    where: { organizationId, archivedAt: null, OR: [
      { legalName: { contains: search, mode: "insensitive" } },
      { displayName: { contains: search, mode: "insensitive" } },
      { code: { contains: search, mode: "insensitive" } },
    ] }, select: { id: true }, take: 1001,
  }) : [];
  if (customerMatches.length > 1000) return NextResponse.json({
    error: "COMMERCIAL_SEARCH_TOO_BROAD", message: "Trop de clients correspondent. Affinez votre recherche.",
  }, { status: 422 });
  const customerIds = customerMatches.map((item) => item.id);
  const id = url.searchParams.get("id")?.trim() || "";
  const openOnly = url.searchParams.get("scope")?.trim().toUpperCase() === "OPEN";
  // Every filter except the stage: the pipeline counts and adds up all of its records, not only the page.
  const searched: Prisma.EnterpriseOpportunityWhereInput = {
    ...((dates.from || dates.to) ? { createdAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    organizationId,
    archivedAt: null,
    ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { reference: { contains: search, mode: "insensitive" } }, ...(customerIds.length ? [{ businessPartyId: { in: customerIds } }] : [])] } : {}),
    ...(ownerUserId ? { ownerUserId } : {}),
    ...(businessPartyId ? { businessPartyId } : {}),
    ...(id ? { id } : {}),
  };
  const where: Prisma.EnterpriseOpportunityWhereInput = { ...searched, ...(status ? { status } : openOnly ? { status: { in: [...OPEN_OPPORTUNITY_STATUSES] } } : {}) };
  const [rawItems, total, open, proposal, won, lost, stageGroups] = await Promise.all([
    prisma.enterpriseOpportunity.findMany({ where, orderBy: [{ expectedCloseDate: "asc" }, { createdAt: "desc" }], skip: (page - 1) * pageSize, take: pageSize, include: { quotes: { select: { id: true, reference: true, status: true, totalAmount: true, currency: true }, orderBy: { createdAt: "desc" }, take: 3 } } }),
    prisma.enterpriseOpportunity.count({ where }),
    prisma.enterpriseOpportunity.count({ where: { organizationId, archivedAt: null, status: { in: [...OPEN_OPPORTUNITY_STATUSES] } } }),
    prisma.enterpriseOpportunity.count({ where: { organizationId, archivedAt: null, status: "PROPOSAL" } }),
    prisma.enterpriseOpportunity.count({ where: { organizationId, archivedAt: null, status: "WON" } }),
    prisma.enterpriseOpportunity.count({ where: { organizationId, archivedAt: null, status: "LOST" } }),
    prisma.enterpriseOpportunity.groupBy({ by: ["status", "currency"], where: searched, _count: { _all: true }, _sum: { estimatedValue: true } }),
  ]);
  // One amount per stage and per currency: two currencies are never added together, and an unknown value stays unknown.
  const stageTotals = stageGroups.map((group) => ({ status: group.status, currency: group.currency, count: group._count._all, amount: group._sum.estimatedValue?.toFixed() ?? null }));
  const parties = await prisma.enterpriseBusinessParty.findMany({ where: { organizationId, id: { in: [...new Set(rawItems.map((item) => item.businessPartyId))] } }, select: { id: true, code: true, legalName: true, displayName: true } });
  const partyById = new Map(parties.map((party) => [party.id, party]));
  const items = rawItems.map((item) => ({ ...item, businessParty: partyById.get(item.businessPartyId) || null }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "opportunities", page } });
  return NextResponse.json({ items, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, metrics: { open, proposal, won, lost }, stageTotals, canManage: access.canManage });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-opportunity-create:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CRM_PIPELINE", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = opportunityCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Opportunité invalide." }, { status: 400 });
  try {
    const opportunity = await createEnterpriseOpportunity(organizationId, session.userId, parsed.data);
    await Promise.allSettled([
      ...(parsed.data.ownerUserId && parsed.data.ownerUserId !== session.userId ? [notifyUser({ userId: parsed.data.ownerUserId, organizationId, type: "ENTERPRISE_CRM", title: "Nouvelle opportunité affectée", body: opportunity.name, targetUrl: `/enterprise-modules/CRM_PIPELINE?opportunity=${encodeURIComponent(opportunity.id)}&section=next-action`, idempotencyKey: `opportunity-assigned:${opportunity.id}` })] : []),
      writeAuditLog({ userId: session.userId, action: "ENTERPRISE_OPPORTUNITY_CREATED", entity: "EnterpriseOpportunity", entityId: opportunity.id, request: req, metadata: { organizationId } }),
      writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "opportunities" } }),
    ]);
    return NextResponse.json({ ok: true, opportunity }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "OPPORTUNITY_CREATE_FAILED", req);
  }
}
