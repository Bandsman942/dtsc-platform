import { ClientOrganizationsPanel } from "@/components/admin/client-organizations-panel";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { exportHref } from "@/lib/console/console-export";
import { getConsoleClientOrganizationsDataset } from "@/lib/console/console-organizations";
import { toJsonSafe } from "@/lib/console/console-utils";
import type { ConsoleSectionContext } from "./context";
import { enumOptions } from "./section-utils";

export default async function OrganizationsSection({ user, locale, t, params, pathname, pageSize, canManage, can }: ConsoleSectionContext) {
  const filters = { modules: params.modules, search: params.search, status: params.status, sectorId: params.sectorId, planId: params.planId };
  const [dataset, canBill, canExport] = await Promise.all([
    getConsoleClientOrganizationsDataset({ ...filters, locale, page: params.page, pageSize }),
    canManage ? can(CONSOLE_CAPABILITIES.SUBSCRIPTIONS_MANAGE) : false,
    can(CONSOLE_CAPABILITIES.AUDIT_EXPORT),
  ]);
  return (
    <div className="min-w-0 space-y-3">
      <ConsoleListTools
        search={params.search} searchLabel={t("console.filters.searchOrganizations")} total={dataset.pagination.total} pageSize={pageSize} userId={user.id}
        filters={[
          { name: "status", label: t("console.filters.status"), value: params.status, options: enumOptions(["DRAFT", "PENDING", "ACTIVE", "SUSPENDED", "ARCHIVED"], locale), quick: ["ACTIVE", "SUSPENDED", "DRAFT"] },
          { name: "planId", label: t("console.filters.plan"), value: params.planId, options: dataset.billingPlans.map((plan) => ({ value: plan.id, label: plan.name })) },
          { name: "sectorId", label: t("console.filters.sector"), value: params.sectorId, options: dataset.businessSectors.map((sector) => ({ value: sector.id, label: locale === "en" ? sector.labelEn : sector.labelFr })) },
          { name: "modules", label: t("console.filters.modules"), value: params.modules, options: [{ value: "enabled", label: t("console.filters.modulesEnabled") }] },
        ]}
        exports={canExport ? [{ href: exportHref("organizations", params), label: locale === "en" ? "Export organizations" : "Exporter les entreprises" }] : []}
      />
      <ClientOrganizationsPanel canManage={canManage} canBill={canBill} organizations={toJsonSafe(dataset.clientOrganizations)} plans={dataset.billingPlans} sectors={dataset.businessSectors} />
      <ConsoleServerPagination locale={locale} pagination={dataset.pagination} pathname={pathname} searchParams={filters} />
    </div>
  );
}
