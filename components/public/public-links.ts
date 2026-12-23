import { getSignInUrl } from "@/lib/domains";

/** Single source of the site's sections: desktop menus, mobile menu and footer all read it. */
export const publicNavigationGroups = [
  { key: "solutions", links: [
    { key: "services", href: "/services" }, { key: "digital", href: "/solutions" },
    { key: "data", href: "/bi-kpi" }, { key: "ai", href: "/ia-entreprise" },
  ] },
  { key: "platform", links: [
    { key: "access", href: getSignInUrl("/dashboard") }, { key: "pricing", href: "/tarifs" },
  ] },
  { key: "industries", links: [
    { key: "industry", href: "/secteurs" }, { key: "projects", href: "/projets" },
  ] },
  { key: "resources", links: [
    { key: "publications", href: "/ressources" }, { key: "documentation", href: "/documentation" }, { key: "africa", href: "/data-afrique" },
  ] },
  { key: "company", links: [
    { key: "about", href: "/a-propos" }, { key: "contact", href: "/contact" },
  ] },
] as const;

export const publicLegalGroup = { key: "legal", links: [
  { key: "terms", href: "/conditions-utilisation" }, { key: "privacy", href: "/politique-confidentialite" }, { key: "cookies", href: "/politique-cookies" },
] } as const;
