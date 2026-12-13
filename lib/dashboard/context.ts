import { canAccessAdministration } from "@/lib/admin-access";
import { canUseFeature } from "@/lib/billing/entitlements";
import { getEnterpriseShellNavigation } from "@/lib/enterprise/enterprise-navigation";
import { getBusinessSubtypeSelection } from "@/lib/enterprise/business-subtype-selection";
import { canAccessOrganizationAdministration, getActiveOrganizationId, isDtscInternalSession, requireActiveOrganizationMembership } from "@/lib/organizations";
import { RETAIL_SECTOR_CODE } from "@/lib/enterprise/retail/constants";
import { retailFinanceReadSiteScope, retailPosDashboardSiteScope } from "@/lib/enterprise/retail/site-access";
import { getHealthBillingAccess } from "@/lib/health-billing-access";
import { getHealthConsultationAccess } from "@/lib/health-consultation-access";
import { getHealthInsuranceAccess } from "@/lib/health-insurance-access";
import { getHealthLaboratoryAccess } from "@/lib/health-laboratory-access";
import { getHealthPatientAccess } from "@/lib/health-patient-access";
import { getHealthPharmacyAccess } from "@/lib/health-pharmacy-access";
import { listStandardNavigationItems } from "@/lib/modules/standard-module-navigation";
import { MODULE_NAVIGATION_GROUPS, getModuleNavigationGroupLabel } from "@/lib/navigation/module-navigation-groups";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";
import { dashboardWidgetPriority, listDashboardWidgets, organizationWideRetailWidgets, type DashboardApplication, type DashboardWidgetId } from "./registry";

type DashboardContext = NonNullable<Awaited<ReturnType<typeof resolveDashboardContext>>>;
type HealthRead = { session: SessionPayload; organizationId: string; action: "read" };

const healthVisibility: Partial<Record<DashboardWidgetId, (input: HealthRead) => Promise<boolean>>> = {
  clinical: async (input) => Boolean((await getHealthConsultationAccess(input))?.canViewSensitive),
  patients: async (input) => Boolean((await getHealthPatientAccess(input))?.canViewSensitive),
  laboratory: async (input) => Boolean((await getHealthLaboratoryAccess(input))?.canViewSensitive),
  medicalBilling: async (input) => Boolean((await getHealthBillingAccess(input))?.canViewReports),
  insurance: async (input) => Boolean((await getHealthInsuranceAccess(input))?.canViewReports),
  hospitalDispensing: async (input) => {
    const access = await getHealthPharmacyAccess(input);
    return Boolean(access?.canViewSensitive && access.canViewMovements);
  },
};

