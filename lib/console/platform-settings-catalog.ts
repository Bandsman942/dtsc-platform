type Words = readonly [string, string];
export type PlatformSetting = { key: string; kind: "switch" | "number"; label: Words; effect: Words; unit?: Words; min?: number; max?: number };

/**
 * Every setting of « Réglages généraux », and what it really does. The screen, the history and the log read this list,
 * and scripts/qa-console-platform-1533.mjs fails when a setting listed here is read nowhere in the application.
 */
export const PLATFORM_SETTING_GROUPS: ReadonlyArray<{ id: string; label: Words; settings: readonly PlatformSetting[] }> = [
  { id: "availability", label: ["Disponibilité", "Availability"], settings: [
    { key: "maintenanceMode", kind: "switch", label: ["Mode maintenance", "Maintenance mode"], effect: ["Les clients consultent leurs pages sans pouvoir enregistrer. Un bandeau les prévient. L’équipe DTSC continue de travailler. L’assistant IA s’arrête pour tous.", "Clients read their pages but cannot save. A banner tells them. The DTSC team keeps working. The AI assistant stops for everyone."] },
  ] },
  { id: "assistant", label: ["Assistant IA", "AI assistant"], settings: [
    { key: "chatbotEnabled", kind: "switch", label: ["Assistant des comptes", "Account assistant"], effect: ["Ouvre la page « Chat » à tous les comptes.", "Opens the “Chat” page to every account."] },
    { key: "publicAgentEnabled", kind: "switch", label: ["Assistant du site", "Website assistant"], effect: ["Répond aux visiteurs du site public. Fermé, il invite à écrire à DTSC.", "Answers visitors of the public site. When off, it invites them to write to DTSC."] },
    { key: "defaultDailyMessageLimit", kind: "number", min: 1, max: 1000, unit: ["messages par jour", "messages a day"], label: ["Messages de l’équipe DTSC", "DTSC team messages"], effect: ["Donné à chaque nouveau compte DTSC. Un client suit la limite de son offre.", "Given to each new DTSC account. A client follows the limit of their offer."] },
    { key: "defaultDailyTokenLimit", kind: "number", min: 1000, max: 2_000_000, unit: ["tokens par jour", "tokens a day"], label: ["Volume de l’équipe DTSC", "DTSC team volume"], effect: ["Un token vaut environ trois quarts de mot. Même règle que les messages.", "A token is about three quarters of a word. Same rule as messages."] },
  ] },
  { id: "signup", label: ["Inscription", "Sign-up"], settings: [
    { key: "signUpOtpEnabled", kind: "switch", label: ["Code envoyé par e-mail", "Code sent by e-mail"], effect: ["Un nouveau compte s’ouvre après la saisie du code reçu.", "A new account opens once the code received is entered."] },
    { key: "signUpOtpExpirationMinutes", kind: "number", min: 2, max: 60, unit: ["minutes", "minutes"], label: ["Validité du code", "Code validity"], effect: ["Passé ce délai, la personne demande un nouveau code.", "After that, the person asks for a new code."] },
  ] },
  { id: "communication", label: ["Communication", "Communication"], settings: [
    { key: "allowClientAnnouncements", kind: "switch", label: ["Annonces des clients", "Client announcements"], effect: ["Un client peut publier dans « Annonces ».", "A client can publish in “Announcements”."] },
    { key: "allowNonClientPublicationDrafts", kind: "switch", label: ["Brouillons du site par l’équipe", "Site drafts by the team"], effect: ["Un Manager ou le Support prépare une publication ; un administrateur la met en ligne.", "A Manager or Support prepares a publication; an administrator puts it online."] },
    { key: "commentEditWindowMinutes", kind: "number", min: 1, max: 1440, unit: ["minutes", "minutes"], label: ["Correction d’un commentaire", "Editing a comment"], effect: ["Temps laissé à l’auteur pour corriger son commentaire.", "Time the author has to correct a comment."] },
  ] },
  { id: "assistance", label: ["Assistance", "Assistance"], settings: [
    { key: "assistanceAccessEnabled", kind: "switch", label: ["Accès d’assistance", "Assistance access"], effect: ["Une personne du support peut demander à un client de consulter son espace. Le client accepte, choisit la durée et relit ce qui a été ouvert. Désactivé, les accès ouverts se ferment.", "A support person can ask a client to look at their workspace. The client accepts, chooses how long and reviews what was opened. When off, open accesses close."] },
  ] },
  { id: "retention", label: ["Conservation", "Retention"], settings: [
    { key: "supportAutoCloseDays", kind: "number", min: 1, max: 90, unit: ["jours", "days"], label: ["Fermeture d’une demande résolue", "Closing a resolved request"], effect: ["Sans réponse du client, la demande se ferme après ce délai.", "Without an answer from the client, the request closes after this time."] },
    { key: "notificationRetentionDays", kind: "number", min: 7, max: 365, unit: ["jours", "days"], label: ["Notifications", "Notifications"], effect: ["Les notifications plus anciennes sont effacées chaque nuit.", "Older notifications are erased every night."] },
  ] },
];

export const PLATFORM_SETTINGS = PLATFORM_SETTING_GROUPS.flatMap((group) => group.settings);
const byKey = new Map(PLATFORM_SETTINGS.map((setting) => [setting.key, setting]));

export const settingLabel = (key: string, locale: "fr" | "en") => byKey.get(key)?.label[locale === "en" ? 1 : 0] ?? null;

/** A value as it is read: « Ouvert », « 15 minutes ». */
export function settingValue(key: string, value: unknown, locale: "fr" | "en") {
  const setting = byKey.get(key);
  const index = locale === "en" ? 1 : 0;
  if (typeof value === "boolean") return value ? ["Activé", "On"][index] : ["Désactivé", "Off"][index];
  if (typeof value !== "number") return "—";
  return [new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR").format(value), setting?.unit?.[index]].filter(Boolean).join(" ");
}
