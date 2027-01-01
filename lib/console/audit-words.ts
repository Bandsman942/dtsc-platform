import { settingLabel, settingValue } from "@/lib/console/platform-settings-catalog";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";

type Locale = "fr" | "en";
type Words = readonly [string, string];
export type AuditChange = { label: string; before: string | null; after: string | null };
const pick = (words: Words, locale: Locale) => words[locale === "en" ? 1 : 0];

const FIELDS: Record<string, Words> = {
  role: ["Rôle", "Role"], status: ["État", "State"], name: ["Nom", "Name"], nameEn: ["Nom en anglais", "English name"],
  description: ["Description", "Description"], descriptionEn: ["Description en anglais", "English description"],
  dailyMessageLimit: ["Messages par jour", "Messages a day"], dailyTokenLimit: ["Tokens par jour", "Tokens a day"], maxDocuments: ["Documents", "Documents"],
  priceUsd: ["Prix en USD", "Price in USD"], enabled: ["Activé", "On"], suspended: ["Suspendu", "Suspended"], threshold: ["Seuil", "Threshold"], severity: ["Gravité", "Severity"],
  service: ["Service touché", "Service affected"], impact: ["Conséquences", "Impact"], published: ["En ligne", "Online"],
  requireMfaForAllUsers: ["Double authentification pour tous", "Two-factor for everyone"], requireMfaForDtscInternal: ["Double authentification pour DTSC", "Two-factor for DTSC"],
  // Public identity.
  fullName: ["Nom complet", "Full name"], sloganFr: ["Slogan en français", "French slogan"], sloganEn: ["Slogan en anglais", "English slogan"], email: ["E-mail public", "Public e-mail"],
  whatsapp: ["WhatsApp", "WhatsApp"], phone: ["Autre téléphone", "Other phone"], website: ["Site web", "Website"], hoursFr: ["Horaires en français", "French opening hours"], hoursEn: ["Horaires en anglais", "English opening hours"],
  replyFr: ["Délai de réponse en français", "French reply time"], replyEn: ["Délai de réponse en anglais", "English reply time"], address: ["Adresse", "Address"], city: ["Ville", "City"],
  countryFr: ["Pays en français", "French country name"], countryEn: ["Pays en anglais", "English country name"], legalForm: ["Forme juridique", "Legal form"], tradeRegister: ["RCCM", "Trade register"],
  nationalId: ["Identification nationale", "National ID"], taxId: ["Numéro d’impôt", "Tax number"], shareCapital: ["Capital social", "Share capital"],
  facebookUrl: ["Facebook", "Facebook"], instagramUrl: ["Instagram", "Instagram"], xUrl: ["X", "X"], linkedinUrl: ["LinkedIn", "LinkedIn"],
};
const CODED = new Set(["role", "status", "severity"]);

function read(key: string, value: unknown, locale: Locale) {
  if (value === null || value === undefined || value === "") return null;
  if (settingLabel(key, locale)) return settingValue(key, value, locale);
  if (typeof value === "boolean") return pick(value ? ["Oui", "Yes"] : ["Non", "No"], locale);
  if (typeof value === "number") return new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR").format(value);
  if (typeof value !== "string") return null;
  return CODED.has(key) ? formatEnumLabelForLocale(value, locale) : value;
}

/** The named fields whose value differs. A field without a name stays in the technical details. */
export function auditChanges(before: unknown, after: unknown, locale: Locale): AuditChange[] {
  const object = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const [old, next] = [object(before), object(after)];
  return [...new Set([...Object.keys(old), ...Object.keys(next)])].flatMap((key) => {
    const label = settingLabel(key, locale) ?? (FIELDS[key] && pick(FIELDS[key], locale));
    if (!label || JSON.stringify(old[key] ?? null) === JSON.stringify(next[key] ?? null)) return [];
    const change = { label, before: read(key, old[key], locale), after: read(key, next[key], locale) };
    return change.before === change.after ? [] : [change];
  });
}

/** Longest address first: /api/admin/ai belongs to the Console, not to the assistant. */
const AREAS: ReadonlyArray<readonly [string, Words]> = [
  ["/api/admin", ["Console", "Console"]], ["/api/auth", ["Connexion", "Sign-in"]], ["/api/account", ["Mon compte", "My account"]], ["/api/enterprise", ["Espace d’une entreprise", "Company space"]],
  ["/api/chat", ["Assistant IA", "AI assistant"]], ["/api/ai", ["Assistant IA", "AI assistant"]], ["/api/knowledge", ["Documents", "Documents"]], ["/api/billing", ["Paiement", "Payment"]],
  ["/api/support", ["Support", "Support"]], ["/api/public", ["Site public", "Public site"]], ["/api/contact", ["Site public", "Public site"]], ["/api/newsletter", ["Site public", "Public site"]],
  ["/api/internal", ["Tâche automatique", "Automatic task"]], ["/api/collaboration", ["Messagerie", "Messaging"]], ["/api/announcements", ["Annonces", "Announcements"]], ["/api/operations", ["Équipe DTSC", "DTSC team"]], ["/api/activities", ["Équipe DTSC", "DTSC team"]],
];
const OUTCOMES: Record<number, Words> = { 401: ["Connexion demandée", "Sign-in required"], 403: ["Accès refusé", "Access refused"], 404: ["Introuvable", "Not found"], 409: ["Données déjà changées", "Data already changed"], 428: ["Identité à confirmer", "Identity to confirm"], 429: ["Trop de demandes", "Too many requests"] };

export function requestLabel(path: string, statusCode: number, locale: Locale) {
  const area = AREAS.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`))?.[1] ?? (["Application", "Application"] as const);
  const outcome: Words = OUTCOMES[statusCode] ?? (statusCode >= 500 ? ["Erreur du serveur", "Server error"] : statusCode >= 400 ? ["Demande refusée", "Request refused"] : ["Demande réussie", "Request completed"]);
  return `${pick(outcome, locale)} · ${pick(area, locale)}`;
}

export function webhookLabel(provider: string, eventType: string, locale: Locale) {
  const known: Record<string, string> = { MAISHAPAY: "MaishaPay", ZOHO: "Zoho Mail", ZOHO_MAIL: "Zoho Mail" };
  const kind: Words = /pay|checkout|billing|card|mobile/i.test(`${provider} ${eventType}`) ? ["Paiement", "Payment"] : /mail/i.test(`${provider} ${eventType}`) ? ["E-mail", "E-mail"] : ["Notification", "Notification"];
  return `${known[provider.toUpperCase()] ?? provider} · ${pick(kind, locale)}`;
}
