import { Prisma } from "@prisma/client";
import { offerText } from "@/lib/billing/offer-text";
import { buildConsolePagination, normalizeConsoleSearch, parseConsolePagination } from "@/lib/console/console-pagination";
import { CLIENT_ADMIN_ROLES } from "@/lib/console/client-roles";
import { prisma } from "@/lib/prisma";

/** What the list and the forms show. The settings and the brand a company keeps in its own space stay on the server. */
export const clientOrganizationSelect = {
  id: true, name: true, slug: true, status: true, industry: true, sectorId: true, sectorCode: true, country: true, city: true,
  email: true, phone: true, address: true, timezone: true, notes: true, createdAt: true, updatedAt: true,
  // Administrators are read on their own: among the first accounts of a large company they could be missed.
  members: {
    where: { role: { in: CLIENT_ADMIN_ROLES }, status: { in: ["ACTIVE", "INVITED"] }, removedAt: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, role: true, status: true, user: { select: { id: true, name: true, email: true } } },
    take: 50,
  },
  subscriptions: {
    select: { id: true, status: true, expiresAt: true, trialEndsAt: true, plan: { select: { id: true, name: true, nameEn: true } } },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    take: 1,
  },
  businessSector: { select: { labelFr: true, labelEn: true } },
} satisfies Prisma.OrganizationSelect;

export async function getConsoleClientOrganizationsDataset(input: {
  page?: string | number | null;
  pageSize?: string | number | null;
  search?: string | null;
  status?: string | null;
  sectorId?: string | null;
  modules?: string | null;
  planId?: string | null;
  locale?: "fr" | "en";
} = {}) {
  const paging = parseConsolePagination({ page: input.page, pageSize: input.pageSize, defaultPageSize: 20, maxPageSize: 100 });
  const search = normalizeConsoleSearch(input.search);
  const where = await consoleOrganizationFilter(input);
  const total = await prisma.organization.count({ where });
  const pagination = buildConsolePagination(total, paging.page, paging.pageSize);
  const [clientOrganizations, billingPlans, businessSectors, statusBreakdown] = await Promise.all([
    prisma.organization.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: clientOrganizationSelect,
      skip: (pagination.page - 1) * pagination.pageSize,
      take: paging.take,
    }),
    prisma.billingPlan.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, nameEn: true, slug: true },
    }),
    prisma.businessSector.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { labelFr: "asc" }],
      select: { id: true, code: true, labelFr: true, labelEn: true, descriptionFr: true, descriptionEn: true, icon: true, color: true },
    }),
    prisma.organization.groupBy({ by: ["status"], where: { organizationType: "CLIENT", deletedAt: null }, _count: { _all: true } }),
  ]);

  const inLanguage = <T extends { name: string; nameEn: string | null }>(plan: T) => ({ ...plan, name: offerText(plan, input.locale).name });
  return {
    clientOrganizations: clientOrganizations.map((organization) => ({ ...organization, subscriptions: organization.subscriptions.map((subscription) => ({ ...subscription, plan: inLanguage(subscription.plan) })) })),
    billingPlans: billingPlans.map(inLanguage),
    businessSectors,
    pagination,
    filters: { search, status: input.status || null, sectorId: input.sectorId || null, planId: input.planId || null },
    statusBreakdown: statusBreakdown.map((item) => ({ status: item.status, count: item._count._all })),
    freshness: new Date().toISOString(),
  };
}

export function consoleOrganizationWhere(input: { search?: string | null; status?: string | null; sectorId?: string | null; modules?: string | null }): Prisma.OrganizationWhereInput {
  const search = normalizeConsoleSearch(input.search);
  return {
    organizationType: "CLIENT",
    deletedAt: null,
    ...(input.modules === "enabled" ? { enterpriseModules: { some: { isEnabled: true } } } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.sectorId ? { sectorId: input.sectorId } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { slug: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
            { sector: { contains: search, mode: "insensitive" } },
            { industry: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}

/** The same filter for the list and its export. An offer means the current contract, not one the company left. */
export async function consoleOrganizationFilter(input: Parameters<typeof consoleOrganizationWhere>[0] & { planId?: string | null }): Promise<Prisma.OrganizationWhereInput> {
  const where = consoleOrganizationWhere(input);
  if (!input.planId) return where;
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT o.id FROM "Organization" o
    JOIN LATERAL (
      SELECT "planId" FROM "OrganizationSubscription" WHERE "organizationId" = o.id
      ORDER BY "updatedAt" DESC, "createdAt" DESC, id DESC LIMIT 1
    ) current ON true
    WHERE current."planId" = ${input.planId}`);
  return { ...where, id: { in: rows.map((row) => row.id) } };
}
