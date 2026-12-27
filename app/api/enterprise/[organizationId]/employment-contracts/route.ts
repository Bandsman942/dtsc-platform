import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { createEnterpriseEmploymentContract } from "@/lib/enterprise/hr-payroll/contracts";
import { contractEnding } from "@/lib/enterprise/hr-payroll/employment-life";
import { employmentContractCreateSchema } from "@/lib/enterprise/hr-payroll/schemas";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "HUMAN_RESOURCES", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [approvalAccess, managerAccess] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "HUMAN_RESOURCES", action: "approve" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "HUMAN_RESOURCES", action: "manage" }),
  ]);
  const url = new URL(req.url);
  const businessPeriod = financeBusinessDateRange(req);
  if (!businessPeriod.ok) return businessPeriod.response;
  const businessDateFilter = businessPeriod.from || businessPeriod.to
    ? { startDate: { gte: businessPeriod.from || undefined, lte: businessPeriod.to || undefined } }
    : {};

  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get("pageSize") || 25) || 25));
  const employeeId = url.searchParams.get("employeeId")?.trim() || "";
  const status = url.searchParams.get("status")?.trim() || "";
  const scope = url.searchParams.get("scope")?.trim().toUpperCase() || "";
  const id = url.searchParams.get("id")?.trim() || "";
  const archived = url.searchParams.get("archived") === "1";
  const search = url.searchParams.get("search")?.trim() || "";
  if (search.length > 120) return NextResponse.json({ error: "SEARCH_TOO_LONG", message: "Affinez votre recherche (120 caractères maximum)." }, { status: 400 });
  if (archived && !managerAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  // What waits for this person: a contract is decided by the one it was given to, and by nobody else.
  const mine = approvalAccess && !archived ? await prisma.enterpriseApproval.findMany({
    where: { organizationId, targetEntityType: "EnterpriseEmploymentContract", approverUserId: session.userId, status: "PENDING", archivedAt: null },
    select: { targetEntityId: true }, take: 1000,
  }) : [];
  const toDecide: Prisma.EnterpriseEmploymentContractWhereInput = { status: "PENDING_APPROVAL", id: { in: mine.map((approval) => approval.targetEntityId) } };
  const ending: Prisma.EnterpriseEmploymentContractWhereInput = contractEnding();
  // Every filter except the status: its totals are those of the lists they open.
  const searched: Prisma.EnterpriseEmploymentContractWhereInput = { organizationId, ...businessDateFilter, archivedAt: archived ? { not: null } : null, ...(id ? { id } : {}), ...(employeeId ? { employeeId } : {}), ...(search ? { OR: [{ reference: { contains: search, mode: "insensitive" as const } }, { employee: { displayName: { contains: search, mode: "insensitive" as const } } }] } : {}) };
  const where: Prisma.EnterpriseEmploymentContractWhereInput = scope === "TO_DECIDE" ? { AND: [searched, toDecide] } : { ...searched, ...(scope === "ENDING" ? ending : status ? { status } : {}) };
  const [items, total, active, pendingApproval, statusGroups, decideTotal, endingTotal] = await Promise.all([
    prisma.enterpriseEmploymentContract.findMany({ where, orderBy: [{ status: "asc" }, { startDate: "desc" }], skip: (page - 1) * pageSize, take: pageSize, include: { employee: { select: { id: true, employeeNumber: true, displayName: true, employmentStatus: true } } } }),
    prisma.enterpriseEmploymentContract.count({ where }),
    prisma.enterpriseEmploymentContract.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } }),
    prisma.enterpriseEmploymentContract.count({ where: { organizationId, archivedAt: null, status: "PENDING_APPROVAL" } }),
    prisma.enterpriseEmploymentContract.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    prisma.enterpriseEmploymentContract.count({ where: { AND: [searched, toDecide] } }),
    prisma.enterpriseEmploymentContract.count({ where: { ...searched, ...ending } }),
  ]);
  const statusTotals: Record<string, number> = { ...Object.fromEntries(statusGroups.map((group) => [group.status, group._count._all])), TO_DECIDE: decideTotal, ENDING: endingTotal };
  const pendingApprovals = items.length ? await prisma.enterpriseApproval.findMany({
    where: { organizationId, targetEntityType: "EnterpriseEmploymentContract", targetEntityId: { in: items.map((item) => item.id) }, status: "PENDING", archivedAt: null },
    select: { targetEntityId: true, approverUserId: true },
  }) : [];
  const approverByContract = new Map(pendingApprovals.map((approval) => [approval.targetEntityId, approval.approverUserId]));
  // A refused contract is a draft again: its author reads why.
  const drafts = items.filter((item) => item.status === "DRAFT").map((item) => item.id);
  const refusals = drafts.length ? await prisma.enterpriseApproval.findMany({
    where: { organizationId, targetEntityType: "EnterpriseEmploymentContract", targetEntityId: { in: drafts }, status: "REJECTED" },
    orderBy: { decidedAt: "desc" }, select: { targetEntityId: true, decisionComment: true, decidedAt: true, approverUserId: true },
  }) : [];
  const refusalByContract = new Map<string, (typeof refusals)[number]>();
  for (const refusal of refusals) if (!refusalByContract.has(refusal.targetEntityId)) refusalByContract.set(refusal.targetEntityId, refusal);
  const visibleItems = items.map((item) => {
    const canDecide = Boolean(approvalAccess && item.status === "PENDING_APPROVAL" && approverByContract.get(item.id) === session.userId);
    const canReadSensitive = access.canAdminister || canDecide || (access.canWrite && item.createdByUserId === session.userId);
    const refusal = refusalByContract.get(item.id);
    return {
      ...item,
      // Kept when the contract is prepared again: the same person decides, unless the author chooses otherwise.
      approverUserId: canReadSensitive ? approverByContract.get(item.id) || refusal?.approverUserId || null : null,
      refusal: refusal && canReadSensitive ? { reason: refusal.decisionComment, at: refusal.decidedAt } : null,
      endReason: canReadSensitive ? item.endReason : null,
      canEnd: Boolean(managerAccess && !archived && item.status === "ACTIVE"),
      baseCompensation: canReadSensitive ? item.baseCompensation : null,
      terms: canReadSensitive ? item.terms : null,
      canEdit: !archived && access.canWrite && item.createdByUserId === session.userId && ["DRAFT", "PENDING_APPROVAL"].includes(item.status),
      canArchive: Boolean(managerAccess && !archived && item.status !== "ACTIVE"),
      canRestore: Boolean(managerAccess && archived && item.status !== "ACTIVE"),
      canDecide,
      canViewHistory: access.canAdminister,
    };
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "employment-contracts", page } });
  return NextResponse.json({ items: visibleItems, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, metrics: { active, pendingApproval }, statusTotals, canManage: access.canManage, canWrite: access.canWrite, canArchiveRecords: Boolean(managerAccess) });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-employment-contract-create:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "HUMAN_RESOURCES", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = employmentContractCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "EMPLOYMENT_CONTRACT_INPUT_INVALID", req);
  try {
    const contract = await createEnterpriseEmploymentContract(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_EMPLOYMENT_CONTRACT_SUBMITTED", entity: "EnterpriseEmploymentContract", entityId: contract.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "employment-contracts" } });
    return NextResponse.json({ ok: true, contract }, { status: 201 });
  } catch (error) {
    const duplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
    if (duplicate) return enterpriseDomainErrorResponse(new EnterpriseDomainError("EMPLOYMENT_CONTRACT_DUPLICATE", 409), "EMPLOYMENT_CONTRACT_DUPLICATE", req);
    return enterpriseDomainErrorResponse(error, "EMPLOYMENT_CONTRACT_CREATE_FAILED", req);
  }
}
