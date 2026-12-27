import { UserRole, UserStatus } from "@prisma/client";
import { AdminDataTables } from "@/components/admin/admin-data-tables";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { ConsoleSubsection, ConsoleViews } from "@/components/admin/console-subsection";
import { CreateUserForm } from "@/components/admin/create-user-form";
import { NewsletterSubscribersManager } from "@/components/admin/newsletter-subscribers-manager";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { clientCompanyName } from "@/lib/console/console-client-record";
import { exportHref } from "@/lib/console/console-export";
import { getConsoleUsersDataset } from "@/lib/console/console-users";
import { toJsonSafe } from "@/lib/console/console-utils";
import type { ConsoleSectionContext } from "./context";
import { companyFilter, enumOptions, enumValue } from "./section-utils";

export default async function UsersSection(context: ConsoleSectionContext) {
  const { section, user, t, view, canManage } = context;
  const newsletter = user.role === UserRole.ADMIN && view === "users-newsletter";
  return (
    <div className="min-w-0 space-y-3">
      {user.role === UserRole.ADMIN ? <ConsoleViews section={section} active={newsletter ? view : "users-list"} label={t("console.detailSections.jumpNav")} items={[
        { id: "users-list", label: t("console.detailSections.userList") },
        { id: "users-newsletter", label: t("console.detailSections.newsletter") },
      ]} /> : null}
      {newsletter
        ? <ConsoleSubsection id="users-newsletter" quiet title={t("console.detailSections.newsletter")}><NewsletterSubscribersManager canManage={canManage} /></ConsoleSubsection>
        : <ConsoleSubsection id="users-list" quiet title={t("console.detailSections.userList")}><Accounts {...context} /></ConsoleSubsection>}
    </div>
  );
}

async function Accounts({ user, locale, t, params, view, pathname, pageSize, canManage, can }: ConsoleSectionContext) {
  const role = enumValue(UserRole, params.role);
  const status = enumValue(UserStatus, params.status);
  const [dataset, company] = await Promise.all([
    getConsoleUsersDataset({ page: params.page, pageSize, search: params.search, role, status, organizationId: params.organizationId }),
    clientCompanyName(params.organizationId),
  ]);
  return (
    <div className="min-w-0 space-y-3">
      {canManage ? <CreateUserForm canAssignAdmin={user.role === UserRole.ADMIN} startOpen={view === "users-create"} /> : null}
      <ConsoleListTools
        search={params.search} searchLabel={t("console.filters.searchUsers")} total={dataset.pagination.total} pageSize={pageSize} userId={user.id}
        filters={[
          { name: "role", label: t("console.filters.role"), value: role, options: enumOptions(Object.values(UserRole), locale), quick: ["ADMIN", "MANAGER", "SUPPORT"] },
          { name: "status", label: t("console.filters.status"), value: status, options: enumOptions(Object.values(UserStatus), locale) },
          ...companyFilter(t, params.organizationId, company),
        ]}
        exports={await can(CONSOLE_CAPABILITIES.AUDIT_EXPORT) ? [{ href: exportHref("users", params), label: locale === "en" ? "Export users" : "Exporter les utilisateurs" }] : []}
      />
      <AdminDataTables users={toJsonSafe(dataset.users)} canManageUsers={canManage} canManageAdmins={user.role === UserRole.ADMIN} />
      <ConsoleServerPagination locale={locale} pagination={dataset.pagination} pathname={pathname} searchParams={{ search: params.search, role, status, organizationId: params.organizationId }} />
    </div>
  );
}
