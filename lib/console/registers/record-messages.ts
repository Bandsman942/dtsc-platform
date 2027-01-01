/** What the server answers about a record of an internal register, in both languages. No database here. */
const MESSAGES = {
  RECORD_NOT_FOUND: ["Ce dossier est introuvable.", "This record cannot be found."],
  RECORD_ARCHIVED: ["Ce dossier est archivé. Remettez-le en service avant de le modifier.", "This record is archived. Put it back in use before you change it."],
  RECORD_NOT_ARCHIVED: ["Ce dossier est déjà en service.", "This record is already in use."],
  USE_ARCHIVE: ["Utilisez l’action « Archiver » : elle garde l’auteur, la date et l’état d’avant.", "Use the « Archive » action: it keeps the author, the date and the previous state."],
  CONCURRENT_MODIFICATION: ["Une autre personne a modifié ce dossier entre-temps.", "Someone else changed this record in the meantime."],
  INVALID_FIELDS: ["Vérifiez les champs signalés.", "Check the marked fields."],
  NAME_TAKEN: ["Ce nom ou ce code existe déjà, peut-être dans les archives.", "This name or code already exists, perhaps in the archive."],
  LINK_MISSING: ["Un élément lié n’existe plus. Choisissez-en un autre.", "A linked item no longer exists. Choose another one."],
  UNEXPECTED: ["L’enregistrement n’a pas abouti. Réessayez.", "The record was not saved. Try again."],
  REASON_REQUIRED: ["Indiquez le motif, en trois caractères au moins.", "Give the reason, with at least three characters."],
  SELF_CHANGE_REFUSED: ["Personne ne change son propre salaire, son poste ou son dossier. Demandez à une autre personne autorisée.", "Nobody changes their own pay, post or record. Ask another authorised person."],
  STILL_MANAGES: ["Cette personne est encore responsable de {0} collaborateur(s). Désignez d’abord une autre personne.", "This person still manages {0} colleague(s). Choose another manager first."],
  LAST_ADMINISTRATOR: ["C’est le dernier administrateur actif. Donnez d’abord ce rôle à une autre personne.", "This is the last active administrator. Give the role to someone else first."],
  PEOPLE_ATTACHED: ["{0} collaborateur(s) présent(s) y sont rattachés. Changez d’abord leur dossier.", "{0} current colleague(s) are attached to it. Change their record first."],
  ACCOUNT_NOT_EMPTY: ["Le solde de ce compte n’est pas nul. Videz-le ou rapprochez-le d’abord.", "The balance of this account is not zero. Empty or reconcile it first."],
  BUDGETS_ATTACHED: ["{0} budget(s) en cours utilisent ce compte. Archivez-les ou changez leur compte d’abord.", "{0} open budget(s) use this account. Archive them or change their account first."],
  BUDGET_IN_USE: ["{0} paie(s) ou transaction(s) en attente utilisent ce budget. Terminez-les d’abord.", "{0} pending payroll(s) or transaction(s) use this budget. Finish them first."],
  BUDGET_BELOW_SPENT: ["Le montant ne peut pas descendre sous ce qui est déjà dépensé.", "The amount cannot go below what is already spent."],
  BUDGET_ACCOUNT_LOCKED: ["Ce budget a déjà des dépenses : son compte ne change plus.", "This budget already has expenses: its account no longer changes."],
  BUDGET_NOT_FUNDED: ["Le solde disponible du compte ne couvre pas ce budget.", "The available balance of the account does not cover this budget."],
  TASKS_OPEN: ["{0} tâche(s) de cette opération sont encore ouvertes. Terminez-les ou archivez-les d’abord.", "{0} task(s) of this operation are still open. Finish or archive them first."],
  ITEMS_ATTACHED: ["{0} stock(s) ou actif(s) en service utilisent ce bien. Archivez-les d’abord.", "{0} stock item(s) or asset(s) in use depend on it. Archive them first."],
  TRANSACTION_LOCKED: ["Cette transaction est validée : son montant, sa devise, son compte, son budget, son sens et sa date ne changent plus. Annulez-la, puis saisissez la bonne.", "This transaction is validated: its amount, currency, account, budget, direction and date no longer change. Cancel it, then enter the right one."],
  TRANSACTION_CANCELED: ["Cette transaction est annulée. Saisissez-en une nouvelle.", "This transaction is canceled. Enter a new one."],
  TRANSACTION_MANAGED: ["Cette transaction vient de la paie ou d’un abonnement. Corrigez-la à sa source.", "This transaction comes from payroll or a subscription. Correct it at its source."],
} as const satisfies Record<string, readonly [string, string]>;

export type RecordMessageCode = keyof typeof MESSAGES;

export function recordMessage(code: RecordMessageCode, locale: string | null | undefined, values: Array<string | number> = []) {
  return values.reduce<string>((text, value, index) => text.replaceAll(`{${index}}`, String(value)), MESSAGES[code][locale === "en" ? 1 : 0]);
}

