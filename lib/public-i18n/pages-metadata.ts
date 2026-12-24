// Titles and descriptions of the public pages (browser tab, search results, link previews).
const fr = {
  secteurs: {
    title: "Secteurs DTSC — santé, assurances, PME, ONG, éducation, finance et administration",
    description: "Secteurs accompagnés par DTSC avec les 7 leviers numériques adaptés aux douleurs, solutions possibles, premiers projets et résultats attendus.",
  },
  projets: {
    title: "Projets DTSC — démonstrations et projets numériques prêts à cadrer",
    description: "Projets types DTSC rattachés aux 7 leviers numériques: dashboard exécutif, chatbot IA, clinique digitalisée, reporting ONG, audit, formation et supports commerciaux.",
  },
  about: {
    title: "À propos de DTSC — performance numérique mesurable depuis Kinshasa",
    description: "Découvrez la vision, l'origine, la méthode et l'organisation de DTSC autour des 7 leviers numériques pour les entreprises africaines.",
  },
  contact: {
    title: "Contact DTSC — transformer un besoin en résultat mesurable",
    description: "Présentez votre contexte à DTSC. Nous identifions le levier numérique prioritaire, le premier livrable utile et le résultat à mesurer.",
  },
  data: {
    title: "Data en Afrique — structurer les données pour mieux décider",
    description: "Comprendre pourquoi la data devient stratégique en Afrique et comment DTSC relie Data & BI, audit et indicateurs pour PME, santé, assurances et ONG.",
  },
  resources: {
    title: "Ressources DTSC — articles, guides et cas pratiques",
    description: "Explorez les articles, guides, cas pratiques, démonstrations et réflexions DTSC sur la transformation digitale, la data, l'IA et les entreprises.",
  },
};

const en: typeof fr = {
  secteurs: {
    title: "Industries — healthcare, insurance, SMEs, NGOs, education, finance and government",
    description: "Industries supported by DTSC, with 7 digital services adapted to their challenges, possible solutions, first projects and expected results.",
  },
  projets: {
    title: "DTSC projects — demonstrations and digital projects ready to scope",
    description: "Sample DTSC projects attached to our 7 digital services: executive dashboard, AI chatbot, digital clinic, NGO reporting, audit, training and sales materials.",
  },
  about: {
    title: "About DTSC — measurable digital performance from Kinshasa",
    description: "Discover the vision, origin, method and organization of DTSC, built around 7 digital services for African businesses.",
  },
  contact: {
    title: "Contact DTSC — turn a need into a measurable result",
    description: "Tell DTSC about your situation. We identify the priority digital service, the first useful deliverable and the result to measure.",
  },
  data: {
    title: "Data in Africa — structure your data to decide better",
    description: "Understand why data is becoming strategic in Africa and how DTSC connects Data & BI, audits and indicators for SMEs, healthcare, insurance and NGOs.",
  },
  resources: {
    title: "DTSC resources — articles, guides and case studies",
    description: "Explore DTSC articles, guides, case studies, demonstrations and views on digital transformation, data, AI and business.",
  },
};

export const publicPagesMetadata = { fr, en };

export const legalPagesMetadata = {
  fr: {
    terms: { title: "Conditions d’utilisation de DTSC Platform", description: "Compte, offres, paiement, rétractation, intelligence artificielle et responsabilités, avec les articles du Code du numérique de la RDC." },
    privacy: { title: "Politique de confidentialité de DTSC", description: "Données traitées, prestataires, hébergement, durées et droits, avec les articles du Code du numérique de la RDC." },
    cookies: { title: "Politique des cookies de DTSC", description: "Nom, but et durée de chaque cookie de DTSC Platform. Aucun cookie publicitaire." },
  },
  en: {
    terms: { title: "DTSC Platform terms of use", description: "Account, plans, payment, withdrawal, artificial intelligence and responsibilities, with the articles of the DRC Digital Code." },
    privacy: { title: "DTSC privacy policy", description: "Data processed, providers, hosting, retention periods and rights, with the articles of the DRC Digital Code." },
    cookies: { title: "DTSC cookie policy", description: "Name, purpose and duration of each DTSC Platform cookie. No advertising cookie." },
  },
};
