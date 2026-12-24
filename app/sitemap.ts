import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { headers } from "next/headers";
import { getCurrentHostType, getDocsBaseUrl, getPublicBaseUrl } from "@/lib/domains";
import { PUBLIC_DOCUMENTATION } from "@/lib/public-documentation";
import { publicAbsoluteUrl, publicLanguageAlternates } from "@/lib/public-page-metadata";
import { isTranslatedPublicPath, serviceIds, servicePath } from "@/lib/public-urls";

const publicRoutes: Array<{ path: string; priority: number }> = [
  { path: "/", priority: 1 },
  { path: "/services", priority: 0.92 },
  { path: "/dtsc-platform", priority: 0.94 },
  ...serviceIds.map((id) => ({ path: servicePath(id) as string, priority: 0.9 })),
  { path: "/tarifs", priority: 0.9 },
  { path: "/secteurs", priority: 0.9 },
  { path: "/projets", priority: 0.84 },
  { path: "/ressources", priority: 0.88 },
  { path: "/documentation", priority: 0.9 },
  { path: "/a-propos", priority: 0.84 },
  { path: "/contact", priority: 0.9 },
  { path: "/data-afrique", priority: 0.86 },
  { path: "/conditions-utilisation", priority: 0.45 },
  { path: "/politique-confidentialite", priority: 0.45 },
  { path: "/politique-cookies", priority: 0.45 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const requestHeaders = await headers();
  if (getCurrentHostType(requestHeaders.get("host")) === "docs") {
    const baseUrl = getDocsBaseUrl() || "https://docs.dtsc-platform.com";
    return [
      { url: new URL("/", baseUrl).toString(), changeFrequency: "weekly", priority: 1 },
      ...PUBLIC_DOCUMENTATION.flatMap((entry) =>
        (["fr", "en"] as const).map((lang) => ({
          url: new URL("/?guide=" + encodeURIComponent(entry.slug) + "&lang=" + lang, baseUrl).toString(),
          changeFrequency: "monthly" as const,
          priority: entry.audience === "users" ? 0.76 : 0.68,
        }))
      ),
    ];
  }
  const publicBaseUrl = getPublicBaseUrl() || "https://dtsc-platform.com";
  const now = new Date();
  const staticEntries = publicRoutes.flatMap((route) => {
    const entry = {
      lastModified: now,
      changeFrequency: route.path === "/" ? ("weekly" as const) : ("monthly" as const),
      priority: route.priority,
    };
    if (!isTranslatedPublicPath(route.path)) return [{ ...entry, url: new URL(route.path, publicBaseUrl).toString() }];
    const alternates = { languages: publicLanguageAlternates(route.path) };
    return (["fr", "en"] as const).map((locale) => ({ ...entry, url: publicAbsoluteUrl(route.path, locale), alternates }));
  });

  try {
    const publications = await prisma.publicPublication.findMany({
      where: { published: true },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 500,
    });
    return [
      ...staticEntries,
      ...publications.map((publication) => ({
        url: new URL(`/ressources/${publication.slug}`, publicBaseUrl).toString(),
        lastModified: publication.updatedAt,
        changeFrequency: "monthly" as const,
        priority: 0.72,
      })),
    ];
  } catch {
    return staticEntries;
  }
}
