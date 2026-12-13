import { getEnterpriseShellNavigation } from "@/lib/enterprise/enterprise-navigation";
import { getBusinessSubtypeSelection } from "@/lib/enterprise/business-subtype-selection";
import { canAccessOrganizationAdministration, getActiveOrganizationId, isDtscInternalSession, requireActiveOrganizationMembership } from "@/lib/organizations";
import { RETAIL_SECTOR_CODE } from "@/lib/enterprise/retail/constants";
import { retailFinanceReadSiteScope, retailPosDashboardSiteScope } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";
import { dashboardWidgets, listDashboardWidgets } from "./registry";

type DashboardContext = NonNullable<Awaited<ReturnType<typeof resolveDashboardContext>>>;

export async function resolveDashboardContext(session: SessionPayload) {
  const organizationId = getActiveOrganizationId(session);
  if (!organizationId) return { scope: "personal", membership: null, client: false };
  const membership = await requireActiveOrganizationMembership(session, organizationId);
  if (!membership) return null;
  const organizationType = membership.organization.organizationType;
  if (session.activeContext === "DTSC_INTERNAL" && (!isDtscInternalSession(session) || organizationType !== "DTSC_INTERNAL")) return null;
  if (session.activeContext === "ORGANIZATION" && organizationType === "DTSC_INTERNAL") return null;
  return { scope: `organization:${organizationId}`, membership, client: organizationType === "CLIENT" };
}

export async function dashboardDepartmentScope(organizationId: string, membership: DashboardContext["membership"]) {
  if (canAccessOrganizationAdministration(membership?.role)) return { organizationId, isActive: true };
  if (!membership) return null;
  const employee = await prisma.enterpriseEmployee.findFirst({
    where: { organizationId, organizationMemberId: membership.id, archivedAt: null },
    select: { departmentId: true },
  });
  return employee?.departmentId ? { organizationId, isActive: true, id: employee.departmentId } : null;
}

export async function getDashboardComposition(session: SessionPayload, context: DashboardContext, locale: string | null) {
  const organization = context.membership?.organization;
  if (!organization || !context.client) {
    return { shell: { modules: [], adminDecision: null }, widgets: [], subtype: null, sites: [], departments: [] };
  }

  const [shell, selection] = await Promise.all([
    getEnterpriseShellNavigation(organization.id, session.userId, locale),
    getBusinessSubtypeSelection(organization.id),
  ]);
  const subtype = selection?.sectorCode === organization.sectorCode ? selection.businessSubtypeCode : null;
  const available = listDashboardWidgets(shell.modules, subtype, organization.sectorCode);
  const organizationFinanceWidgets = new Set(["finance", "income", "receivables", "payables", "payments", "budgets", "retailLedger"]);
  const siteLimitedFinance = organization.sectorCode === RETAIL_SECTOR_CODE
    && available.some((widget) => organizationFinanceWidgets.has(widget.id))
    && await retailFinanceReadSiteScope(organization.id, session.userId, "VIEW_SALES") !== null;
  const widgets = siteLimitedFinance ? available.filter((widget) => !organizationFinanceWidgets.has(widget.id)) : available;
  const positionCode = context.membership?.positionCode ?? "";
  const preferredDomain = /FINANC|COMPTAB|ACCOUNT|HR_CFO/.test(positionCode) ? "finance"
    : /HR|HUMAN_RESOURCES|PERSONNEL/.test(positionCode) ? "people" : null;
  if (preferredDomain) {
    widgets.sort((left, right) => Number(dashboardWidgets[right.id].domain === preferredDomain) - Number(dashboardWidgets[left.id].domain === preferredDomain));
  }
  const hasDepartmentWidgets = widgets.some((widget) => widget.id === "tasks" || widget.id === "requests" || widget.id === "meetings");
  const departmentsPromise = hasDepartmentWidgets
    ? (async () => {
      const where = await dashboardDepartmentScope(organization.id, context.membership);
      if (!where) return [];
      const departments = await prisma.enterpriseDepartment.findMany({
        where,
        select: { id: true, labelFr: true, labelEn: true },
        orderBy: locale === "en" ? { labelEn: "asc" } : { labelFr: "asc" },
        take: 100,
      });
      return departments.map((entry) => ({ id: entry.id, name: locale === "en" ? entry.labelEn : entry.labelFr }));
    })() : [];
  const sitesPromise = widgets.some((widget) => widget.id === "pos")
    ? (async () => {
      const scope = await retailPosDashboardSiteScope(organization.id, session.userId);
      return prisma.enterpriseSite.findMany({
        where: {
          organizationId: organization.id,
          status: "ACTIVE",
          archivedAt: null,
          ...(scope.isolationEnabled ? { id: { in: scope.salesSiteIds } } : {}),
        },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
        take: 100,
      });
    })() : [];
  const [sites, departments] = await Promise.all([sitesPromise, departmentsPromise]);
  return { shell, widgets, subtype, sites, departments };
}
