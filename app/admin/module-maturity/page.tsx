import Link from "next/link";
import { redirect } from "next/navigation";
import { ErpCommercialReadinessDashboard } from "@/components/admin/erp-commercial-readiness-dashboard";
import { ConsoleSectionTabs } from "@/components/admin/console-section-tabs";
import { AppShell } from "@/components/layout/app-shell";
import { canAccessAdministration } from "@/lib/admin-access";
import { getSession, requireUser } from "@/lib/auth";
import { listCommercialMaturityCards } from "@/lib/commercial-maturity-governance";
import { CONSOLE_CAPABILITIES, getConsoleAccessDecision } from "@/lib/console/console-capabilities";
import { buildConsoleNavigation, getConsoleSectionAccess } from "@/lib/console/console-navigation";
import { CONSOLE_SECTION_GROUP } from "@/lib/console/console-routes";
import { DTSC_SPECIAL_PERMISSIONS, hasDtscIndividualPermission } from "@/lib/dtsc-individual-permissions";
import { getDashboardUrl } from "@/lib/domains";
import { isDtscInternalSession } from "@/lib/organizations";
import { translate } from "@/lib/i18n";
import { getAppSettings } from "@/lib/settings";
import { parseAdminRoleAccess } from "@/lib/admin-access";

export default async function CommercialReadinessPage({ searchParams }: { searchParams: Promise<{ validation?: string }> }) {
  const pending = (await searchParams).validation === "pending";
  const user = await requireUser();
  const session = await getSession();
  if (!isDtscInternalSession(session) || !canAccessAdministration(user.role)) redirect(getDashboardUrl());
  const settings = await getAppSettings();
  const adminRoleAccess = parseAdminRoleAccess(settings.adminRoleAccess);
  const access = await getConsoleAccessDecision({ user, capability: CONSOLE_CAPABILITIES.MODULE_MATURITY_READ, adminRoleAccess });
  if (!access.allowed) redirect("/admin");
  const isAdmin = user.role === "ADMIN";
  const [cards, canManage, canPromoteCommercial, canDegrade] = await Promise.all([
    listCommercialMaturityCards(),
    isAdmin ? Promise.resolve(true) : hasDtscIndividualPermission(user.id, DTSC_SPECIAL_PERMISSIONS.MANAGE_COMMERCIAL_MATURITY),
    isAdmin ? Promise.resolve(true) : hasDtscIndividualPermission(user.id, DTSC_SPECIAL_PERMISSIONS.PROMOTE_COMMERCIAL_READY),
    isAdmin ? Promise.resolve(true) : hasDtscIndividualPermission(user.id, DTSC_SPECIAL_PERMISSIONS.DEGRADE_COMMERCIAL_MATURITY),
  ]);
  const navigation = buildConsoleNavigation(await getConsoleSectionAccess(user, adminRoleAccess), "module-maturity", user.locale);
  const space = navigation.spaces.find((item) => item.id === navigation.activeSpace);
  return (
    <AppShell user={user} consoleNavigation={navigation}>
      <div className="w-full min-w-0 max-w-full space-y-4">
        <ConsoleSectionTabs tabs={navigation.sections.filter((item) => CONSOLE_SECTION_GROUP[item.id] === navigation.activeSpace)} active="module-maturity" label={translate(user.locale, "console.workspace.tabs").replace("{space}", space?.label || "")} />
        {pending ? <Link className="inline-flex min-h-11 items-center font-bold text-dtsc-blue underline" href="/admin/module-maturity">{user.locale === "en" ? "Pending evidence · Show all modules" : "Preuves en attente · Voir tous les modules"}</Link> : null}
        <ErpCommercialReadinessDashboard guideCode="COMMERCIAL_MATURITY_KANBAN" cards={pending ? cards.filter((card) => card.pendingEvidenceCount) : cards} locale={user.locale} canManage={canManage} canPromoteCommercial={canPromoteCommercial} canDegrade={canDegrade} />
      </div>
    </AppShell>
  );
}
