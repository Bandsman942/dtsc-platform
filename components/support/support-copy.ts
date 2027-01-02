export type SupportLocale = "fr" | "en";
const labels: Record<string, [string, string]> = {
  OPEN: ["Ouvert", "Open"],
  IN_PROGRESS: ["En traitement", "In progress"],
  RESOLVED: ["Résolu", "Resolved"],
  CLOSED: ["Clos", "Closed"],
  LOW: ["Faible", "Low"],
  MEDIUM: ["Normale", "Normal"],
  HIGH: ["Haute", "High"],
  URGENT: ["Urgente", "Urgent"],
  GENERAL: ["Général", "General"],
  ACCOUNT: ["Compte", "Account"],
  ERP: ["Gestion d’entreprise", "Business operations"],
  BILLING: ["Facturation", "Billing"],
  AI: ["Intelligence artificielle", "Artificial intelligence"],
  TECHNICAL: ["Incident technique", "Technical issue"],
  ADMIN: ["Administration", "Administration"],
  SUPPORT: ["Support", "Support"],
  CLIENT: ["Client", "Customer"],
  MANAGER: ["Responsable", "Manager"],
};
export const categories = ["GENERAL", "ACCOUNT", "ERP", "BILLING", "AI", "TECHNICAL"];
export const statuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];
export const priorities = ["URGENT", "HIGH", "MEDIUM", "LOW"];
export function label(code: string | null, locale: SupportLocale) {
  return (labels[code || "GENERAL"] ?? labels.GENERAL)[locale === "en" ? 1 : 0];
}
export const control =
  "min-h-11 w-full min-w-0 rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-base font-normal text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus md:text-sm";

