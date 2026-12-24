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
      { label: "Approfondir BI & KPI", href: "/bi-kpi" },
      { label: "Voir les services", href: "/services" },
      { label: "Contacter DTSC", href: "/contact" },
    ],
  },
  bi: {
    eyebrow: "Pilotage & performance",
    title: "BI, KPI et reporting",
    intro:
      "Un tableau de bord professionnel ne se limite pas à afficher des chiffres: il relie stratégie, opérations et décisions quotidiennes avec des indicateurs fiables.",
    narrative:
      "La Business Intelligence permet aux dirigeants de sortir du pilotage intuitif et de créer une discipline de suivi. Pour DTSC, un bon dashboard doit répondre à trois questions: que se passe-t-il, pourquoi cela se passe-t-il, et quelle action doit être prise. Les KPI ne sont pas choisis pour remplir un écran, mais pour éclairer une décision: réduire un coût, prioriser une agence, améliorer un service, détecter une anomalie, suivre une campagne ou mesurer la productivité.",
    heroImage: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1400&q=80",
    heroImages: [
      "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1400&q=80",
      "https://images.pexels.com/photos/590022/pexels-photo-590022.jpeg?auto=compress&cs=tinysrgb&w=1400",
      "https://images.pexels.com/photos/7567434/pexels-photo-7567434.jpeg?auto=compress&cs=tinysrgb&w=1400",
    ],
    imageAlt: "Dashboard BI premium DTSC",
    highlights: [
      { label: "KPI", value: "Actionnables" },
      { label: "Reporting", value: "Automatisé" },
      { label: "Direction", value: "Alignée" },
    ],
    sections: [
      {
        heading: "Construire des KPI utiles",
        text:
          "Un KPI utile est compréhensible, mesurable, fiable, mis à jour à une fréquence connue et rattaché à un responsable. DTSC formalise les définitions pour éviter les débats récurrents sur les chiffres. Par exemple, une vente, un client actif, un sinistre traité, une rupture de stock ou une consultation facturée doivent avoir une définition commune entre les équipes.",
        bullets: ["Définition métier de chaque indicateur", "Source de données documentée", "Fréquence de mise à jour connue", "Responsable identifié pour chaque KPI"],
      },
      {
        heading: "Cas d'usage prioritaires",
        text:
          "Les tableaux de bord DTSC sont des exemples du levier Data & BI. Ils peuvent couvrir la performance commerciale, la trésorerie, les stocks, la fraude, le marketing, la productivité, la gestion médicale, les tickets clients ou le suivi des projets. L'approche premium consiste à créer des vues différentes pour les dirigeants, les managers et les équipes opérationnelles, afin que chacun accède au bon niveau de détail.",
        bullets: ["Reporting exécutif pour la direction", "Vues opérationnelles pour les équipes", "Alertes sur anomalies et seuils critiques", "Suivi des tendances dans le temps"],
      },
      {
        heading: "Gouvernance et adoption",
        text:
          "La BI échoue souvent lorsque les équipes ne comprennent pas les chiffres ou ne font pas confiance aux sources. DTSC intègre la gouvernance dès le départ: dictionnaire d'indicateurs, documentation, formations, rituels de revue et amélioration continue. Le tableau de bord devient un outil de management, pas seulement un livrable technique.",
        bullets: ["Dictionnaire KPI", "Formation à la lecture des dashboards", "Rituels de revue de performance", "Maintenance et évolution progressive"],
      },
    ],
    faqs: [
      {
        question: "Quelle différence entre donnée, KPI, reporting et dashboard ?",
        answer:
          "La donnée est l'information brute, le KPI est l'indicateur choisi pour décider, le reporting organise le suivi régulier et le dashboard rend ces indicateurs lisibles pour agir.",
      },
      {
        question: "Comment choisir un bon KPI ?",
        answer:
          "Un bon KPI doit être compréhensible, fiable, rattaché à une décision, mis à jour à une fréquence connue et suivi par un responsable.",
      },
      {
        question: "Faut-il former les équipes ?",
        answer:
          "Oui. Un dashboard utile doit être compris par les managers et les équipes. DTSC prévoit des formations de lecture des indicateurs lorsque cela aide l'adoption.",
      },
    ],
    relatedLinks: [
      { label: "Voir les services", href: "/services" },
      { label: "Explorer les solutions", href: "/solutions" },
      { label: "Voir les projets", href: "/projets" },
      { label: "Contacter DTSC", href: "/contact" },
    ],
  },
  ai: {
    eyebrow: "IA responsable",
    title: "IA en entreprise",
    intro:
      "L'intelligence artificielle devient utile lorsqu'elle est reliée à un processus métier clair, à des données maîtrisées et à une validation humaine pour les décisions sensibles.",
    narrative:
      "DTSC positionne l'IA comme l'un de ses 7 leviers numériques officiels. Le chatbot DTSC illustre cette approche: il qualifie les besoins, reformule les demandes, explique les leviers et recommande une escalade humaine lorsqu'une décision commerciale, technique ou stratégique est nécessaire. Cette philosophie évite les promesses irréalistes et installe une relation de confiance avec les clients.",
    heroImage: "https://images.pexels.com/photos/8386440/pexels-photo-8386440.jpeg?auto=compress&cs=tinysrgb&w=1400",
    heroImages: [
      "https://images.pexels.com/photos/8386440/pexels-photo-8386440.jpeg?auto=compress&cs=tinysrgb&w=1400",
      "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1400&q=80",
      "https://images.pexels.com/photos/3861969/pexels-photo-3861969.jpeg?auto=compress&cs=tinysrgb&w=1400",
    ],
    imageAlt: "Interface IA DTSC pour entreprises",
    highlights: [
      { label: "Usage", value: "Assisté" },
      { label: "Risque", value: "Contrôlé" },
      { label: "Humain", value: "Validé" },
    ],
    sections: [
      {
        heading: "Commencer par le problème métier",
        text:
          "Un cas d'usage IA doit commencer par une question métier précise: réduire le temps de réponse, trier des demandes, détecter des anomalies, générer des synthèses, assister les équipes commerciales ou automatiser intelligemment des documents. DTSC aide à choisir les exemples où le levier Intelligence artificielle crée un gain réel sans complexité excessive.",
        bullets: ["Qualification automatique des demandes", "Synthèse et analyse documentaire", "Support client assisté", "Aide à la décision avec validation humaine"],
      },
      {
        heading: "Base documentaire contextualisée",
        text:
          "La plateforme est pensée pour exploiter progressivement une base documentaire DTSC. Cette évolution permet au chatbot de répondre à partir de documents validés: offres, procédures, FAQ, politiques, supports de formation ou documentation technique. Le système doit toutefois rester contrôlé: contenus autorisés, permissions respectées et informations sensibles protégées.",
        bullets: ["Base documentaire interne", "Recherche sémantique contrôlée", "Réponses sourcées", "Permissions par rôle utilisateur"],
      },
      {
        heading: "Responsabilité, sécurité et limites",
        text:
          "L'IA ne doit pas remplacer les décisions humaines lorsqu'une demande engage un contrat, une prestation, un diagnostic critique ou une stratégie d'entreprise. DTSC prévoit des tickets, des escalades et une validation par l'équipe. Cette posture est essentielle pour maintenir la qualité, la confiance et la conformité.",
        bullets: ["Pas de promesse commerciale automatique", "Escalade vers un ticket support", "Journalisation de l'usage", "Limites de messages et tokens configurables"],
      },
    ],
    faqs: [
      {
        question: "Comment distinguer une IA utile d'une IA gadget ?",
        answer:
          "Une IA utile répond à un problème métier précis, utilise des informations contrôlées, fait gagner du temps et garde une validation humaine pour les décisions sensibles.",
      },
      {
        question: "Quels premiers cas d'usage sont réalistes ?",
        answer:
          "Support client, qualification prospect, assistant documentaire, synthèse de demandes, analyse d'anomalies et automatisation intelligente de tâches répétitives sont des points de départ fréquents.",
      },
      {
        question: "Comment protéger la confidentialité ?",
        answer:
          "DTSC recommande des contenus validés, des permissions claires, une séparation des données et une escalade humaine lorsque la demande devient contractuelle, stratégique ou sensible.",
      },
    ],
    relatedLinks: [
      { label: "Voir les solutions", href: "/solutions" },
      { label: "Voir les services", href: "/services" },
      { label: "Contacter DTSC", href: "/contact" },
    ],
  },
};
