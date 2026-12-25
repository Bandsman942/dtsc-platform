import type { PublicLocale } from "@/lib/public-locale";

/** Set by the middleware on public pages: the address decides the language, not a cookie or the browser. */
export const PUBLIC_LOCALE_HEADER = "x-dtsc-public-locale";
export const PUBLIC_PATH_HEADER = "x-dtsc-public-path";

/** Address of each service, under /services. The identifier is the one of lib/public-i18n/services.ts. */
export const serviceSlugs = {
  data: "donnees-et-tableaux-de-bord",
  ai: "intelligence-artificielle",
  applications: "applications-sur-mesure",
  audit: "audit-et-organisation",
  training: "formations",
  marketing: "marketing-digital",
  printing: "imprimerie-numerique",
} as const;
export type ServiceId = keyof typeof serviceSlugs;
export const serviceIds = Object.keys(serviceSlugs) as ServiceId[];
export const servicePath = (id: ServiceId) => `/services/${serviceSlugs[id]}` as const;

/** Anchors of the industries on /secteurs, the same in every language. */
export const sectorIds = ["sante", "commerce", "assurances", "ong", "education", "finance", "administration"] as const;
export type SectorId = (typeof sectorIds)[number];

/** Where a photo of the Console goes: the page « À propos », « Data en Afrique », or one industry. One photo each. */
export const photoPlaces = ["about", "data", ...sectorIds] as const;
export type PhotoPlace = (typeof photoPlaces)[number];

/** Pages that no longer exist. Their address leads for good to the page that took over. */
const retiredPublicPaths: Record<string, string> = {
  "/solutions": "/dtsc-platform",
  "/bi-kpi": servicePath("data"),
  "/ia-entreprise": servicePath("ai"),
};
export const replacedPublicPath = (path: string): string | undefined => (Object.hasOwn(retiredPublicPaths, path) ? retiredPublicPaths[path] : undefined);

/** `/services/anything`: the page would answer 200 before knowing it, because its loading state is already sent. */
export const isUnknownService = (path: string) => path.startsWith("/services/") && !isTranslatedPublicPath(path);

/** Pages with a full English version. Search engines get both addresses, linked to each other. */
export const translatedPublicPaths: readonly string[] = ["/", "/services", ...serviceIds.map(servicePath), "/dtsc-platform", "/secteurs", "/projets", "/tarifs", "/a-propos", "/contact", "/data-afrique", "/conditions-utilisation", "/politique-confidentialite", "/politique-cookies"];
/** Pages whose English address only changes the menus: search engines keep the French address. */
export const partlyTranslatedPublicPaths = ["/ressources"] as const;

const normalize = (pathname: string) => pathname.replace(/\/+$/, "") || "/";

/** "/en/services" → English, "/services". Any other address is French. */
export function splitPublicPath(pathname: string): { locale: PublicLocale; path: string } {
  const path = normalize(pathname);
  if (path === "/en") return { locale: "en", path: "/" };
  return path.startsWith("/en/") ? { locale: "en", path: path.slice(3) } : { locale: "fr", path };
}

export function isTranslatedPublicPath(path: string) {
  return translatedPublicPaths.includes(path);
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
