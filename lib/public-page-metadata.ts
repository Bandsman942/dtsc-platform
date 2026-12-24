import type { Metadata } from "next";
import { getPublicBaseUrl } from "@/lib/domains";
import { publicSiteMetadata } from "@/lib/public-i18n/site-metadata";
import { getPublicLocale, type PublicLocale } from "@/lib/public-locale";
import { isTranslatedPublicPath, publicHref } from "@/lib/public-urls";

type Copy = { title: string; description: string };

export function publicAbsoluteUrl(path: string, locale: PublicLocale) {
  return new URL(publicHref(path, locale), getPublicBaseUrl() || "https://dtsc-platform.com").toString();
}

/** Every version of a page, itself included, as search engines require. French is the default. */
export function publicLanguageAlternates(path: string) {
  return { fr: publicAbsoluteUrl(path, "fr"), en: publicAbsoluteUrl(path, "en"), "x-default": publicAbsoluteUrl(path, "fr") };
}

/**
 * Title, address, other language and link preview of a public page.
 * A page that is not fully translated keeps its French address for search engines.
 */
export async function publicPageMetadata(path: string, copy: Record<PublicLocale, Copy>): Promise<Metadata> {
  const translated = isTranslatedPublicPath(path);
  const locale = await getPublicLocale();
  const { title, description } = copy[locale];
  const url = publicAbsoluteUrl(path, translated ? locale : "fr");
  const site = publicSiteMetadata[locale];
  const image = { url: "/dtsc-logo.png", width: 1536, height: 864, alt: site.logo };
  return {
    title,
    description,
    alternates: { canonical: url, ...(translated ? { languages: publicLanguageAlternates(path) } : {}) },
    openGraph: {
      type: "website", siteName: "DTSC", url, title, description, images: [image],
      locale: site.openGraphLocale,
      ...(translated ? { alternateLocale: publicSiteMetadata[locale === "en" ? "fr" : "en"].openGraphLocale } : {}),
    },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}
