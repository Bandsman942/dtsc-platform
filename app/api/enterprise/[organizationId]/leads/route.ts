import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { enterpriseDomainErrorResponse } from "@/lib/enterprise/common/http";
import { createCanonicalLeadFromLegacyInput } from "@/lib/enterprise/crm-sales/canonical-lead-onboarding";
import { leadCreateSchema } from "@/lib/enterprise/crm-sales/schemas";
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
  const id = url.searchParams.get("id")?.trim() || "";
  // Every filter except the status: its totals are those of the lists they open.
  const searched: Prisma.EnterpriseLeadWhereInput = {
    ...((dates.from || dates.to) ? { createdAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    organizationId,
    archivedAt: null,
    ...(search ? { OR: [{ legalName: { contains: search, mode: "insensitive" } }, { displayName: { contains: search, mode: "insensitive" } }, { companyName: { contains: search, mode: "insensitive" } }, { reference: { contains: search, mode: "insensitive" } }] } : {}),
    ...(ownerUserId ? { ownerUserId } : {}),
    ...(id ? { id } : {}),
  };
  const where: Prisma.EnterpriseLeadWhereInput = { ...searched, ...(status ? { status } : {}) };
  const [items, total, fresh, qualified, converted, lost, statusGroups] = await Promise.all([
    prisma.enterpriseLead.findMany({ where, orderBy: [{ createdAt: "desc" }], skip: (page - 1) * pageSize, take: pageSize, include: { businessParty: { select: { id: true, code: true, legalName: true, displayName: true, partyType: true, primaryEmail: true, primaryPhone: true } } } }),
    prisma.enterpriseLead.count({ where }),
    prisma.enterpriseLead.count({ where: { organizationId, archivedAt: null, status: "NEW" } }),
    prisma.enterpriseLead.count({ where: { organizationId, archivedAt: null, status: "QUALIFIED" } }),
    prisma.enterpriseLead.count({ where: { organizationId, archivedAt: null, status: "CONVERTED" } }),
    prisma.enterpriseLead.count({ where: { organizationId, archivedAt: null, status: "LOST" } }),
    prisma.enterpriseLead.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
  ]);
  const statusTotals = Object.fromEntries(statusGroups.map((group) => [group.status, group._count._all]));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "leads", page } });
  // Canonical BusinessParty is authoritative for current CRM identity details.
  // Preserve the lead snapshot in storage for its historic commercial context.
  const currentItems = items.map((lead) => ({
    ...lead,
    ...(lead.businessParty ? {
      legalName: lead.businessParty.legalName,
      displayName: lead.businessParty.displayName,
      partyType: lead.businessParty.partyType,
      email: lead.businessParty.primaryEmail,
      phone: lead.businessParty.primaryPhone,
    } : {}),
  }));
  return NextResponse.json({ items: currentItems, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, metrics: { fresh, qualified, converted, lost }, statusTotals, canManage: access.canManage, canWrite: access.canWrite });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-lead-create:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CRM_PIPELINE", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = leadCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Lead invalide." }, { status: 400 });
  try {
    const lead = await createCanonicalLeadFromLegacyInput(organizationId, session.userId, parsed.data);
    await Promise.allSettled([
      ...(parsed.data.ownerUserId && parsed.data.ownerUserId !== session.userId ? [notifyUser({ userId: parsed.data.ownerUserId, organizationId, type: "ENTERPRISE_CRM", title: "Nouveau prospect affecté", body: lead.displayName || lead.legalName, targetUrl: `/enterprise-modules/CRM_PIPELINE?lead=${encodeURIComponent(lead.id)}&section=next-action`, idempotencyKey: `lead-assigned:${lead.id}` })] : []),
      writeAuditLog({ userId: session.userId, action: "ENTERPRISE_LEAD_CREATED", entity: "EnterpriseLead", entityId: lead.id, request: req, metadata: { organizationId, businessPartyId: lead.businessPartyId, canonicalParty: true } }),
      writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "leads", canonicalParty: true } }),
    ]);
    return NextResponse.json({ ok: true, lead }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "LEAD_CREATE_FAILED", req);
  }
}
