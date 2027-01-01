import Link from "next/link";
import type { ClientOrganization } from "@/components/admin/client-organization-actions";
import { ClientOrganizationRecord, type ClientRecordView } from "@/components/admin/client-organization-record";
import { ClientOrganizationsPanel } from "@/components/admin/client-organizations-panel";
import { EmptyState } from "@/components/workspace/empty-state";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { consoleAssistance } from "@/lib/assistance/lists";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { exportHref } from "@/lib/console/console-export";
import { getConsoleClientRecord } from "@/lib/console/console-client-record";
import { getConsoleClientOrganizationsDataset } from "@/lib/console/console-organizations";
import { getConsoleSectionHref } from "@/lib/console/console-routes";
import { toJsonSafe } from "@/lib/console/console-utils";
import { prisma } from "@/lib/prisma";
import type { ConsoleSectionContext } from "./context";
import { enumOptions } from "./section-utils";

export default function OrganizationsSection(context: ConsoleSectionContext) {
  return context.params.organization ? <Company {...context} organizationId={context.params.organization} /> : <Companies {...context} />;
}

/** `?organization=` is the address of one company. Each block follows the right of its own section; the others are not read. */
async function Company({ user, locale, params, canManage, can, allowedMap, organizationId }: ConsoleSectionContext & { organizationId: string }) {
  const list = { ...params, organization: undefined };
  const sees = { billing: allowedMap.get("subscriptions") === true, support: allowedMap.get("support") === true, activity: allowedMap.get("security-audit") === true };
  const [record, sectors, canBill, assistance] = await Promise.all([
    getConsoleClientRecord(organizationId, { locale, sees }),
    canManage ? prisma.businessSector.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { labelFr: "asc" }], select: { id: true, labelFr: true, labelEn: true } }) : [],
    sees.billing ? can(CONSOLE_CAPABILITIES.SUBSCRIPTIONS_MANAGE) : false,
    can(CONSOLE_CAPABILITIES.SUPPORT_MANAGE).then((allowed) => allowed ? consoleAssistance({ organizationId, userId: user.id }) : null),
  ]);
  const listHref = getConsoleSectionHref("organizations", list);
  if (!record) return (
    <EmptyState
      title={locale === "en" ? "This company is not in the list" : "Cette entreprise n’est pas dans la liste"}
      description={locale === "en" ? "It was deleted, or the link is incomplete." : "Elle a été supprimée, ou le lien est incomplet."}
      action={<Link href={listHref} className="inline-flex min-h-11 items-center font-medium text-dtsc-blue underline">{locale === "en" ? "All companies" : "Toutes les entreprises"}</Link>}
    />
  );
  return <ClientOrganizationRecord record={toJsonSafe(record) as unknown as ClientRecordView} sectors={sectors} listHref={listHref} canManage={canManage} canBill={canBill} canOpenAccounts={allowedMap.get("users") === true} assistance={assistance} timezone={user.timezone} />;
}

async function Companies({ user, locale, t, params, pathname, pageSize, canManage, can }: ConsoleSectionContext) {
  const filters = { modules: params.modules, search: params.search, status: params.status, sectorId: params.sectorId, planId: params.planId };
  const [dataset, canExport] = await Promise.all([
    getConsoleClientOrganizationsDataset({ ...filters, locale, page: params.page, pageSize }),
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
      <ClientOrganizationsPanel canManage={canManage} organizations={toJsonSafe(dataset.clientOrganizations) as unknown as ClientOrganization[]} plans={dataset.billingPlans} sectors={dataset.businessSectors} />
      <ConsoleServerPagination locale={locale} pagination={dataset.pagination} pathname={pathname} searchParams={filters} />
    </div>
  );
}