/** A business rule said no. The route answers 409 with the code and the sentence. */
export class RecordRefusal extends Error {
  constructor(readonly code: RecordMessageCode, readonly values: Array<string | number> = []) {
    super(recordMessage(code, "fr", values));
    this.name = "RecordRefusal";
  }
}

/** Sentences written in the services before #1512, and the treasury codes that reached the screen as they were. */
const KNOWN: Record<string, readonly [string, string]> = {
  "Le département sélectionné est inactif ou introuvable.": ["Le département choisi n’est plus en service.", "The chosen department is no longer in use."],
  "Le département associé au poste est inactif ou introuvable.": ["Le département choisi n’est plus en service.", "The chosen department is no longer in use."],
  "Le poste sélectionné est inactif ou introuvable.": ["Le poste choisi n’est plus en service.", "The chosen post is no longer in use."],
  "Le responsable doit être un collaborateur DTSC déjà enregistré et actif.": ["Le responsable doit être un collaborateur présent.", "The manager must be a current colleague."],
  "Le collaborateur doit être un membre interne non-client.": ["Cette personne a un compte client : elle ne peut pas être collaborateur.", "This person has a client account: they cannot be a colleague."],
  "Le compte financier sélectionné est inactif ou introuvable.": ["Le compte choisi n’est plus en service.", "The chosen account is no longer in use."],
  "Le solde disponible du compte ne permet pas de créer ce budget.": [...MESSAGES.BUDGET_NOT_FUNDED],
  "Une transaction de sortie doit être liée à un budget disponible.": ["Une dépense demande un budget en cours.", "An expense needs an open budget."],
  "Une sortie doit être liée à un budget.": ["Une dépense demande un budget en cours.", "An expense needs an open budget."],
  "Le budget sélectionné n'est pas actif.": ["Le budget choisi n’est plus ouvert.", "The chosen budget is no longer open."],
  "Le budget sélectionné est inactif ou sans compte financier.": ["Le budget choisi n’est plus ouvert, ou il n’a pas de compte.", "The chosen budget is no longer open, or it has no account."],
  "Le budget sélectionné n'est lié à aucun compte financier.": ["Le budget choisi n’a pas de compte.", "The chosen budget has no account."],
  "Une transaction d'entrée doit être liée à un compte financier.": ["Une entrée d’argent demande un compte.", "Money coming in needs an account."],
  "Le solde disponible du budget est insuffisant.": ["Le budget n’a plus assez de fonds.", "The budget does not have enough left."],
  "Le solde disponible du compte lié au budget est insuffisant.": ["Le compte du budget n’a plus assez de fonds.", "The account of the budget does not have enough left."],
  "Devise incompatible avec les mouvements existants. Un rapprochement est nécessaire.": ["Ce compte a déjà des mouvements dans une autre devise.", "This account already has movements in another currency."],
  "Le solde initial d'un compte mouvementé ne peut être modifié sans régularisation.": ["Ce compte a déjà des mouvements : son solde initial ne change plus.", "This account already has movements: its opening balance no longer changes."],
  INVALID_TREASURY_CURRENCY: ["Cette devise n’est pas reconnue.", "This currency is not recognised."],
  TREASURY_ACCOUNT_CURRENCY_MISMATCH: ["La devise de la transaction n’est pas celle du compte.", "The currency of the transaction is not that of the account."],
  TREASURY_ACCOUNT_CURRENCY_UNVERIFIED: ["La devise de ce compte n’est pas renseignée.", "The currency of this account is not set."],
  TREASURY_ACCOUNT_RECONCILIATION_REQUIRED: ["Ce compte doit d’abord être rapproché.", "This account must be reconciled first."],
};

/** The sentence to show for an error caught by a route. A database error never reaches the screen as it is. */
export function explainRecordError(error: unknown, locale: string | null | undefined): { status: number; reasonCode: string; message: string } {
  const say = (code: RecordMessageCode, status = 409) => ({ status, reasonCode: code, message: recordMessage(code, locale) });
  if (error instanceof RecordRefusal) return { status: error.code === "SELF_CHANGE_REFUSED" ? 403 : 409, reasonCode: error.code, message: recordMessage(error.code, locale, error.values) };
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "P2002") return say("NAME_TAKEN");
  if (code === "P2003") return say("LINK_MISSING", 400);
  // The record was there a moment ago: its version changed under this write.
  if (code === "P2025") return say("CONCURRENT_MODIFICATION");
  // The services throw plain errors with a sentence for the person; a subclass comes from a library.
  if (error instanceof Error && error.constructor === Error) {
    const known = KNOWN[error.message];
    return { status: 400, reasonCode: "RULE_REFUSED", message: known ? known[locale === "en" ? 1 : 0] : error.message };
  }
  return say("UNEXPECTED", 500);
}
