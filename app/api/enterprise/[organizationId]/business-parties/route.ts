import {GET as readNgoAssociation,PATCH as updateNgoAssociation} from "@/lib/enterprise/ngo/http/association-roster";
import { GET as readNgoBeneficiaries,POST as createNgoBeneficiary,PATCH as updateNgoBeneficiary } from "@/lib/enterprise/ngo/http/beneficiaries";
import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { enterpriseDomainErrorResponse } from "@/lib/enterprise/common/http";
import { businessPartyCreateSchema, businessPartyUpdateSchema } from "@/lib/enterprise/master-data/schemas";
import { createEnterpriseBusinessParty, updateEnterpriseBusinessParty } from "@/lib/enterprise/master-data/service";

import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  if(new URL(req.url).searchParams.get("ngoOperation")==="association")return readNgoAssociation(req,{params});
  if(new URL(req.url).searchParams.get("ngoOperation")==="beneficiaries")return readNgoBeneficiaries(req,{params});
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CRM_CUSTOMERS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") || 20) || 20));
  const search = url.searchParams.get("search")?.trim() || "";
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  if (search.length > 120) return NextResponse.json({ error: "SEARCH_TOO_LONG", message: "Limitez la recherche à 120 caractères." }, { status: 400 });
  const role = url.searchParams.get("role")?.trim().toUpperCase() || "";
  const partyType = url.searchParams.get("partyType")?.trim().toUpperCase() || "";
  const status = url.searchParams.get("status")?.trim().toUpperCase() || "";
  // Every filter except the view: the total of a view is the total of the list it opens.
  const searched: Prisma.EnterpriseBusinessPartyWhereInput = {
    ...((dates.from || dates.to) ? { createdAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    organizationId,
    ngoBeneficiary: { is: null },
    archivedAt: null,
    ...(search ? { OR: [{ legalName: { contains: search, mode: "insensitive" } }, { displayName: { contains: search, mode: "insensitive" } }, { code: { contains: search, mode: "insensitive" } }, { primaryEmail: { contains: search, mode: "insensitive" } }] } : {}),
    ...(status ? { status } : {}),
  };
  const where: Prisma.EnterpriseBusinessPartyWhereInput = {
    ...searched,
    ...(partyType ? { partyType } : {}),
    ...(role ? { roles: { some: { roleCode: role, status: "ACTIVE", archivedAt: null } } } : {}),
  };
  const [rawItems, total, customers, suppliers, prospects, persons, organizations, pendingIdentity, donors, partners, typeGroups, roleGroups] = await Promise.all([
    prisma.enterpriseBusinessParty.findMany({
      where,
      orderBy: [{ legalName: "asc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        roles: { where: { status: "ACTIVE", archivedAt: null }, orderBy: { roleCode: "asc" } },
        contacts: { where: { status: "ACTIVE", archivedAt: null }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], take: 5 },
        addresses: { where: { status: "ACTIVE", archivedAt: null }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], take: 3 },
      },
    }),
    prisma.enterpriseBusinessParty.count({ where }),
    prisma.enterpriseBusinessPartyRole.count({ where: { organizationId, roleCode: "CUSTOMER", status: "ACTIVE", archivedAt: null } }),
    prisma.enterpriseBusinessPartyRole.count({ where: { organizationId, roleCode: "SUPPLIER", status: "ACTIVE", archivedAt: null } }),
    prisma.enterpriseBusinessPartyRole.count({ where: { organizationId, roleCode: "PROSPECT", status: "ACTIVE", archivedAt: null } }),
    prisma.enterpriseBusinessParty.count({ where: { organizationId, partyType: "PERSON", status: "ACTIVE", archivedAt: null, ngoBeneficiary: { is: null } } }),
    prisma.enterpriseBusinessParty.count({ where: { organizationId, partyType: "ORGANIZATION", status: "ACTIVE", archivedAt: null, ngoBeneficiary: { is: null } } }),
    prisma.enterpriseIdentityLink.count({ where: { organizationId, status: { in: ["INVITATION_PENDING", "REQUEST_PENDING", "USER_CONSENT_REQUIRED", "ORGANIZATION_APPROVAL_REQUIRED"] } } }),
    prisma.enterpriseBusinessParty.count({ where: { organizationId, status: "ACTIVE", archivedAt: null, roles: { some: { roleCode: "DONOR", status: "ACTIVE", archivedAt: null } } } }),
    prisma.enterpriseBusinessParty.count({ where: { organizationId, status: "ACTIVE", archivedAt: null, roles: { some: { roleCode: "PARTNER", status: "ACTIVE", archivedAt: null } } } }),
    prisma.enterpriseBusinessParty.groupBy({ by: ["partyType"], where: searched, _count: { _all: true } }),
    prisma.enterpriseBusinessPartyRole.groupBy({ by: ["roleCode"], where: { organizationId, status: "ACTIVE", archivedAt: null, businessParty: searched }, _count: { _all: true } }),
  ]);
  const viewTotals: Record<string, number> = Object.fromEntries([
    ["ALL", typeGroups.reduce((sum, group) => sum + group._count._all, 0)],
    ...typeGroups.map((group) => [group.partyType, group._count._all]),
    ...roleGroups.map((group) => [group.roleCode, group._count._all]),
  ]);
  const references = await prisma.enterprisePersonBusinessReference.findMany({
    where: { organizationId, businessPartyId: { in: rawItems.map((item) => item.id) }, archivedAt: null },
    select: { businessPartyId: true, personIdentityId: true, relationType: true },
  });
  const links = references.length ? await prisma.enterpriseIdentityLink.findMany({
    where: { organizationId, personIdentityId: { in: [...new Set(references.map((reference) => reference.personIdentityId))] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, personIdentityId: true, status: true, requestedRelationType: true, activatedAt: true, expiresAt: true },
  }) : [];
  const linksByPerson = new Map<string, typeof links>();
  for (const link of links) {
    linksByPerson.set(link.personIdentityId, [...(linksByPerson.get(link.personIdentityId) || []), link]);
  }
  const referencesByParty = new Map<string, typeof references>();
  for (const reference of references) {
    if (!reference.businessPartyId) continue;
    referencesByParty.set(reference.businessPartyId, [...(referencesByParty.get(reference.businessPartyId) || []), reference]);
  }
  const items = rawItems.map((item) => {
    const related = (referencesByParty.get(item.id) || []).flatMap((reference) => linksByPerson.get(reference.personIdentityId) || []);
    const identityLinks = [...new Map(related.map((link) => [link.id, link])).values()]
      .sort((left, right) => Number(right.activatedAt || 0) - Number(left.activatedAt || 0));
    return { ...item, identityLink: identityLinks[0] || null, identityLinks };
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "business-parties", page } });
  return NextResponse.json({ items, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, metrics: { total, customers, suppliers, prospects, persons, organizations, pendingIdentity, donors, partners }, viewTotals, canManage: access.canManage });
}

