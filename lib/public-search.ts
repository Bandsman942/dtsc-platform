import { servicesCopy } from "@/lib/public-i18n/services";
import { servicePath } from "@/lib/public-urls";

export type PublicSearchItem = {
  title: string;
  description: string;
  href: string;
  category: string;
};

export const publicSearchIndex: PublicSearchItem[] = [
  {
    title: "Accueil DTSC Platform",
    description: "De votre cahier à des chiffres à jour, avec DTSC à Kinshasa.",
    href: "/",
    category: "Accueil",
  },
  {
    title: "Services DTSC",
    description: "Données, IA, applications, audit, formations, marketing et impression : partez de ce qui vous bloque.",
    href: "/services",
    category: "Services",
  },
  {
    title: "DTSC Platform",
    description: "Ventes, stocks, factures, équipe et messages dans une seule application, sur téléphone et ordinateur.",
    href: "/dtsc-platform",
    category: "Produit",
  },
  {
    title: "Offres et tarifs",
    description: "Prix par mois et limites de chaque offre de DTSC Platform.",
    href: "/tarifs",
    category: "Tarifs",
  },
  {
    title: "Secteurs accompagnés",
    description: "Santé, pharmacies, commerces, PME, assurances, ONG, éducation, finance et administration.",
    href: "/secteurs",
    category: "Secteurs",
  },
  {
    title: "Réalisations",
    description: "Les projets de DTSC et de ses clients, et ceux que vous pouvez nous confier.",
    href: "/projets",
    category: "Réalisations",
  },
  {
    title: "Ressources DTSC",
    description: "Articles, guides, annonces, veille data et IA, cas pratiques et contenus publics publiés par DTSC.",
    href: "/ressources",
    category: "Ressources",
  },
  {
    title: "Documentation DTSC",
    description: "Guides d'utilisation de DTSC Platform et de ses modules.",
    href: "/documentation",
    category: "Documentation",
  },
  {
    title: "À propos de DTSC",
    description: "Pourquoi DTSC existe, ses règles de travail et son équipe à Kinshasa.",
    href: "/a-propos",
    category: "Entreprise",
  },
  {
    title: "Contact DTSC",
    description: "Contact, consultation et cadrage d'un besoin autour des 7 leviers DTSC.",
    href: "/contact",
    category: "Contact",
  },
  {
    title: "Data en Afrique",
    description: "Structuration des données, gouvernance, maturité numérique et prise de décision dans le contexte africain.",
    href: "/data-afrique",
    category: "Ressources",
  },
  {
    title: "Conditions d'utilisation",
    description: "Compte, offres, paiement, rétractation, intelligence artificielle et responsabilités.",
    href: "/conditions-utilisation",
    category: "Conditions",
  },
  {
    title: "Politique de confidentialité",
    description: "Données traitées, prestataires, hébergement, durées et droits, selon le Code du numérique.",
    href: "/politique-confidentialite",
    category: "Confidentialité",
  },
  {
    title: "Politique des cookies",
    description: "Nom, but et durée de chaque cookie, et façon de les effacer.",
    href: "/politique-cookies",
    category: "Cookies",
  },
];

/** Each service is found by its name, by what it gives and by the sentence of the client. */
const serviceResults = (locale: "fr" | "en"): PublicSearchItem[] =>
  servicesCopy[locale].items.map(({ id, name, quote, description }) => ({ href: servicePath(id), title: name, description: `${quote} ${description}`, category: "Service" }));
publicSearchIndex.push(...serviceResults("fr"));

/** English wording of the same pages, by address. */
const englishPages: Record<string, Omit<PublicSearchItem, "href">> = {
  ...Object.fromEntries(serviceResults("en").map(({ href, title, description, category }) => [href, { title, description, category }])),
  "/": { title: "DTSC Platform home", description: "From your notebook to up-to-date figures, with DTSC in Kinshasa.", category: "Home" },
  "/services": { title: "DTSC services", description: "Data, AI, applications, audit, training, marketing and printing: start from what is holding you back.", category: "Services" },
  "/dtsc-platform": { title: "DTSC Platform, the application", description: "Sales, stock, invoices, team and messages in one application, on phones and computers.", category: "Product" },
  "/tarifs": { title: "Plans and pricing", description: "Monthly prices and limits of each DTSC Platform plan.", category: "Pricing" },
  "/secteurs": { title: "Industries", description: "Healthcare, pharmacies, shops, small businesses, insurance, NGOs, education, finance and public administration.", category: "Industries" },
  "/projets": { title: "Our work", description: "Projects of DTSC and its clients, and those you can hand over to us.", category: "Our work" },
  "/ressources": { title: "DTSC resources", description: "Articles, guides, announcements, data and AI news and case studies published by DTSC.", category: "Resources" },
  "/documentation": { title: "DTSC documentation", description: "User guides for DTSC Platform and its modules.", category: "Documentation" },
  "/a-propos": { title: "About DTSC", description: "Why DTSC exists, its working rules and its team in Kinshasa.", category: "Company" },
  "/contact": { title: "Contact DTSC", description: "Contact us, book a consultation or describe your need.", category: "Contact" },
  "/data-afrique": { title: "Data in Africa", description: "Data structuring, governance, digital maturity and decision-making in the African context.", category: "Resources" },
  "/conditions-utilisation": { title: "Terms of use", description: "Account, plans, payment, withdrawal, artificial intelligence and responsibilities.", category: "Terms" },
  "/politique-confidentialite": { title: "Privacy policy", description: "Data processed, providers, hosting, retention periods and rights, under the DRC Digital Code.", category: "Privacy" },
  "/politique-cookies": { title: "Cookie policy", description: "Name, purpose and duration of each cookie, and how to clear them.", category: "Cookies" },
};

/** Pages are found in both languages and shown in the visitor's one. */
export function searchPublicPages(query: string, locale: "fr" | "en"): PublicSearchItem[] {
  const needle = normalizePublicSearch(query);
  return publicSearchIndex
    .map((page) => ({ page, english: { ...page, ...englishPages[page.href] } }))
    .filter(({ page, english }) => normalizePublicSearch([page, english].map((item) => `${item.title} ${item.description} ${item.category}`).join(" ")).includes(needle))
    .slice(0, needle ? 8 : 6)
    .map(({ page, english }) => (locale === "en" ? english : page));
}

export function normalizePublicSearch(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}
