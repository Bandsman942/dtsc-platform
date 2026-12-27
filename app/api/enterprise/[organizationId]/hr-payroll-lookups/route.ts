import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { listEnterpriseApprovalCandidates } from "@/lib/enterprise/approval-assignment";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { paidDuring } from "@/lib/enterprise/hr-payroll/employment-life";
import { getActiveEnterpriseSelfEmployee } from "@/lib/enterprise/hr-payroll/self-service";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { canAccessOrganizationAdministration, requireActiveOrganizationMembership } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string }> };
/** How long someone who left stays offered to payroll: the time to pay the month of the departure. */
const DEPARTED_PAYROLL_DAYS = 92;
const ALLOWED = new Set(["HUMAN_RESOURCES", "TIME_ATTENDANCE", "PAYROLL_OPERATIONS"]);

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const moduleCode = (new URL(req.url).searchParams.get("module") || "").toUpperCase();
  if (!ALLOWED.has(moduleCode)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode, action: "read" })
    || (moduleCode === "TIME_ATTENDANCE" ? await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode, action: "submit" }) : null);
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [manageAccess, writeAccess, approvalAccess] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode, action: "manage" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode, action: "write" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode, action: "approve" }),
  ]);
  // A personal read permission never exposes the HR directory or payroll preparation selectors.
  // Reading Human resources is another right: it opens the list of people itself, so their positions and departments are named below.
  const readOnly = !manageAccess && !writeAccess && !approvalAccess;
  if (readOnly && moduleCode !== "HUMAN_RESOURCES") {
    const submitAccess = moduleCode === "TIME_ATTENDANCE"
      ? await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode, action: "submit" })
      : null;
    const available = submitAccess
      ? await listEnterpriseApprovalCandidates({ organizationId, requesterUserId: session.userId, moduleCode }).catch(() => ({ candidates: [] }))
      : { candidates: [] };
    const approvers = available.candidates.filter((item) => item.userId !== session.userId);
    // Someone who can only ask, asks for themselves: their own record is the one person the form offers.
    const self = submitAccess ? await getActiveEnterpriseSelfEmployee(session, organizationId) : null;
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "hr-payroll-lookups-self" } });
    return NextResponse.json({
      members: [], employees: self ? [{ id: self.id, employeeNumber: self.employeeNumber, displayName: self.displayName, siteId: null }] : [], departments: [], positions: [], sites: [], currencies: [], approvers, payrollPeriods: [], projects: [], tasks: [], canManageOrganization: false,
      canWrite: false, canAdminister: false, canSubmit: Boolean(submitAccess && self),
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  // HR management does not imply permission to change the enterprise hierarchy or its role capabilities.
  const canManageOrganization = moduleCode === "HUMAN_RESOURCES"
    ? (await resolveEnterpriseModuleAccess({ userId: session.userId, organizationId, moduleCode: "ADMIN_DASHBOARD", action: "manage" })).allowed
    : false;

  // What the screen offers before any list is read: the server checks each of these again.
  const membership = moduleCode === "HUMAN_RESOURCES" ? await requireActiveOrganizationMembership(session, organizationId) : null;
  const capabilities = { canWrite: Boolean(writeAccess), canAdminister: Boolean(manageAccess), canInvite: Boolean(membership && canAccessOrganizationAdministration(membership.role)) };

  const [members, employees, departments, positions, sites, financeConfiguration, financialAccountCurrencies, approval] = await Promise.all([
    prisma.organizationMember.findMany({
      where: { organizationId, status: "ACTIVE", removedAt: null },
      orderBy: { user: { name: "asc" } },
      take: 1000,
      select: { id: true, userId: true, role: true, positionCode: true, positionTitle: true, user: { select: { name: true, email: true } } },
    }),
    prisma.enterpriseEmployee.findMany({
      // A payroll still holds the month of a departure.
      where: { organizationId, ...(moduleCode === "PAYROLL_OPERATIONS" ? paidDuring(new Date(Date.now() - DEPARTED_PAYROLL_DAYS * 24 * 60 * 60 * 1000)) : { employmentStatus: "ACTIVE", archivedAt: null }) },
      orderBy: { displayName: "asc" },
      take: 2000,
      select: { id: true, employeeNumber: true, displayName: true, workEmail: true, departmentId: true, positionId: true, siteId: true, organizationMemberId: true, terminationDate: true },
    }),
    prisma.enterpriseDepartment.findMany({ where: { organizationId, isActive: true }, orderBy: [{ sortOrder: "asc" }, { labelFr: "asc" }], take: 500, select: { id: true, departmentCode: true, labelFr: true, labelEn: true } }),
    prisma.enterprisePosition.findMany({ where: { organizationId, isActive: true }, orderBy: [{ hierarchyLevel: "asc" }, { labelFr: "asc" }], take: 1000, select: { id: true, positionCode: true, labelFr: true, labelEn: true, departmentId: true } }),
    prisma.enterpriseSite.findMany({ where: { organizationId, status: "ACTIVE", archivedAt: null }, orderBy: { name: "asc" }, take: 500, select: { id: true, code: true, name: true, siteType: true, timezone: true } }),
    prisma.enterpriseFinanceConfiguration.findUnique({ where: { organizationId }, select: { functionalCurrencyCode: true, presentationCurrencyCode: true } }),
    prisma.enterpriseFinancialAccount.findMany({ where: { organizationId, status: "ACTIVE", archivedAt: null }, distinct: ["currencyCode"], take: 50, select: { currencyCode: true } }),
    listEnterpriseApprovalCandidates({ organizationId, requesterUserId: session.userId, moduleCode }).catch(() => ({ candidates: [], selfApprovalOverrideAvailable: false })),
  ]);

  const mappedMembers = members.map((member) => ({ id: member.userId, membershipId: member.id, label: member.user.name || member.user.email, email: member.user.email, role: member.role, positionCode: member.positionCode, positionTitle: member.positionTitle }));
  const approvers = approval.candidates.filter((candidate) => candidate.userId !== session.userId);
  const currencies = [...new Set([financeConfiguration?.functionalCurrencyCode, financeConfiguration?.presentationCurrencyCode, ...financialAccountCurrencies.map((item) => item.currencyCode)].filter((value): value is string => Boolean(value)).map((value) => value.toUpperCase()))].sort();
  let modulePayload: Record<string, unknown> = moduleCode === "HUMAN_RESOURCES" ? {} : { canSubmit: Boolean(manageAccess || writeAccess) };

  if (moduleCode === "TIME_ATTENDANCE") {
    const [projects, tasks] = await Promise.all([
      prisma.enterpriseProject.findMany({ where: { organizationId, archivedAt: null, status: { notIn: ["CANCELLED", "ARCHIVED"] } }, orderBy: { name: "asc" }, take: 1500, select: { id: true, reference: true, name: true, status: true } }),
      prisma.enterpriseTask.findMany({ where: { organizationId, status: { notIn: ["DONE", "CANCELLED"] } }, orderBy: { createdAt: "desc" }, take: 1500, select: { id: true, title: true, status: true } }),
    ]);
    modulePayload = { ...modulePayload, projects, tasks };
  }

  if (moduleCode === "PAYROLL_OPERATIONS") {
    const payrollPeriods = await prisma.enterprisePayrollPeriod.findMany({ where: { organizationId }, orderBy: { periodStart: "desc" }, take: 250, select: { id: true, code: true, name: true, status: true, periodStart: true, periodEnd: true, payDate: true } });
    modulePayload = { ...modulePayload, payrollPeriods };
  }

  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "hr-payroll-lookups", moduleCode } });
  return NextResponse.json({ members: readOnly ? [] : mappedMembers, employees, departments, positions, sites, approvers: readOnly ? [] : approvers, currencies: readOnly ? [] : currencies, canManageOrganization, ...capabilities, ...modulePayload }, { headers: { "Cache-Control": "private, no-store" } });
}
