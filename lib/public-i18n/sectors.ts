// The industries DTSC works for. The home page takes its three sentences here. French and English keep the same keys and number of items.
import type { SectorId } from "@/lib/public-urls";

export type PublicSector = {
  id: SectorId;
  name: string;
  /** Who recognizes itself in it. */
  who: string;
  /** What the client says today, between quotation marks. */
  quote: string;
  answer: string;
  first: string;
  next: [string, string, string, string];
};

const frItems: PublicSector[] = [
  {
    id: "sante", name: "Santé et pharmacies", who: "Cliniques, cabinets et officines",
    quote: "« Le médicament manque, et on l’apprend devant le patient. »",
    answer: "Stocks, dates de péremption, rendez-vous et factures sont suivis au même endroit. Les dossiers des patients restent réservés aux personnes autorisées.",
    first: "Un tableau de bord de l’activité et du stock de la pharmacie",
    next: ["Suivi du stock", "Temps d’attente", "Factures", "Formation des équipes"],
  },
  {
    id: "commerce", name: "Commerces et PME", who: "Boutiques, distributeurs et jeunes entreprises",
    quote: "« Trois caisses, trois totaux. Lequel est le bon ? »",
    answer: "Vous suivez vos ventes, vos clients et vos caisses, en dollars et en francs congolais, sans multiplier les fichiers.",
    first: "Un tableau de bord pour le dirigeant et le suivi des ventes en cours",
    next: ["Chiffres du jour", "Suivi des clients", "Publications", "Cartes et brochures"],
  },
  {
    id: "assurances", name: "Assurances", who: "Contrats, sinistres et relation client",
    quote: "« Un contrat expire et personne n’a appelé le client. »",
    answer: "Vous voyez les contrats à renouveler, les sinistres en attente et les factures médicales qui sortent de l’ordinaire.",
    first: "Le suivi des renouvellements et des sinistres",
    next: ["Contrats à renouveler", "Factures à contrôler", "Suivi des clients", "Campagne de rappel"],
  },
  {
    id: "ong", name: "ONG et institutions", who: "Projets de terrain et rapports aux bailleurs",
    quote: "« Le rapport est pour vendredi et les fiches sont encore à Matadi. »",
    answer: "Les équipes saisissent sur le terrain, et le rapport au bailleur se prépare à partir des mêmes données.",
    first: "Un système de rapports pour un projet",
    next: ["Formulaire de terrain", "Avancement du projet", "Rapport au bailleur", "Supports imprimés"],
  },
  {
    id: "education", name: "Éducation", who: "Écoles et centres de formation",
    quote: "« Les parents appellent parce qu’ils n’ont pas reçu l’avis. »",
    answer: "Inscriptions, présences, paiements et messages aux parents sont tenus au même endroit.",
    first: "Le suivi des élèves et la communication avec les parents",
    next: ["Suivi des élèves", "Espace en ligne", "Formation des enseignants", "Supports de cours"],
  },
  {
    id: "finance", name: "Finance", who: "Contrôle, risques et conformité",
    quote: "« Le contrôle arrive, et chaque service a son chiffre. »",
    answer: "Chaque indicateur de risque ou de conformité a une seule définition et un responsable.",
    first: "Un tableau de bord des risques et de la conformité",
    next: ["Indicateurs de risque", "Suivi de la conformité", "Audit d’un processus", "Parcours d’un client"],
  },
  {
    id: "administration", name: "Administration", who: "Demandes et services aux usagers",
    quote: "« L’usager revient trois fois pour le même papier. »",
    answer: "Chaque demande a un numéro, un responsable et un délai. L’usager sait où elle en est.",
    first: "Le suivi des demandes et des délais de traitement",
    next: ["Parcours d’une demande", "Dépôt en ligne", "Délais par service", "Affiches pour les usagers"],
  },
];