export async function resolveDashboardContext(session: SessionPayload) {
  const organizationId = getActiveOrganizationId(session);
  if (!organizationId) {
    const community = session.activeContext === "COMMUNITY";
    return { scope: community ? "community" : "personal", membership: null, client: false };
  }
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

async function getStandardDashboardApplications(session: SessionPayload, context: DashboardContext, locale: string | null): Promise<DashboardApplication[]> {
  const organization = context.membership?.organization;
  const internal = Boolean(organization && isDtscInternalSession(session));
  const [collaboration, employee] = await Promise.all([
    organization && !internal ? canUseFeature(organization.id, "collaborators") : { allowed: true },
    internal ? prisma.hrcfoEmployee.findFirst({ where: { userId: session.userId, status: { not: "EXITED" } }, select: { id: true } }) : null,
  ]);
  const codes = [
    "GLOBAL_CHATBOT", "ANNOUNCEMENTS",
    ...(collaboration.allowed ? ["COLLABORATORS"] : []),
    ...(internal && employee ? ["DTSC_ACTIVITIES"] : []),
    ...(internal && canAccessAdministration(session.role) ? ["DTSC_INTERNAL_ADMIN"] : []),
  ];
  return listStandardNavigationItems({ includeCodes: codes, locale }).flatMap(({ code, href, label }) => {
    const group = MODULE_NAVIGATION_GROUPS.find((item) => item.subgroups.some((subgroup) => subgroup.standardModuleCodes.includes(code)));
    return group ? [{ code, href, label, navigationGroupLabel: getModuleNavigationGroupLabel(group, locale) }] : [];
  });
}

export async function getDashboardComposition(session: SessionPayload, context: DashboardContext, locale: string | null) {
  const membership = context.membership;
  const organization = membership?.organization;
  if (!membership || !organization || !context.client) {
    const applications = await getStandardDashboardApplications(session, context, locale);
    return { shell: { modules: [], adminDecision: null }, applications, widgets: [], subtype: null, sites: [], departments: [], warehouses: [] };
  }

  const [shell, selection] = await Promise.all([
    getEnterpriseShellNavigation(organization.id, session.userId, locale),
    getBusinessSubtypeSelection(organization.id),
  ]);
  const subtype = selection?.sectorCode === organization.sectorCode ? selection.businessSubtypeCode : null;
  const available = listDashboardWidgets(shell.modules, subtype, organization.sectorCode);
  const isRetail = organization.sectorCode === RETAIL_SECTOR_CODE;
  const [financeSites, posScope] = await Promise.all([
    isRetail && available.some((widget) => organizationWideRetailWidgets.has(widget.id))
      ? retailFinanceReadSiteScope(organization.id, session.userId, "VIEW_SALES") : null,
    available.some((widget) => widget.id === "pos")
      ? retailPosDashboardSiteScope(organization.id, session.userId) : null,
  ]);
  const canReadPos = posScope && (!posScope.isolationEnabled || posScope.salesSiteIds.length > 0);
  const sectorWidgets = available.filter((widget) => (
    (widget.id !== "pos" || canReadPos) && (financeSites === null || !organizationWideRetailWidgets.has(widget.id))
  ));
  const checks = organization.sectorCode === "HEALTH_CARE" ? await Promise.all(sectorWidgets.map((widget) =>
    healthVisibility[widget.id]?.({ session, organizationId: organization.id, action: "read" }).catch(() => false) ?? true,
  )) : null;
  const widgets = checks ? sectorWidgets.filter((_, index) => checks[index]) : sectorWidgets;
  const { positionCode, role } = membership;
  widgets.sort((left, right) => dashboardWidgetPriority(right.id, positionCode, role) - dashboardWidgetPriority(left.id, positionCode, role));
  const hasDepartmentWidgets = widgets.some((widget) => widget.id === "tasks" || widget.id === "requests" || widget.id === "meetings");
  const departmentsPromise = hasDepartmentWidgets
    ? (async () => {
      const where = await dashboardDepartmentScope(organization.id, membership);
      if (!where) return [];
      const departments = await prisma.enterpriseDepartment.findMany({
        where,
        select: { id: true, labelFr: true, labelEn: true },
        orderBy: locale === "en" ? { labelEn: "asc" } : { labelFr: "asc" },
        take: 100,
      });
      return departments.map((entry) => ({ id: entry.id, name: locale === "en" ? entry.labelEn : entry.labelFr }));
    })() : [];
  const sitesPromise = canReadPos
    ? prisma.enterpriseSite.findMany({
        where: {
          organizationId: organization.id,
          status: "ACTIVE",
          archivedAt: null,
          ...(posScope.isolationEnabled ? { id: { in: posScope.salesSiteIds } } : {}),
        },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
        take: 100,
      })
    : [];
  const warehousesPromise = widgets.some((widget) => widget.id === "stock" || widget.id === "stockMovements")
    ? (async () => {
      const sites = organization.sectorCode === RETAIL_SECTOR_CODE
        ? await retailFinanceReadSiteScope(organization.id, session.userId, "VIEW_STOCK") : null;
      if (sites?.length === 0) return [];
      return prisma.enterpriseWarehouse.findMany({
        where: { organizationId: organization.id, status: "ACTIVE", archivedAt: null, ...(sites ? { siteId: { in: sites } } : {}) },
        select: { id: true, name: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: 100,
      });
    })() : [];
  const [sites, departments, warehouses] = await Promise.all([sitesPromise, departmentsPromise, warehousesPromise]);
  return { shell, applications: shell.modules, widgets, subtype, sites, departments, warehouses };
}
