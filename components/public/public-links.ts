/**
 * Single source of the site's pages: desktop header, mobile menu and footer all read it.
 * `within` lists the pages that belong to an entry: the menu marks it while one of them is open.
 */
export const publicNavigationLinks = [
  { key: "services", href: "/services", within: ["/solutions", "/bi-kpi", "/ia-entreprise"] },
  // A section of the home page until the product has its own page.
  { key: "platform", href: "/#dtsc-platform" },
  { key: "industries", href: "/secteurs" },
  { key: "projects", href: "/projets" },
  { key: "pricing", href: "/tarifs" },
  { key: "resources", href: "/ressources", within: ["/documentation", "/data-afrique"] },
  { key: "about", href: "/a-propos" },
] as const;

/** Added at the bottom of the page and, for the first two, in the mobile menu. */
export const publicFooterLinks = [
  { key: "documentation", href: "/documentation" },
  { key: "contact", href: "/contact" },
  { key: "terms", href: "/conditions-utilisation" },
  { key: "privacy", href: "/politique-confidentialite" },
  { key: "cookies", href: "/politique-cookies" },
] as const;

/** `page` for the page itself, `true` for an entry that contains the current page. */
export function currentPage(link: { href: string; within?: readonly string[] }, pathname: string): "page" | "true" | undefined {
  if (link.href === pathname) return "page";
  return [link.href, ...(link.within ?? [])].some((path) => pathname === path || pathname.startsWith(`${path}/`)) ? "true" : undefined;
}