export async function POST(req: Request, { params }: Params) {
  if(new URL(req.url).searchParams.get("ngoOperation")==="beneficiaries")return createNgoBeneficiary(req,{params});
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-business-party-create:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CRM_CUSTOMERS", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = businessPartyCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Tiers invalide." }, { status: 400 });
  try {
    const party = await createEnterpriseBusinessParty(organizationId, session.userId, parsed.data);
    await Promise.allSettled([
      writeAuditLog({ userId: session.userId, action: "ENTERPRISE_BUSINESS_PARTY_CREATED", entity: "EnterpriseBusinessParty", entityId: party.id, request: req, metadata: { organizationId, roles: parsed.data.roles } }),
      writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "business-parties" } }),
    ]);
    return NextResponse.json({ ok: true, party }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "BUSINESS_PARTY_CREATE_FAILED", req);
  }
}

export async function PATCH(req: Request, { params }: Params) {
  if(new URL(req.url).searchParams.get("ngoOperation")==="association")return updateNgoAssociation(req,{params});
  if(new URL(req.url).searchParams.get("ngoOperation")==="beneficiaries")return updateNgoBeneficiary(req,{params});
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CRM_CUSTOMERS", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const raw = await req.json().catch(() => null) as (Record<string, unknown> & { partyId?: string }) | null;
  const entityId = typeof raw?.partyId === "string" ? raw.partyId : "";
  const parsed = businessPartyUpdateSchema.safeParse(raw);
  if (!entityId || !parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.success ? "Référence manquante." : parsed.error.issues[0]?.message || "Tiers invalide." }, { status: 400 });
  try {
    const entity = await updateEnterpriseBusinessParty(organizationId, entityId, session.userId, parsed.data);
    // Supplier projection now commits in the same transaction as the party.
    // Audit/API logs remain post-commit and must never mask a persisted edit.
    const logs = await Promise.allSettled([
      writeAuditLog({ userId: session.userId, action: "ENTERPRISE_BUSINESS_PARTY_UPDATED", entity: "EnterpriseBusinessParty", entityId, request: req, metadata: { organizationId } }),
      writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, action: "update" } }),
    ]);
    if (logs.some((result) => result.status === "rejected")) console.error("BUSINESS_PARTY_POST_COMMIT_AUDIT_FAILED", { organizationId, entityId });
    return NextResponse.json({ ok: true, entity });
  } catch (error) {
    if (error instanceof Error && error.message === "REVISION_CONFLICT") {
      return NextResponse.json({ error: "REVISION_CONFLICT", message: "L’élément a été modifié par un autre utilisateur. Actualisez avant de réessayer." }, { status: 409 });
    }
    return enterpriseDomainErrorResponse(error, "BUSINESS_PARTY_UPDATE_FAILED", req);
  }
}