/** Every sentence of a ticket, in both languages: [French, English]. */
const texts = {
  view_todo: ["À traiter", "To handle"],
  view_waiting: ["Attend le client", "Waiting on customer"],
  view_late: ["En retard", "Overdue"],
  view_mine: ["À moi", "Mine"],
  view_free: ["Sans responsable", "Unassigned"],
  view_done: ["Terminés", "Finished"],
  view_all: ["Tous", "All"],
  own_todo: ["Chez DTSC", "With DTSC"],
  own_waiting: ["Votre réponse attendue", "Your answer expected"],
  own_done: ["Terminées", "Finished"],
  own_all: ["Toutes", "All"],
  views: ["Tickets affichés", "Tickets shown"],
  search: ["Référence, objet ou message", "Reference, subject or message"],
  searchLabel: ["Rechercher un ticket", "Search tickets"],
  searchAction: ["Rechercher", "Search"],
  filters: ["Filtres appliqués", "Applied filters"],
  clearFilters: ["Retirer les filtres", "Clear filters"],
  company: ["Entreprise : {0}", "Company: {0}"],
  removeCompany: ["Retirer le filtre sur l’entreprise : {0}", "Remove the company filter: {0}"],
  emptyTodo: ["Rien à traiter. Tous les clients ont une réponse.", "Nothing to handle. Every customer has an answer."],
  empty: ["Aucun ticket ici.", "No ticket here."],
  emptySearch: ["Aucun ticket ne correspond.", "No matching ticket."],
  unavailable: ["Ce ticket n’est pas accessible.", "This ticket is not available."],
  lastCustomer: ["Client", "Customer"],
  lastDtsc: ["DTSC", "DTSC"],
  lastYou: ["Vous", "You"],
  turnCustomer: ["Attend le client", "Waiting on customer"],
  turnYou: ["Votre réponse est attendue", "Your answer is expected"],
  priority: ["Priorité {0}", "{0} priority"],
  late: ["En retard de {0}", "{0} overdue"],
  lateSince: ["En retard depuis le {0}", "Overdue since {0}"],
  due: ["Échéance {0}", "Due {0}"],
  inCharge: ["Suivi par {0}", "Handled by {0}"],
  nobody: ["Sans responsable", "Unassigned"],
  back: ["Tous les tickets", "All tickets"],
  request: ["Demande du client", "Customer request"],
  ownRequest: ["Votre demande", "Your request"],
  readMore: ["Lire toute la demande", "Read the whole request"],
  files: ["Fichiers", "Files"],
  resolution: ["Résolution", "Resolution"],
  conversation: ["Conversation", "Conversation"],
  messageOne: ["message", "message"],
  messages: ["messages", "messages"],
  history: ["Historique et délais", "History and deadlines"],
  firstAnswer: ["Première réponse", "First answer"],
  doneOn: ["faite le {0}", "sent on {0}"],
  dueOn: ["attendue le {0}", "expected by {0}"],
  dueBefore: ["prévue avant le {0}", "due by {0}"],
  newer: ["Plus récents", "Newer"],
  older: ["Plus anciens", "Older"],
  satisfaction: ["Avis des clients : {0}/5 ({1}). Résolution en {2} h en moyenne, sur {3} tickets.", "Customer rating: {0}/5 ({1}). Resolved in {2} h on average, over {3} tickets."],
  customerRating: ["Avis du client : {0}/5", "Customer rating: {0}/5"],
  take: ["Prendre en charge", "Take charge"],
  taken: ["Ce ticket est à vous.", "This ticket is yours."],
  manage: ["Modifier", "Edit"],
  manageTitle: ["Modifier le suivi", "Edit the follow-up"],
  more: ["Autres actions", "More actions"],
  refresh: ["Actualiser", "Refresh"],
  reopen: ["Rouvrir", "Reopen"],
  reopened: ["Ticket rouvert.", "Ticket reopened."],
  close: ["Clore sans répondre", "Close without answering"],
  closeText: ["Pour un doublon ou un message sans demande. Le client voit le motif.", "For a duplicate or a message without a request. The customer sees the reason."],
  closeReason: ["Motif montré au client", "Reason shown to the customer"],
  closeAction: ["Clore le ticket", "Close the ticket"],
  closed: ["Ticket clos.", "Ticket closed."],
  duplicate: ["Doublon", "Duplicate"],
  duplicateText: ["Cette demande est déjà suivie dans un autre ticket.", "This request is already followed in another ticket."],
  noRequest: ["Sans demande", "No request"],
  noRequestText: ["Ce message ne contient pas de demande à traiter.", "This message holds no request to handle."],
  cancel: ["Annuler", "Cancel"],
  save: ["Enregistrer", "Save"],
  saving: ["Enregistrement…", "Saving…"],
  saved: ["Suivi mis à jour.", "Follow-up updated."],
  owner: ["Responsable", "Person in charge"],
  hold: ["Le ticket attend le client", "The ticket waits for the customer"],
  holdHint: ["Les délais s’arrêtent et repartent à sa réponse.", "Deadlines stop, and run again once they answer."],
  escalation: ["Motif d’escalade", "Escalation reason"],
  escalationHint: ["Facultatif. Visible de l’équipe DTSC seulement.", "Optional. Only the DTSC team sees it."],
  priorityField: ["Priorité", "Priority"],
  answerTo: ["Écrire", "Write"],
  toCustomer: ["Réponse au client", "Answer to customer"],
  internal: ["Note interne", "Internal note"],
  internalHint: ["Seule l’équipe DTSC lit cette note. Écrivez @ pour prévenir un collègue.", "Only the DTSC team reads this note. Type @ to alert a colleague."],
  answer: ["Votre réponse", "Your answer"],
  note: ["Votre note", "Your note"],
  attach: ["Joindre un fichier", "Attach a file"],
  attached: ["Fichier ajouté au ticket.", "File added to the ticket."],
  attachLimit: ["{0} fichiers au plus par ticket, 8 Mo chacun.", "{0} files at most per ticket, 8 MB each."],
  after: ["Après l’envoi", "Once sent"],
  after_WAIT: ["Attendre le client", "Wait for the customer"],
  after_KEEP: ["Garder à traiter", "Keep to handle"],
  after_RESOLVE: ["Résoudre", "Resolve"],
  send: ["Envoyer", "Send"],
  sendResolve: ["Envoyer et résoudre", "Send and resolve"],
  sendReopen: ["Répondre et rouvrir", "Answer and reopen"],
  addNote: ["Ajouter la note", "Add the note"],
  sending: ["Envoi…", "Sending…"],
  resolvedOwner: ["Cette demande est résolue. Si le problème continue, répondez avant le {0} : elle sera rouverte.", "This request is resolved. If the problem goes on, answer before {0}: it will be reopened."],
  closedOwner: ["Cette demande est close. Pour la suite, ouvrez une nouvelle demande.", "This request is closed. To go further, open a new one."],
  newRequest: ["Nouvelle demande", "New request"],
  resolvedStaff: ["Le client peut répondre jusqu’au {0}. Pour lui écrire, rouvrez le ticket.", "The customer may answer until {0}. To write to them, reopen the ticket."],
  closedStaff: ["Pour écrire au client, rouvrez le ticket.", "To write to the customer, reopen the ticket."],
  rate: ["Que pensez-vous de cette aide ?", "How was this help?"],
  rating: ["Note", "Rating"],
  comment: ["Votre avis (facultatif)", "Your comment (optional)"],
  sendRating: ["Envoyer mon avis", "Send my rating"],
  rated: ["Merci pour votre avis.", "Thank you for your rating."],
} as const satisfies Record<string, readonly [string, string]>;

export type SupportText = keyof typeof texts;
export function supportText(locale: SupportLocale) {
  return (key: SupportText, ...values: Array<string | number>) =>
    values.reduce<string>((text, value, index) => text.replaceAll(`{${index}}`, String(value)), texts[key][locale === "en" ? 1 : 0]);
}
export function errorCopy(status: number, en: boolean, code?: string) {
  if (code === "RESOLUTION_REQUIRED")
    return en ? "Enter a resolution first." : "Indiquez la résolution avant de terminer.";
  if (code === "TICKET_FINISHED" || code === "TICKET_CLOSED")
    return en ? "This ticket is finished. Refresh to see what is possible." : "Ce ticket est terminé. Actualisez pour voir ce qui est possible.";
  if (status === 409)
    return en
      ? "The ticket has changed. Refresh and check its status."
      : "Le ticket a changé. Actualisez et vérifiez son statut.";
  if (status === 403 || status === 401)
    return en ? "Check your session and access." : "Vérifiez votre connexion et vos droits.";
  if (status === 429) return en ? "Too many attempts. Try again later." : "Trop de tentatives. Réessayez plus tard.";
  if (status === 400 || status === 413 || status === 415)
    return en ? "Review the fields and file limits." : "Vérifiez les champs et les limites de fichiers.";
  return en
    ? "Unable to confirm. Check the connection and refresh before retrying."
    : "Confirmation impossible. Vérifiez la connexion et actualisez avant de réessayer.";
}
