import { ConsoleApprovalRule } from "@/components/admin/console-approval-rule";
import { ConsoleSubsection, ConsoleViews } from "@/components/admin/console-subsection";
import { IndividualPermissions } from "@/components/admin/individual-permissions";
import { RoleAccessMatrix } from "@/components/admin/role-access-matrix";
import { parseAdminRoleAccess } from "@/lib/admin-access";
import { canStartApprovals } from "@/lib/console/approvals/rule";
import { postHolders } from "@/lib/console/approvals/service";
import { DTSC_INDIVIDUAL_PERMISSION_CATALOG } from "@/lib/dtsc-individual-permissions";
import { prisma } from "@/lib/prisma";
import type { ConsoleSectionContext } from "./context";
import { userDates } from "./section-utils";

export default async function AccessSection(context: ConsoleSectionContext) {
  const { section, settings, t, view, locale } = context;
  const word = (fr: string, en: string) => locale === "en" ? en : fr;
  const views = [
    { id: "access-roles", label: word("Rôles", "Roles") },
    { id: "access-people", label: word("Permissions individuelles", "Individual permissions") },
    { id: "access-approval", label: word("Second accord", "Second approval") },
  ];
  const title = views.find(({ id }) => id === view)?.label ?? "";
  return (
    <div className="min-w-0 space-y-3">
      <ConsoleViews section={section} active={view} label={t("console.detailSections.jumpNav")} items={views} />
      <ConsoleSubsection id={view ?? "access-roles"} quiet title={title}>
        {view === "access-people" ? <People {...context} /> : view === "access-approval" ? <Approval {...context} /> : <RoleAccessMatrix key={JSON.stringify(settings.adminRoleAccess)} access={parseAdminRoleAccess(settings.adminRoleAccess)} />}
      </ConsoleSubsection>
    </div>
  );
}

async function Approval({ settings }: ConsoleSectionContext) {
  const holders = await postHolders();
  return <ConsoleApprovalRule enabled={settings.consoleSecondApproval} ready={canStartApprovals(holders)} ceo={holders.CEO.map(({ name }) => name)} coo={holders.COO.map(({ name }) => name)} />;
}

async function People({ user }: ConsoleSectionContext) {
  const [grants, employees] = await Promise.all([
    prisma.dtscIndividualPermissionGrant.findMany({ where: { revokedAt: null, OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }] }, orderBy: { updatedAt: "desc" }, take: 500, select: { id: true, userId: true, permissionCode: true, effect: true, reason: true, validUntil: true } }),
    prisma.hrcfoEmployee.findMany({ where: { status: { not: "EXITED" }, userId: { not: null } }, orderBy: { fullName: "asc" }, take: 500, select: { userId: true, fullName: true, jobTitle: true, position: { select: { title: true } } } }),
  ]);
  const accounts = await prisma.user.findMany({ where: { id: { in: [...new Set([...grants.map(({ userId }) => userId), ...employees.flatMap(({ userId }) => userId ?? [])])] } }, select: { id: true, name: true, status: true } });
  const account = new Map(accounts.map((item) => [item.id, item]));
  return (
    <IndividualPermissions
      preferences={userDates(user)} catalog={DTSC_INDIVIDUAL_PERMISSION_CATALOG}
      grants={grants.map((grant) => ({ id: grant.id, person: account.get(grant.userId)?.name ?? "—", code: grant.permissionCode, effect: grant.effect, reason: grant.reason, validUntil: grant.validUntil?.toISOString() ?? null }))}
      people={employees.flatMap((employee) => employee.userId && account.get(employee.userId)?.status === "ACTIVE" ? [{ userId: employee.userId, name: employee.fullName, post: employee.position?.title ?? employee.jobTitle }] : [])}
    />
  );
}
