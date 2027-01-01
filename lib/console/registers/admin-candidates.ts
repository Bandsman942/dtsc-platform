import { requireConsoleCapability } from "@/lib/admin-api";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { buildConsolePagination, parseConsolePagination } from "@/lib/console/console-pagination";
import { consoleUserWhere } from "@/lib/console/console-users";
import { companyRefusesDtscAccounts, dtscAccount } from "@/lib/dtsc-accounts";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const newsletter = params.get("purpose") === "newsletter";
  const access = await requireConsoleCapability(newsletter ? CONSOLE_CAPABILITIES.USERS_MANAGE : CONSOLE_CAPABILITIES.ORGANIZATIONS_MANAGE);
  if (access.response) return access.response;
  if (newsletter && access.session.role !== "ADMIN") return new Response(null, { status: 403 });
  const { page, take } = parseConsolePagination({ page: params.get("page"), pageSize: 12 });
  const organizationId = newsletter ? null : params.get("organizationId");
  // The company has its own people: an account of DTSC is not offered, and the server refuses it too.
  const withoutDtsc = organizationId ? await companyRefusesDtscAccounts(organizationId) : false;
  const where = {
    ...(withoutDtsc ? { NOT: dtscAccount } : {}),
    ...consoleUserWhere({ status: newsletter ? undefined : "ACTIVE", search: params.get("search") }),
    ...(organizationId ? {
      organizationMemberships: { none: {
        organizationId, removedAt: null, role: { in: ["ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE", "OWNER"] },
        status: { in: ["ACTIVE", "INVITED"] },
      } },
      organizationAdminGrants: { none: {
        organizationId, revokedAt: null, status: { in: ["ACTIVE", "PENDING"] },
      } },
    } : {}),
  };
  const pagination = buildConsolePagination(await prisma.user.count({ where }), page, take);
  const users = await prisma.user.findMany({
    where, select: { id: true, name: true, email: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
    skip: (pagination.page - 1) * take, take,
  });
  return Response.json({ users, pagination });
}
