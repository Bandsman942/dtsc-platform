import { NextResponse } from "next/server";
import { z } from "zod";
import { formatEnumLabel } from "@/lib/labels";
import { prisma } from "@/lib/prisma";
import { normalizePublicSearch, searchPublicPages, type PublicSearchItem } from "@/lib/public-search";

const querySchema = z.object({
  q: z.string().trim().max(80).default(""),
  lang: z.enum(["fr", "en"]).catch("fr"),
});

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = querySchema.safeParse({ q: url.searchParams.get("q") || "", lang: url.searchParams.get("lang") });

  if (!parsed.success) {
    return NextResponse.json({ results: [] satisfies PublicSearchItem[] }, { status: 400 });
  }

  const query = parsed.data.q;
  const staticResults = searchPublicPages(query, parsed.data.lang);
  const normalizedQuery = normalizePublicSearch(query);

  if (!normalizedQuery) {
    return NextResponse.json({ results: staticResults });
  }

  try {
    const publications = await prisma.publicPublication.findMany({
      where: {
        published: true,
        OR: [
          { title: { contains: query, mode: "insensitive" } },
          { excerpt: { contains: query, mode: "insensitive" } },
          { category: { contains: query, mode: "insensitive" } },
          { slug: { contains: query, mode: "insensitive" } },
        ],
      },
      select: { title: true, excerpt: true, slug: true, category: true },
      orderBy: { createdAt: "desc" },
      take: 8,
    });

    const publicationResults = publications.map((publication) => ({
      title: publication.title,
      description: publication.excerpt,
      href: `/ressources/${publication.slug}`,
      category: formatEnumLabel(publication.category),
    }));

    return NextResponse.json({ results: [...staticResults, ...publicationResults].slice(0, 10) });
  } catch {
    return NextResponse.json({ results: staticResults });
  }
}
