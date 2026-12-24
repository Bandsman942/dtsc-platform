import type { PublicLocale } from "@/lib/public-locale";

/** Set by the middleware on public pages: the address decides the language, not a cookie or the browser. */
export const PUBLIC_LOCALE_HEADER = "x-dtsc-public-locale";
export const PUBLIC_PATH_HEADER = "x-dtsc-public-path";

/** Pages with a full English version. Search engines get both addresses, linked to each other. */
export const translatedPublicPaths = ["/", "/services", "/solutions", "/secteurs", "/projets", "/tarifs", "/a-propos", "/contact", "/bi-kpi", "/ia-entreprise", "/data-afrique", "/conditions-utilisation", "/politique-confidentialite", "/politique-cookies"] as const;
/** Pages whose English address only changes the menus: search engines keep the French address. */
export const partlyTranslatedPublicPaths = ["/ressources"] as const;

export type TranslatedPublicPath = (typeof translatedPublicPaths)[number];

const normalize = (pathname: string) => pathname.replace(/\/+$/, "") || "/";

/** "/en/services" → English, "/services". Any other address is French. */
export function splitPublicPath(pathname: string): { locale: PublicLocale; path: string } {
  const path = normalize(pathname);
  if (path === "/en") return { locale: "en", path: "/" };
  return path.startsWith("/en/") ? { locale: "en", path: path.slice(3) } : { locale: "fr", path };
}

export function isTranslatedPublicPath(path: string): path is TranslatedPublicPath {
  return (translatedPublicPaths as readonly string[]).includes(path);
}

export function isPublicPath(path: string) {
  return isTranslatedPublicPath(path) || (partlyTranslatedPublicPaths as readonly string[]).includes(path) || path.startsWith("/ressources/");
}

/**
 * Address of a public page in a language. Keeps the query and the section.
 * The documentation has its own `lang` parameter; other addresses are returned unchanged.
 */
export function publicHref(href: string, locale: PublicLocale) {
  const [, pathname, rest] = /^([^?#]*)(.*)$/.exec(href) ?? ["", href, ""];
  if (pathname === "/documentation") {
    if (/[?&]lang=/.test(rest)) return href;
    return rest.startsWith("?") ? `${pathname}?lang=${locale}&${rest.slice(1)}` : `${pathname}?lang=${locale}${rest}`;
  }
  if (!pathname.startsWith("/")) return href;
  const { path } = splitPublicPath(pathname);
  if (!isPublicPath(path)) return href;
  return (locale === "en" ? (path === "/" ? "/en" : `/en${path}`) : path) + rest;
}

/** Saved choice first, then the browser's language. Only used where the address does not decide. */
export function preferredPublicLocale(saved: string | undefined, acceptLanguage: string | null | undefined): PublicLocale {
  if (saved === "fr" || saved === "en") return saved;
  return acceptLanguage?.toLowerCase().startsWith("en") ? "en" : "fr";
}
