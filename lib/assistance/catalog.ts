/**
 * Assistance access (#1546): a client company lets one person of DTSC read a closed list of subjects, for a short time.
 * Everything here is pure: the rules can be read and tested without a database.
 */
type Words = readonly [string, string];

/** What a company can show. A subject that is not in this list cannot be read by DTSC at all. */
export const ASSISTANCE_SUBJECTS = {
  settings: { label: ["Réglages et droits", "Settings and rights"], shows: ["Modules, abonnement, membres et rôles, ce qu’une personne peut ouvrir, refus récents.", "Modules, subscription, members and roles, what a person can open, recent refusals."] },
  sales: { label: ["Ventes", "Sales"], shows: ["Devis, commandes et factures, sans le nom des clients.", "Quotes, orders and invoices, without customer names."] },
  purchases: { label: ["Achats", "Purchases"], shows: ["Achats et leurs lignes, sans les coordonnées des fournisseurs.", "Purchases and their lines, without supplier contact details."] },
  stock: { label: ["Stock", "Stock"], shows: ["Articles, quantités, seuils et entrepôts.", "Items, quantities, thresholds and warehouses."] },
  finance: { label: ["Finance", "Finance"], shows: ["Paiements, caisses et comptes, sans salaires ni numéros de compte.", "Payments, cash desks and accounts, without wages or account numbers."] },
} as const satisfies Record<string, { label: Words; shows: Words }>;
export type AssistanceSubject = keyof typeof ASSISTANCE_SUBJECTS;
export const ASSISTANCE_SUBJECT_CODES = Object.keys(ASSISTANCE_SUBJECTS) as AssistanceSubject[];
export const isAssistanceSubject = (value: unknown): value is AssistanceSubject => typeof value === "string" && Object.hasOwn(ASSISTANCE_SUBJECTS, value);

/** The company chooses one of these, never more than a day. */
export const ASSISTANCE_HOURS = [1, 4, 24] as const;
/** Without an answer, a request falls by itself. */
export const ASSISTANCE_ANSWER_HOURS = 72;

/**
 * Sectors where sales, purchases, stock and finance can be shown. Elsewhere an invoice can name a patient or a pupil:
 * only the settings are shown. « Autre secteur », an unknown sector or one added later stays closed until it is written here.
 */
const BUSINESS_SECTORS = new Set(["COMMERCE_RETAIL", "PROFESSIONAL_SERVICES", "NGO_ASBL", "TRANSPORT_LOGISTICS", "CONSTRUCTION_REAL_ESTATE", "TECH_DIGITAL", "MANUFACTURING", "AGRI_FOOD", "HOSPITALITY_EVENTS"]);
/** One of these modules open in a company closes the business subjects too, whatever its sector says. */
export const isSensitiveModule = (module: { code: string; domain: string }) => /HEALTH|PHARMACY|INSURANCE|EDUCATION/.test(`${module.domain} ${module.code}`);

export function subjectsForCompany(company: { sectorCode: string | null; sensitiveModules: boolean }): AssistanceSubject[] {
  return company.sectorCode && BUSINESS_SECTORS.has(company.sectorCode) && !company.sensitiveModules ? [...ASSISTANCE_SUBJECT_CODES] : ["settings"];
}

export type AssistanceState = "WAITING" | "OPEN" | "DECLINED" | "WITHDRAWN" | "ENDED" | "FINISHED" | "UNANSWERED";
export const ASSISTANCE_STATES: Record<AssistanceState, Words> = {
  WAITING: ["Attend la réponse de l’entreprise", "Waiting for the company"],
  OPEN: ["Ouvert", "Open"],
  DECLINED: ["Refusé", "Declined"],
  WITHDRAWN: ["Demande retirée", "Request withdrawn"],
  ENDED: ["Arrêté", "Stopped"],
  FINISHED: ["Terminé", "Finished"],
  UNANSWERED: ["Sans réponse", "No answer"],
};

/** The state is worked out from the dates each time: nothing has to run for an access to close. */
export function assistanceState(access: { status: string; answerBy: Date; endsAt: Date | null }, now = new Date()): AssistanceState {
  if (access.status === "PENDING") return access.answerBy > now ? "WAITING" : "UNANSWERED";
  if (access.status === "ACTIVE") return access.endsAt && access.endsAt > now ? "OPEN" : "FINISHED";
  if (access.status === "DECLINED" || access.status === "WITHDRAWN") return access.status;
  return "ENDED";
}

/**
 * The text a company accepts. A new wording takes a new version: the version accepted is kept with the access,
 * and the texts already accepted stay here.
 */
export const ASSISTANCE_CONSENT_VERSION = "2027-01-02";
export const ASSISTANCE_CONSENT: Record<string, Words> = {
  "2027-01-02": [
    "La personne nommée ci-dessus lit les sujets cochés, sans pouvoir modifier. Chaque écran ouvert est noté ici. Vous arrêtez l’accès quand vous voulez. Dossiers de santé, élèves, salaires, documents, messages et conversations ne sont jamais montrés.",
    "The person named above reads the ticked subjects and cannot change anything. Every screen opened is listed here. You can stop the access at any time. Health records, pupils, wages, documents, messages and conversations are never shown.",
  ],
};
