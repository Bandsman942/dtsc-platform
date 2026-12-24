export type PublicPageSection = {
  heading: string;
  text: string;
  bullets: string[];
};

export type PublicPageContent = {
  title: string;
  eyebrow: string;
  intro: string;
  narrative: string;
  heroImage?: string;
  heroImages?: string[];
  imageAlt: string;
  highlights: Array<{ label: string; value: string }>;
  sections: PublicPageSection[];
  faqs?: Array<{ question: string; answer: string }>;
  relatedLinks?: Array<{ label: string; href: string }>;
};

export const sources = [
  { label: "IFC, Digital Opportunities in African Businesses (2024)", href: "https://www.ifc.org/en/pressroom/2024/ifc-report-shows-digitalization-holds-immense-promise-economic-potential-for-african-businesses-of-all-sizes" },
  { label: "World Bank, Digital Transformation Drives Development in Africa", href: "https://www.worldbank.org/en/results/2024/01/18/digital-transformation-drives-development-in-afe-afw-africa.print" },
  { label: "OECD, Data-Driven Innovation", href: "https://www.oecd.org/en/publications/data-driven-innovation_9789264229358-en.html" },
  { label: "OECD, Business innovation statistics and indicators", href: "https://www.oecd.org/en/data/datasets/business-innovation-statistics-and-indicators.html" },
];

export const publicPages: Record<string, PublicPageContent> = {
  data: {
    eyebrow: "Culture data",
    title: "Data en Afrique",
    intro:
      "La donnée devient un actif stratégique pour les entreprises africaines: elle permet de comprendre les clients, réduire les gaspillages, fiabiliser les décisions et créer une gouvernance plus lisible.",
    narrative:
      "Beaucoup d'organisations disposent déjà d'informations utiles, mais elles restent dispersées dans des fichiers, des conversations, des outils non connectés ou des processus manuels. DTSC aide les dirigeants à transformer cette matière brute en indicateurs exploitables, en actions concrètes et en décisions plus fiables. À Kinshasa et plus largement en Afrique, cette approche est particulièrement importante pour les assurances, cliniques, pharmacies et PME, où la visibilité sur les opérations influence directement la qualité de service, la maîtrise des coûts et la croissance.",
    heroImage: "https://images.pexels.com/photos/3184465/pexels-photo-3184465.jpeg?auto=compress&cs=tinysrgb&w=1400",
    heroImages: [
      "https://images.pexels.com/photos/3184465/pexels-photo-3184465.jpeg?auto=compress&cs=tinysrgb&w=1400",
      "https://images.pexels.com/photos/3184291/pexels-photo-3184291.jpeg?auto=compress&cs=tinysrgb&w=1400",
      "https://images.unsplash.com/photo-1520607162513-77705c0f0d4a?auto=format&fit=crop&w=1400&q=80",
    ],
    imageAlt: "Carte visuelle des flux data DTSC",
    highlights: [
      { label: "Priorité", value: "Structurer" },
      { label: "Impact", value: "Décider" },
      { label: "Méthode", value: "Mesurer" },
    ],
    sections: [
      {
        heading: "Pourquoi la data devient urgente",
        text:
          "Le levier Data & BI ne commence pas par l'achat d'un logiciel: il commence par la clarté sur ce que l'entreprise veut mesurer. Une organisation qui ne suit pas ses ventes, ses stocks, ses délais, ses clients, ses incidents ou ses coûts avec rigueur prend des décisions lentes et souvent contradictoires. DTSC propose une approche progressive: cartographier les données disponibles, identifier les décisions critiques, nettoyer les sources prioritaires, puis construire des tableaux de bord utiles aux équipes.",
        bullets: ["Identifier les données déjà disponibles", "Relier les indicateurs aux décisions métier", "Réduire les doubles saisies et les fichiers isolés", "Mettre en place un suivi régulier et compréhensible"],
      },
      {
        heading: "Ce que DTSC apporte aux dirigeants",
        text:
          "DTSC rattache le pilotage des données aux 7 leviers numériques, avec un focus Data & BI pour les indicateurs lisibles: chiffre d'affaires, marges, satisfaction client, activité opérationnelle, productivité, risques, anomalies et opportunités commerciales. Le cabinet accompagne aussi la montée en compétence des équipes pour que les dashboards restent utilisés après le projet.",
        bullets: ["Diagnostic Data & BI", "KPI exécutifs et opérationnels", "Reporting rattaché au pilotage", "Formation des équipes internes"],
      },
      {
        heading: "Une approche adaptée aux réalités locales",
        text:
          "Dans les PME et institutions de services, les données peuvent être incomplètes, hétérogènes ou collectées dans des conditions très variables. DTSC privilégie donc des cas d'usage robustes, compréhensibles et évolutifs. Un premier projet peut commencer par un fichier structuré, un dashboard Power BI, un formulaire de collecte ou une application web simple, chacun rattaché au levier approprié.",
        bullets: ["Démarrage par cas d'usage prioritaire", "Exemples rattachés aux leviers", "Documentation des définitions métier", "Accompagnement humain et validation continue"],
      },
    ],
    faqs: [
      {
        question: "Pourquoi la data est-elle stratégique en Afrique ?",
        answer:
          "Parce que beaucoup d'organisations ont déjà des informations utiles mais peu structurées. Les rendre fiables aide à mieux décider, réduire les pertes et améliorer la qualité de service.",
      },
      {
        question: "Faut-il un logiciel complexe pour commencer ?",
        answer:
          "Non. Un premier projet peut commencer par un fichier structuré, une définition claire des KPI et un dashboard simple avant d'aller vers une solution plus complète.",
      },
      {
        question: "Quels secteurs peuvent démarrer rapidement ?",
        answer:
          "Les PME, cliniques, pharmacies, assurances, ONG et institutions peuvent souvent démarrer avec un reporting d'activité, de stock, de ventes, de projets ou de relation client.",
      },
    ],
    relatedLinks: [
      { label: "Voir les tableaux de bord", href: "/services/donnees-et-tableaux-de-bord" },
      { label: "Voir les services", href: "/services" },
      { label: "Contacter DTSC", href: "/contact" },
    ],
  },
};
