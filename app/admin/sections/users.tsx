import { UserRole, UserStatus } from "@prisma/client";
import { AdminDataTables } from "@/components/admin/admin-data-tables";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { ConsoleSubsection } from "@/components/admin/console-subsection";
import { CreateUserForm } from "@/components/admin/create-user-form";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { clientCompanyName } from "@/lib/console/console-client-record";
import { exportHref } from "@/lib/console/console-export";
import { getConsoleUsersDataset } from "@/lib/console/console-users";
import { toJsonSafe } from "@/lib/console/console-utils";
import type { ConsoleSectionContext } from "./context";
import { companyFilter, enumOptions, enumValue } from "./section-utils";

export default async function UsersSection(context: ConsoleSectionContext) {
  return <ConsoleSubsection id="users-list" quiet title={context.t("console.detailSections.userList")}><Accounts {...context} /></ConsoleSubsection>;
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
