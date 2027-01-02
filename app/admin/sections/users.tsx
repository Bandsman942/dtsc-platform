import { UserRole, UserStatus } from "@prisma/client";
import { AccountBoard } from "@/components/admin/account-board";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { ConsoleSubsection } from "@/components/admin/console-subsection";
import { CreateUserForm } from "@/components/admin/create-user-form";
import { parseAdminRoleAccess } from "@/lib/admin-access";
import { getConsoleAccount } from "@/lib/console/console-account";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { clientCompanyName } from "@/lib/console/console-client-record";
import { exportHref } from "@/lib/console/console-export";
import { CONSOLE_SECTION_GROUPS, CONSOLE_SPACE_SECTIONS } from "@/lib/console/console-routes";
import { getConsoleUsersDataset } from "@/lib/console/console-users";
import type { ConsoleSectionContext } from "./context";
import { companyFilter, enumOptions, enumValue, listHref, userDates } from "./section-utils";

export default async function UsersSection(context: ConsoleSectionContext) {
  return <ConsoleSubsection id="users-list" quiet title={context.t("console.detailSections.userList")}><Accounts {...context} /></ConsoleSubsection>;
}

async function Accounts({ user, settings, locale, t, params, view, pathname, pageSize, canManage, can, allowedMap }: ConsoleSectionContext) {
  const role = enumValue(UserRole, params.role);
  const status = enumValue(UserStatus, params.status);
  const sees = { security: allowedMap.get("security-audit") === true };
  const [dataset, company, account, canExport] = await Promise.all([
    getConsoleUsersDataset({ page: params.page, pageSize, search: params.search, role, status, organizationId: params.organizationId }),
    clientCompanyName(params.organizationId),
    params.open ? getConsoleAccount(params.open, { locale, adminRoleAccess: parseAdminRoleAccess(settings.adminRoleAccess), sees }) : null,
    can(CONSOLE_CAPABILITIES.AUDIT_EXPORT),
  ]);
  const admin = user.role === UserRole.ADMIN;
  const kept = { search: params.search, role, status, organizationId: params.organizationId };
  return (
    <>
      {canManage ? <CreateUserForm canAssignAdmin={admin} startOpen={view === "users-create"} limits={{ messages: settings.defaultDailyMessageLimit, tokens: settings.defaultDailyTokenLimit }} /> : null}
      <AccountBoard
        rows={dataset.users.map(({ id, name, email, companyName, role: accountRole, status: accountStatus }) => ({ id, name, email, companyName, role: accountRole, status: accountStatus }))}
        account={account} missing={Boolean(params.open) && !account} preferences={userDates(user)} filtered={Boolean(params.search || role || status || params.organizationId)}
        may={{ manage: canManage, admin, self: account?.id === user.id, companies: allowedMap.get("organizations") === true, log: sees.security }}
        spaces={CONSOLE_SECTION_GROUPS.map((group) => ({ label: locale === "en" ? group.labelEn : group.labelFr, sections: CONSOLE_SPACE_SECTIONS[group.id].map((id) => ({ id, label: t(`console.sections.${id}.label`) })) }))}
        backHref={listHref(pathname, { ...kept, page: params.page, pageSize: params.pageSize })}
        tools={(
          <ConsoleListTools
            search={params.search} searchLabel={t("console.filters.searchUsers")} total={dataset.pagination.total} pageSize={pageSize} userId={user.id}
            filters={[
              { name: "role", label: t("console.filters.role"), value: role, options: enumOptions(Object.values(UserRole), locale), quick: ["ADMIN", "MANAGER", "SUPPORT"] },
              { name: "status", label: t("console.filters.status"), value: status, options: enumOptions(Object.values(UserStatus), locale) },
              ...companyFilter(t, params.organizationId, company),
            ]}
            exports={canExport ? [{ href: exportHref("users", params), label: locale === "en" ? "Export accounts" : "Exporter les comptes" }] : []}
          />
        )}
        pagination={<ConsoleServerPagination locale={locale} pagination={dataset.pagination} pathname={pathname} searchParams={kept} />}
      />
    </>
  );
}
