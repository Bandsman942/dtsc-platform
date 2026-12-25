import type { SiteItem } from "@/lib/public-content/site-content";

/** What the « Réalisations » page shows until the Console publishes another list: the work of DTSC itself, and nothing else. */
export const defaultProjects: SiteItem<"projects">[] = [
  {
    id: "dtsc-platform", visible: true, origin: "own", service: "applications",
    titleFr: "DTSC Platform", titleEn: "DTSC Platform", client: null,
    picture: "/brand/dtsc-platform-dashboard-fr.webp", link: "/dtsc-platform", agreedOn: null,
    problemFr: "Ventes, équipes et documents étaient dans des outils différents, et rien ne se parlait.",
    problemEn: "Sales, teams and documents were in different tools that did not talk to each other.",
    workFr: "Une seule application, qui s’installe sur téléphone et sur ordinateur, en français et en anglais.",
    workEn: "One application, installed on phones and computers, in French and in English.",
    resultFr: "Elle est en service, et chacun peut créer un compte gratuit pour l’essayer.",
    resultEn: "It is in service, and anyone can create a free account to try it.",
  },
];

const idea = (id: string, service: SiteItem<"ideas">["service"], fr: [string, string, string], en: [string, string, string]): SiteItem<"ideas"> =>
  ({ id, visible: true, service, titleFr: fr[0], titleEn: en[0], purposeFr: fr[1], purposeEn: en[1], audienceFr: fr[2], audienceEn: en[2] });

/** Suggestions, never presented as delivered work. */
export const defaultIdeas: SiteItem<"ideas">[] = [
  idea("tableau-de-bord", "data", ["Tableau de bord du dirigeant", "Suivre l’activité sans attendre un rapport", "Direction, finances, opérations"], ["Manager’s dashboard", "Follow the business without waiting for a report", "Management, finance, operations"]),
  idea("questions-clients", "ai", ["Assistant pour les questions des clients", "Répondre vite et transmettre les vraies demandes", "PME"], ["Assistant for customer questions", "Answer quickly and pass on the real requests", "Small businesses"]),
  idea("clinique", "applications", ["Gestion d’une clinique", "Rendez-vous, stocks et factures au même endroit", "Cliniques et cabinets"], ["Running a clinic", "Appointments, stock and invoices in one place", "Clinics and medical practices"]),
  idea("stocks", "data", ["Suivi des stocks", "Commander avant la rupture", "Pharmacies, commerces, logistique"], ["Stock monitoring", "Order before you run out", "Pharmacies, shops, logistics"]),
  idea("espace-assurance", "applications", ["Espace client pour une assurance", "Suivre demandes, documents et renouvellements", "Assurances"], ["Customer area for an insurer", "Follow requests, documents and renewals", "Insurance"]),
  idea("rapports-ong", "data", ["Rapports de projet pour une ONG", "Des preuves de terrain au rapport du bailleur", "ONG et institutions"], ["Project reports for an NGO", "From field evidence to the donor report", "NGOs and institutions"]),
  idea("communication", "marketing", ["Communication d’une PME", "Textes, visuels et calendrier de publications", "PME"], ["Communication of a small business", "Texts, visuals and a publication calendar", "Small businesses"]),
  idea("audit", "audit", ["Audit d’un processus", "Trouver où se perdent le temps et l’argent", "PME, institutions, administrations"], ["Audit of a process", "Find where time and money are lost", "Small businesses, institutions, public administration"]),
  idea("formation", "training", ["Formation aux chiffres pour responsables", "Lire un tableau de bord et décider", "Responsables d’équipe"], ["Training managers to use figures", "Read a dashboard and decide", "Team leaders"]),
  idea("supports", "printing", ["Supports commerciaux imprimés", "Flyer, brochure et carte pour vos rendez-vous", "PME, formations, institutions"], ["Printed sales materials", "Flyer, brochure and card for your meetings", "Small businesses, training, institutions"]),
];
