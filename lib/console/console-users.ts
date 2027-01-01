import { Prisma, UserRole, UserStatus } from "@prisma/client";
import { buildConsolePagination, normalizeConsoleSearch, parseConsolePagination } from "@/lib/console/console-pagination";
import { prisma } from "@/lib/prisma";

export type ConsoleUserQuery = {
  page?: string | number | null;
  pageSize?: string | number | null;
  search?: string | null;
  role?: UserRole;
  status?: UserStatus;
  organizationId?: string | null;
};

export async function getConsoleUsersDataset(input: ConsoleUserQuery = {}) {
  const paging = parseConsolePagination({ page: input.page, pageSize: input.pageSize, defaultPageSize: 25, maxPageSize: 100 });
  const where = consoleUserWhere(input);
  const filteredTotal = await prisma.user.count({ where });
  const pagination = buildConsolePagination(filteredTotal, paging.page, paging.pageSize);
  const users = await prisma.user.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    // Rows go to a client component: name every column the list shows.
    select: { id: true, name: true, email: true, companyName: true, role: true, status: true },
    skip: (pagination.page - 1) * pagination.pageSize,
    take: paging.take,
  });
  return { users, pagination };
}

export function consoleUserWhere(input: ConsoleUserQuery): Prisma.UserWhereInput {
  const search = normalizeConsoleSearch(input.search);
  return {
    ...(input.role ? { role: input.role } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.organizationId
      ? { organizationMemberships: { some: { organizationId: input.organizationId, status: "ACTIVE", removedAt: null } } }
      : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
            { companyName: { contains: search, mode: "insensitive" } },
            { jobTitle: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}
