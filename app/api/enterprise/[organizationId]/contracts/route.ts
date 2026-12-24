import { GET as readNgoTranches, POST as createNgoTranche, PATCH as cancelNgoTranche } from "@/lib/enterprise/ngo/http/funding-tranches";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { CONTRACT_RENEWAL_WINDOW_DAYS } from "@/lib/enterprise/crm-sales/deadlines";
import { contractCreateSchema, contractUpdateSchema } from "@/lib/enterprise/crm-sales/schemas";
import { createEnterpriseContract, updateEnterpriseContract } from "@/lib/enterprise/crm-sales/service";
import { notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const ngoUrl = new URL(req.url);
  if (ngoUrl.searchParams.get("ngoOperation") === "funding-tranches") {
    const contractId = ngoUrl.searchParams.get("contractId")?.trim() || "";
    if (!contractId || contractId.length > 191) return NextResponse.json({ error: "CONTRACT_REFERENCE_REQUIRED" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
    const { organizationId } = await params;
    return readNgoTranches(req, { params: Promise.resolve({ organizationId, contractId }) });
  }
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CONTRACTS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") || 20) || 20));
  const search = url.searchParams.get("search")?.trim() || "";
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  if (search.length > 120) return NextResponse.json({ error: "SEARCH_TOO_LONG", message: "Limitez la recherche à 120 caractères." }, { status: 400 });
  const status = url.searchParams.get("status")?.trim().toUpperCase() || "";
  const contractType = url.searchParams.get("contractType")?.trim().toUpperCase() || "";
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
  // To renew: an active contract that ends within 30 days, or whose last day is over.
  const toRenew: Prisma.EnterpriseContractWhereInput = { status: "ACTIVE", endDate: { lte: new Date(Date.now() + CONTRACT_RENEWAL_WINDOW_DAYS * 24 * 60 * 60 * 1000) } };
  const renewalOnly = url.searchParams.get("scope")?.trim().toUpperCase() === "TO_RENEW";
  // Every filter except the status: its totals are those of the lists they open.
  const searched: Prisma.EnterpriseContractWhereInput = {
    ...((dates.from || dates.to) ? { createdAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    organizationId,
    archivedAt: null,
    ...(search ? { OR: [{ title: { contains: search, mode: "insensitive" } }, { reference: { contains: search, mode: "insensitive" } }, ...(customerIds.length ? [{ businessPartyId: { in: customerIds } }] : [])] } : {}),
    ...(contractType ? { contractType } : {}),
    ...(id ? { id } : {}),
  };
  const where: Prisma.EnterpriseContractWhereInput = { ...searched, ...(renewalOnly ? toRenew : status ? { status } : {}) };
  const [rawItems, total, draft, pendingApproval, approved, active, suspended, expiring, expired, terminated, statusGroups, renewalTotal] = await Promise.all([
    prisma.enterpriseContract.findMany({ where, orderBy: [{ endDate: "asc" }, { createdAt: "desc" }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.enterpriseContract.count({ where }),
    prisma.enterpriseContract.count({ where: { organizationId, archivedAt: null, status: "DRAFT" } }),
    prisma.enterpriseContract.count({ where: { organizationId, archivedAt: null, status: "PENDING_APPROVAL" } }),
    prisma.enterpriseContract.count({ where: { organizationId, archivedAt: null, status: "APPROVED" } }),
    prisma.enterpriseContract.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } }),
    prisma.enterpriseContract.count({ where: { organizationId, archivedAt: null, status: "SUSPENDED" } }),
    prisma.enterpriseContract.count({ where: { organizationId, archivedAt: null, status: "ACTIVE", endDate: { gte: new Date(), lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) } } }),
    prisma.enterpriseContract.count({ where: { organizationId, archivedAt: null, status: "EXPIRED" } }),
    prisma.enterpriseContract.count({ where: { organizationId, archivedAt: null, status: "TERMINATED" } }),
    prisma.enterpriseContract.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    prisma.enterpriseContract.count({ where: { ...searched, ...toRenew } }),
  ]);
  const statusTotals: Record<string, number> = { ...Object.fromEntries(statusGroups.map((group) => [group.status, group._count._all])), TO_RENEW: renewalTotal };
  const parties = await prisma.enterpriseBusinessParty.findMany({ where: { organizationId, id: { in: [...new Set(rawItems.map((item) => item.businessPartyId))] } }, select: { id: true, code: true, legalName: true, displayName: true } });
  const partyById = new Map(parties.map((party) => [party.id, party]));
  const approvals = await prisma.enterpriseApproval.findMany({ where: { organizationId, targetEntityType: "EnterpriseContract", targetEntityId: { in: rawItems.map((item) => item.id) }, archivedAt: null }, orderBy: { requestedAt: "desc" } });
  const approvalByContract = new Map<string, (typeof approvals)[number]>();
  for (const approval of approvals) if (!approvalByContract.has(approval.targetEntityId)) approvalByContract.set(approval.targetEntityId, approval);
  const items = rawItems.map((item) => {
    const approval = approvalByContract.get(item.id) || null;
    const isRequester = [item.ownerUserId, item.createdByUserId, approval?.requestedByUserId].filter(Boolean).includes(session.userId);
    const isApprover = approval?.status === "PENDING" && approval.approverUserId === session.userId;
    return {
      ...item,
      businessParty: partyById.get(item.businessPartyId) || null,
      approval,
      capabilities: {
        isRequester,
        isApprover,
        canEdit: access.canManage && item.status === "DRAFT",
        canSubmit: access.canManage && item.status === "DRAFT",
        canDecide: isApprover && item.status === "PENDING_APPROVAL",
        canOperate: access.canManage,
        canComment: access.canManage || isRequester || isApprover,
      },
    };
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "contracts", page } });
  return NextResponse.json({ items, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, metrics: { draft, pendingApproval, approved, active, suspended, expiring, expired, terminated }, statusTotals, canManage: access.canManage, canWrite: access.canWrite });
}

export async function POST(req: Request, { params }: Params) {
  const ngoUrl = new URL(req.url);
  if (ngoUrl.searchParams.get("ngoOperation") === "funding-tranches") {
    const contractId = ngoUrl.searchParams.get("contractId")?.trim() || "";
    if (!contractId || contractId.length > 191) return NextResponse.json({ error: "CONTRACT_REFERENCE_REQUIRED" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
    const { organizationId } = await params;
    return createNgoTranche(req, { params: Promise.resolve({ organizationId, contractId }) });
  }
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-contract-create:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CONTRACTS", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = contractCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "CONTRACT_INPUT_INVALID", req);
  try {
    const contract = await createEnterpriseContract(organizationId, session.userId, parsed.data);
    await Promise.allSettled([
      ...(parsed.data.approverUserId && parsed.data.approverUserId !== session.userId ? [notifyUser({
        userId: parsed.data.approverUserId,
        organizationId,
        type: "ENTERPRISE_APPROVAL",
        title: "Contrat à valider",
        body: contract.title,
        targetUrl: `/enterprise-modules/CONTRACTS?contract=${encodeURIComponent(contract.id)}&section=validation`,
        idempotencyKey: `contract-approval:${contract.id}:${contract.revision}`,
      })] : []),
      writeAuditLog({ userId: session.userId, action: "ENTERPRISE_CONTRACT_CREATED", entity: "EnterpriseContract", entityId: contract.id, request: req, metadata: { organizationId, status: contract.status } }),
      writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "contracts" } }),
    ]);
    return NextResponse.json({ ok: true, contract }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "CONTRACT_CREATE_FAILED", req);
  }
}

export async function PATCH(req: Request, { params }: Params) {
  const ngoUrl = new URL(req.url);
  if (ngoUrl.searchParams.get("ngoOperation") === "funding-tranches") {
    const contractId = ngoUrl.searchParams.get("contractId")?.trim() || "";
    if (!contractId || contractId.length > 191) return NextResponse.json({ error: "CONTRACT_REFERENCE_REQUIRED" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
    const { organizationId } = await params;
    return cancelNgoTranche(req, { params: Promise.resolve({ organizationId, contractId }) });
  }
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CONTRACTS", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const raw = await req.json().catch(() => null) as ({ contractId?: string } & Record<string, unknown>) | null;
  const contractId = typeof raw?.contractId === "string" ? raw.contractId : "";
  const parsed = contractUpdateSchema.safeParse(raw);
  if (!contractId) return NextResponse.json({ error: "CONTRACT_REFERENCE_REQUIRED", message: "La référence du contrat est obligatoire." }, { status: 400 });
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "CONTRACT_UPDATE_INPUT_INVALID", req);
  try {
    const contract = await updateEnterpriseContract(organizationId, contractId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_CONTRACT_UPDATED", entity: "EnterpriseContract", entityId: contract.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "contracts", action: "update" } });
    return NextResponse.json({ ok: true, contract });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "CONTRACT_UPDATE_FAILED", req);
  }
}
