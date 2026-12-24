export type PublicSearchItem = {
  title: string;
  description: string;
  href: string;
  category: string;
};

export const publicSearchIndex: PublicSearchItem[] = [
  {
    title: "Accueil DTSC Platform",
    description: "Présentation de DTSC et de ses 7 leviers numériques de performance.",
    href: "/",
    category: "Accueil",
  },
  {
    title: "Services DTSC",
    description: "Les 7 leviers DTSC: Data & BI, Intelligence artificielle, Solutions digitales, Audit & optimisation, Formations, Marketing digital et Imprimerie numérique.",
    href: "/services",
    category: "Services",
  },
  {
    title: "Solutions entreprises",
    description: "Chatbot, dashboards, portails, ERP, CRM et assistant documentaire comme exemples rattachés aux 7 leviers.",
    href: "/solutions",
    category: "Solutions",
  },
  {
    title: "Offres et tarifs",
    description: "Formules, essai et tarifs de DTSC Platform.",
    href: "/tarifs",
    category: "Tarifs",
  },
  {
    title: "Secteurs accompagnés",
    description: "Santé, assurances, PME, ONG, institutions, éducation, finance et administration.",
    href: "/secteurs",
    category: "Secteurs",
  },
  {
    title: "Projets et démonstrations",
    description: "Cas d'application des 7 leviers numériques officiels de DTSC.",
    href: "/projets",
    category: "Projets",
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
    description: "Vision, mission, méthode et positionnement de DTSC autour des 7 leviers numériques.",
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
    title: "BI et KPI",
    description: "Levier Data & BI: indicateurs utiles, tableaux de bord, reporting et pilotage par la donnée.",
    href: "/bi-kpi",
    category: "Ressources",
  },
  {
    title: "IA en entreprise",
    description: "Levier Intelligence artificielle: assistants, modèles prédictifs, automatisation intelligente et validation humaine.",
    href: "/ia-entreprise",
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

/** English wording of the same pages, by address. */
const englishPages: Record<string, Omit<PublicSearchItem, "href">> = {
  "/": { title: "DTSC Platform home", description: "About DTSC and its 7 digital services for performance.", category: "Home" },
  "/services": { title: "DTSC services", description: "The 7 DTSC services: Data & BI, Artificial intelligence, Digital solutions, Audit & optimization, Training, Digital marketing and Digital printing.", category: "Services" },
  "/solutions": { title: "Business solutions", description: "Chatbots, dashboards, portals, ERP, CRM and document assistants.", category: "Solutions" },
  "/tarifs": { title: "Plans and pricing", description: "DTSC Platform plans, trial and prices.", category: "Pricing" },
  "/secteurs": { title: "Industries", description: "Health, insurance, small businesses, NGOs, institutions, education, finance and public administration.", category: "Industries" },
  "/projets": { title: "Projects and demos", description: "Examples of the 7 DTSC digital services in use.", category: "Projects" },
  "/ressources": { title: "DTSC resources", description: "Articles, guides, announcements, data and AI news and case studies published by DTSC.", category: "Resources" },
  "/documentation": { title: "DTSC documentation", description: "User guides for DTSC Platform and its modules.", category: "Documentation" },
  "/a-propos": { title: "About DTSC", description: "DTSC vision, mission, method and positioning.", category: "Company" },
  "/contact": { title: "Contact DTSC", description: "Contact us, book a consultation or describe your need.", category: "Contact" },
  "/data-afrique": { title: "Data in Africa", description: "Data structuring, governance, digital maturity and decision-making in the African context.", category: "Resources" },
  "/bi-kpi": { title: "BI and KPIs", description: "Useful indicators, dashboards, reporting and data-driven management.", category: "Resources" },
  "/ia-entreprise": { title: "AI for business", description: "Assistants, predictive models, smart automation and human validation.", category: "Resources" },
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