const enItems: PublicSector[] = [
  {
    id: "sante", name: "Healthcare and pharmacies", who: "Clinics, medical practices and pharmacies",
    quote: "“The medicine is out of stock, and we find out in front of the patient.”",
    answer: "Stock, expiry dates, appointments and invoices are followed in one place. Patient files stay reserved for authorized people.",
    first: "A dashboard of the activity and stock of the pharmacy",
    next: ["Stock monitoring", "Waiting time", "Invoices", "Staff training"],
  },
  {
    id: "commerce", name: "Shops and small businesses", who: "Shops, distributors and young companies",
    quote: "“Three tills, three totals. Which one is right?”",
    answer: "You follow your sales, customers and tills, in US dollars and Congolese francs, without piling up files.",
    first: "A dashboard for the manager and a view of sales in progress",
    next: ["Figures of the day", "Customer follow-up", "Social media posts", "Cards and brochures"],
  },
  {
    id: "assurances", name: "Insurance", who: "Contracts, claims and customer relations",
    quote: "“A contract expires and nobody called the client.”",
    answer: "You see the contracts to renew, the pending claims and the medical bills that look unusual.",
    first: "Follow-up of renewals and claims",
    next: ["Contracts to renew", "Bills to check", "Customer follow-up", "Reminder campaign"],
  },
  {
    id: "ong", name: "NGOs and institutions", who: "Field projects and donor reports",
    quote: "“The report is due on Friday and the forms are still in Matadi.”",
    answer: "Teams enter data in the field, and the donor report is prepared from the same data.",
    first: "Regular reports for one project",
    next: ["Field form", "Project progress", "Donor report", "Printed materials"],
  },
  {
    id: "education", name: "Education", who: "Schools and training centers",
    quote: "“Parents call because they never received the notice.”",
    answer: "Enrolments, attendance, payments and messages to parents are kept in one place.",
    first: "Student follow-up and communication with parents",
    next: ["Student follow-up", "Online space", "Teacher training", "Course materials"],
  },
  {
    id: "finance", name: "Finance", who: "Control, risk and compliance",
    quote: "“The audit is coming, and every department has its own figure.”",
    answer: "Each risk or compliance indicator has one definition and one person in charge.",
    first: "A dashboard of risks and compliance",
    next: ["Risk indicators", "Compliance follow-up", "Audit of a process", "Path of a customer"],
  },
  {
    id: "administration", name: "Public administration", who: "Requests and services to the public",
    quote: "“People come back three times for the same paper.”",
    answer: "Every request has a number, a person in charge and a deadline. People know where it stands.",
    first: "Follow-up of requests and processing times",
    next: ["Path of a request", "Online submission", "Time per department", "Posters for the public"],
  },
];

const fr = {
  metadata: {
    title: "Secteurs : santé, commerce, assurances, ONG, éducation, finance, administration",
    description: "Ce que DTSC propose en premier dans votre secteur, puis ce que nous pouvons ajouter, à Kinshasa et ailleurs en RDC.",
  },
  title: "Votre métier a ses règles. L’outil doit les suivre.",
  lead: "Une pharmacie ne compte pas comme une école, ni une assurance comme une ONG. Voici ce que nous proposons en premier, secteur par secteur.",
  choose: "Choisir un secteur",
  first: "Par quoi commencer",
  next: "Ce que nous pouvons ajouter ensuite",
  action: "Parler de mon secteur",
  subject: "Secteur : {0}",
  other: {
    title: "Votre métier n’est pas dans la liste ?",
    text: "Racontez-nous une journée de travail. Un problème de caisse, de stock ou de suivi se ressemble souvent d’un métier à l’autre.",
    services: "Partir de ce qui vous bloque",
  },
  items: frItems,
};

const en: typeof fr = {
  metadata: {
    title: "Industries: healthcare, retail, insurance, NGOs, education, finance, government",
    description: "What DTSC offers first in your industry, then what we can add, in Kinshasa and elsewhere in the DRC.",
  },
  title: "Your trade has its rules. The tool must follow them.",
  lead: "A pharmacy does not count like a school, nor an insurer like an NGO. Here is what we offer first, industry by industry.",
  choose: "Choose an industry",
  first: "Where to start",
  next: "What we can add next",
  action: "Talk about my industry",
  subject: "Industry: {0}",
  other: {
    title: "Is your trade not on the list?",
    text: "Tell us about a working day. A cash, stock or follow-up problem often looks the same from one trade to another.",
    services: "Start from what is holding you back",
  },
  items: enItems,
};

export const sectorsCopy = { fr, en };
