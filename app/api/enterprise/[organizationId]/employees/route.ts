import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { createEnterpriseEmployee } from "@/lib/enterprise/hr-payroll/employees";
import { employeeCreateSchema } from "@/lib/enterprise/hr-payroll/schemas";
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
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get("pageSize") || 25) || 25));
  const search = url.searchParams.get("search")?.trim() || "";
  const status = url.searchParams.get("status")?.trim() || "";
  const departmentId = url.searchParams.get("departmentId")?.trim() || "";
  const withoutContractOnly = url.searchParams.get("scope")?.trim().toUpperCase() === "WITHOUT_CONTRACT";
  const id = url.searchParams.get("id")?.trim() || "";
  if (search.length > 120) return NextResponse.json({ error: "SEARCH_TOO_LONG", message: "Affinez votre recherche (120 caractères maximum)." }, { status: 400 });
  const archivedRequested = url.searchParams.get("archived") === "true";
  if (archivedRequested && !access.canAdminister) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const includeArchived = archivedRequested;
  // Someone who works here without a contract in force: neither payroll nor an end date can hold them.
  const missingContract: Prisma.EnterpriseEmployeeWhereInput = { employmentStatus: "ACTIVE", contracts: { none: { status: "ACTIVE", archivedAt: null } } };
  // Every filter except the status: its totals are those of the lists they open.
  const searched: Prisma.EnterpriseEmployeeWhereInput = {
    organizationId,
    ...(id ? { id } : {}),
    archivedAt: includeArchived ? { not: null } : null,
    ...(departmentId ? { departmentId } : {}),
    ...(search ? {
      OR: [
        { employeeNumber: { contains: search, mode: "insensitive" } },
        { displayName: { contains: search, mode: "insensitive" } },
        { workEmail: { contains: search, mode: "insensitive" } },
      ],
    } : {}),
  };
  const where: Prisma.EnterpriseEmployeeWhereInput = { ...searched, ...(withoutContractOnly ? missingContract : status ? { employmentStatus: status } : {}) };
  const [rawItems, total, active, withoutContract, statusGroups, missingTotal] = await Promise.all([
    prisma.enterpriseEmployee.findMany({
      where,
      orderBy: [{ employmentStatus: "asc" }, { displayName: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        contracts: { where: { status: "ACTIVE", archivedAt: null }, orderBy: { versionNumber: "desc" }, take: 1, select: { id: true, reference: true, status: true, contractType: true, versionNumber: true, startDate: true, endDate: true } },
        _count: { select: { directReports: true, timesheets: true, leaveRequests: true } },
      },
    }),
    prisma.enterpriseEmployee.count({ where }),
    prisma.enterpriseEmployee.count({ where: { organizationId, archivedAt: null, employmentStatus: "ACTIVE" } }),
    prisma.enterpriseEmployee.count({ where: { organizationId, archivedAt: null, ...missingContract } }),
    prisma.enterpriseEmployee.groupBy({ by: ["employmentStatus"], where: searched, _count: { _all: true } }),
    prisma.enterpriseEmployee.count({ where: { ...searched, ...missingContract } }),
  ]);
  const references = rawItems.length ? await prisma.enterprisePersonBusinessReference.findMany({
    where: { organizationId, employeeId: { in: rawItems.map((item) => item.id) } },
    select: { employeeId: true, personIdentityId: true },
  }) : [];
  const identityLinks = references.length ? await prisma.enterpriseIdentityLink.findMany({
    where: { organizationId, personIdentityId: { in: [...new Set(references.map((reference) => reference.personIdentityId))] } },
    orderBy: { updatedAt: "desc" },
    select: { id: true, personIdentityId: true, status: true, requestedRelationType: true, activatedAt: true, expiresAt: true },
  }) : [];
  const linkByPerson = new Map<string, (typeof identityLinks)[number]>();
  for (const link of identityLinks) if (!linkByPerson.has(link.personIdentityId)) linkByPerson.set(link.personIdentityId, link);
  const linkByEmployee = new Map(references.filter((reference) => reference.employeeId).map((reference) => [reference.employeeId as string, linkByPerson.get(reference.personIdentityId) || null]));
  // Read permission alone never discloses compensation or private HR notes.
  const items = rawItems.map((item) => ({
    ...item,
    baseCompensation: access.canAdminister ? item.baseCompensation : null,
    compensationCurrency: access.canAdminister ? item.compensationCurrency : null,
    professionalInfoJson: access.canAdminister ? item.professionalInfoJson : null,
    identityLink: linkByEmployee.get(item.id) || null,
  }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "employees", page } });
  return NextResponse.json({
    items,
    pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    metrics: { active, withoutContract },
    statusTotals: { ...Object.fromEntries(statusGroups.map((group) => [group.employmentStatus, group._count._all])), WITHOUT_CONTRACT: missingTotal },
    canManage: access.canManage,
    canAdminister: access.canAdminister,
  });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-employee-create:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "HUMAN_RESOURCES", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = employeeCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "ENTERPRISE_INPUT_INVALID", req);
  try {
    const employee = await createEnterpriseEmployee(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_EMPLOYEE_CREATED", entity: "EnterpriseEmployee", entityId: employee.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "employees" } });
    return NextResponse.json({ ok: true, employee }, { status: 201 });
  } catch (error) {
    const duplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
    if (duplicate) return enterpriseDomainErrorResponse(new EnterpriseDomainError("EMPLOYEE_DUPLICATE", 409), "EMPLOYEE_DUPLICATE", req);
    return enterpriseDomainErrorResponse(error, "EMPLOYEE_CREATE_FAILED", req);
  }
}
