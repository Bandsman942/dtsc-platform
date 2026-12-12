import { getEnterpriseShellNavigation } from "@/lib/enterprise/enterprise-navigation";
import { getBusinessSubtypeSelection } from "@/lib/enterprise/business-subtype-selection";
import { getActiveOrganizationId, isDtscInternalSession, requireActiveOrganizationMembership } from "@/lib/organizations";
import { retailPosDashboardSiteScope } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";
import { dashboardWidgets, listDashboardWidgets } from "./registry";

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

export async function getDashboardComposition(session: SessionPayload, context: NonNullable<Awaited<ReturnType<typeof resolveDashboardContext>>>, locale: string | null) {
  const organization = context.membership?.organization;
  if (!organization || !context.client) {
    return { shell: { modules: [], adminDecision: null }, widgets: [], subtype: null, sites: [] };
  }

  const [shell, selection] = await Promise.all([
    getEnterpriseShellNavigation(organization.id, session.userId, locale),
    getBusinessSubtypeSelection(organization.id),
  ]);
  const subtype = selection?.sectorCode === organization.sectorCode ? selection.businessSubtypeCode : null;
  const widgets = listDashboardWidgets(shell.modules, subtype);
  const positionCode = context.membership?.positionCode ?? "";
  const preferredDomain = /FINANC|COMPTAB|ACCOUNT|HR_CFO/.test(positionCode) ? "finance"
    : /HR|HUMAN_RESOURCES|PERSONNEL/.test(positionCode) ? "people" : null;
  if (preferredDomain) {
    widgets.sort((left, right) => Number(dashboardWidgets[right.id].domain === preferredDomain) - Number(dashboardWidgets[left.id].domain === preferredDomain));
  }
  let sites: Array<{ id: string; name: string }> = [];
  if (widgets.some((widget) => widget.id === "pos")) {
    const scope = await retailPosDashboardSiteScope(organization.id, session.userId);
    sites = await prisma.enterpriseSite.findMany({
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
  }
  return { shell, widgets, subtype, sites };
}
