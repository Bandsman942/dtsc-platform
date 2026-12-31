import { Prisma } from "@prisma/client";
import { buildConsolePagination, normalizeConsoleSearch, parseConsolePagination } from "@/lib/console/console-pagination";
import { prisma } from "@/lib/prisma";

export async function getConsolePublicationsDataset(input: {
  page?: string | number | null;
  pageSize?: string | number | null;
  search?: string | null;
  archived?: boolean;
  published?: boolean | null;
  category?: string | null;
} = {}) {
  const paging = parseConsolePagination({ page: input.page, pageSize: input.pageSize, defaultPageSize: 20, maxPageSize: 100 });
  const search = normalizeConsoleSearch(input.search);
  const where: Prisma.PublicPublicationWhereInput = {
    archivedAt: input.archived ? { not: null } : null,
    ...(typeof input.published === "boolean" ? { published: input.published } : {}),
    ...(input.category ? { category: input.category } : {}),
    ...(search
      ? { OR: [{ title: { contains: search, mode: "insensitive" } }, { slug: { contains: search, mode: "insensitive" } }, { excerpt: { contains: search, mode: "insensitive" } }] }
      : {}),
  };

  const total = await prisma.publicPublication.count({ where });
  const pagination = buildConsolePagination(total,paging.page,paging.pageSize);
  const [publicPublications, categories, publishedCount, draftCount, archivedCount] = await Promise.all([
    prisma.publicPublication.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      include: { author: { select: { name: true, email: true } }, _count: { select: { versions: true, comments: true, reactions: true } } },
      skip: (pagination.page-1)*paging.take,
      take: paging.take,
    }),
    prisma.publicPublication.findMany({ distinct: ["category"], select: { category: true }, orderBy: { category: "asc" } }),
    prisma.publicPublication.count({ where: { published: true, archivedAt: null } }),
    prisma.publicPublication.count({ where: { published: false, archivedAt: null } }),
    prisma.publicPublication.count({ where: { archivedAt: { not: null } } }),
  ]);

  return {
    publicPublications,
    categories: categories.map((item) => item.category),
    summary: { published: publishedCount, drafts: draftCount, archived: archivedCount },
    pagination: buildConsolePagination(total, paging.page, paging.pageSize),
    filters: { search, published: typeof input.published === "boolean" ? input.published : null, category: input.category || null },
    freshness: new Date().toISOString(),
  };
}
