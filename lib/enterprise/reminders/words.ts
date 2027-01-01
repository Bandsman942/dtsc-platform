import type { ReminderKind } from "@/lib/enterprise/reminders/catalog";

/** One date, then several, in French and in English. */
type Words = { fr: [string, string]; en: [string, string] };
const COMING: Record<Exclude<ReminderKind, "REQUEST" | "APPROVAL">, Words> = {
  TASK: { fr: ["Une tâche arrive à échéance", "{count} tâches arrivent à échéance"], en: ["A task is due soon", "{count} tasks are due soon"] },
  DOCUMENT: { fr: ["Un document est à renouveler", "{count} documents sont à renouveler"], en: ["A document must be renewed", "{count} documents must be renewed"] },
  CONTRACT: { fr: ["Un contrat se termine bientôt", "{count} contrats se terminent bientôt"], en: ["A contract ends soon", "{count} contracts end soon"] },
  EMPLOYMENT: { fr: ["Une échéance de contrat de travail approche", "{count} échéances de contrats de travail approchent"], en: ["A date on an employment contract is near", "{count} dates on employment contracts are near"] },
  QUOTE: { fr: ["Un devis expire bientôt", "{count} devis expirent bientôt"], en: ["A quote expires soon", "{count} quotes expire soon"] },
  RECEIVABLE: { fr: ["Une facture client arrive à échéance", "{count} factures clients arrivent à échéance"], en: ["A customer invoice is due soon", "{count} customer invoices are due soon"] },
  PAYABLE: { fr: ["Une facture fournisseur est à payer bientôt", "{count} factures fournisseurs sont à payer bientôt"], en: ["A supplier invoice is due soon", "{count} supplier invoices are due soon"] },
  MAINTENANCE: { fr: ["Un entretien approche", "{count} entretiens approchent"], en: ["A maintenance is due soon", "{count} maintenances are due soon"] },
  ASSET_RETURN: { fr: ["Un matériel doit revenir bientôt", "{count} matériels doivent revenir bientôt"], en: ["An asset is due back soon", "{count} assets are due back soon"] },
  PROJECT: { fr: ["Une échéance de projet approche", "{count} échéances de projet approchent"], en: ["A project date is near", "{count} project dates are near"] },
  FISCAL_YEAR: { fr: ["Le prochain exercice comptable est à ouvrir", "{count} exercices comptables sont à ouvrir"], en: ["The next fiscal year is to be opened", "{count} fiscal years are to be opened"] },
  LOT: { fr: ["Un lot approche de sa péremption", "{count} lots approchent de leur péremption"], en: ["A batch is close to its expiry date", "{count} batches are close to their expiry date"] },
};
const LATE: Partial<Record<ReminderKind, Words>> = {
  TASK: { fr: ["Une tâche est en retard", "{count} tâches sont en retard"], en: ["A task is overdue", "{count} tasks are overdue"] },
  RECEIVABLE: { fr: ["Une facture client est échue", "{count} factures clients sont échues"], en: ["A customer invoice is overdue", "{count} customer invoices are overdue"] },
  PAYABLE: { fr: ["Une facture fournisseur est échue", "{count} factures fournisseurs sont échues"], en: ["A supplier invoice is overdue", "{count} supplier invoices are overdue"] },
  MAINTENANCE: { fr: ["Un entretien est en retard", "{count} entretiens sont en retard"], en: ["A maintenance is overdue", "{count} maintenances are overdue"] },
  ASSET_RETURN: { fr: ["Un matériel n’est pas revenu à la date prévue", "{count} matériels ne sont pas revenus à la date prévue"], en: ["An asset is not back on time", "{count} assets are not back on time"] },
  FISCAL_YEAR: { fr: ["Le nouvel exercice comptable n’est pas ouvert", "{count} exercices comptables ne sont pas ouverts"], en: ["The new fiscal year is not open", "{count} fiscal years are not open"] },
  PROJECT: { fr: ["Une échéance de projet est dépassée", "{count} échéances de projet sont dépassées"], en: ["A project date has passed", "{count} project dates have passed"] },
};
const WAITING: Record<"REQUEST" | "APPROVAL", Words> = {
  REQUEST: { fr: ["Une demande interne attend une réponse", "{count} demandes internes attendent une réponse"], en: ["An internal request awaits an answer", "{count} internal requests await an answer"] },
  APPROVAL: { fr: ["Une validation attend votre décision", "{count} validations attendent votre décision"], en: ["An approval awaits your decision", "{count} approvals await your decision"] },
};

/** `inDays`: from today to the day that is recalled, below zero once it has passed. */
export function reminderWords(kind: ReminderKind, stage: "BEFORE" | "LATE" | "WAITING", english: boolean, count: number, reference: string | null | undefined, inDays: number) {
  const words = kind === "REQUEST" || kind === "APPROVAL" ? WAITING[kind] : (stage === "LATE" && LATE[kind]) || COMING[kind];
  const title = words[english ? "en" : "fr"][count === 1 ? 0 : 1].replace("{count}", String(count));
  const late = Math.abs(inDays);
  const when = stage === "WAITING" || count > 1 ? "" : inDays < 0 ? (english ? (late === 1 ? "since yesterday" : `for ${late} days`) : late === 1 ? "depuis hier" : `depuis ${late} jours`) : inDays === 0 ? (english ? "today" : "aujourd’hui") : inDays === 1 ? (english ? "tomorrow" : "demain") : english ? `in ${inDays} days` : `dans ${inDays} jours`;
  const body = [reference, when].filter(Boolean).join(" · ") || (english ? "Open the list to see them." : "Ouvrez la liste pour les voir.");
  return { title, body: count === 1 && !reference && !when ? (english ? "Open it to answer." : "Ouvrez la fiche pour répondre.") : body.charAt(0).toUpperCase() + body.slice(1) };
}
