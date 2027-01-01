/** Words of the assistance access on the side of the company. */
const copy = {
  fr: {
    title: "Accès d’assistance", description: "Une personne de DTSC peut vous demander de voir une partie de votre espace pour vous aider. Rien ne s’ouvre sans votre accord.",
    none: "DTSC ne vous a demandé aucun accès.", requests: "Demandes et accès",
    asks: "{0}, de DTSC, demande à voir une partie de votre espace", answerBy: "Répondez avant le {0}. Ensuite, la demande tombe.", ticket: "Ticket : {0}",
    subjects: "Ce que vous acceptez de montrer", hours: "Pendant combien de temps", hour: "1 heure", someHours: "{0} heures",
    accept: "Accepter", decline: "Refuser", stop: "Arrêter l’accès", stopTitle: "Arrêter cet accès ?", stopText: "{0} ne verra plus rien de votre espace. Le compte rendu reste ici.", cancel: "Annuler",
    accepted: "Accès ouvert.", declined: "Demande refusée.", stopped: "Accès arrêté.", choose: "Gardez au moins un sujet, ou refusez la demande.", failed: "L’action n’a pas abouti. Actualisez la page, puis réessayez.", answered: "Cette demande a déjà reçu une réponse, ou elle est trop ancienne.",
    onlyCompany: "Votre compte appartient à DTSC : seul un administrateur de l’entreprise peut répondre.", onlyAdministrator: "Seul un administrateur de l’entreprise peut répondre.",
    openUntil: "Ouvert jusqu’au {0}", acceptedBy: "Accepté par {0} le {1}", declinedBy: "Refusé par {0} le {1}", closedBy: "Arrêté par {0} le {1}",
    report: "Compte rendu", noView: "Aucun écran ouvert", oneView: "1 écran ouvert", views: "{0} écrans ouverts", hide: "Fermer le compte rendu", page: "Page {0} sur {1}", previous: "Précédente", next: "Suivante",
    bannerOpen: "{0}, de DTSC, peut voir une partie de votre espace jusqu’au {1}.", bannerAsk: "{0}, de DTSC, attend votre réponse pour un accès d’assistance.", see: "Voir",
  },
  en: {
    title: "Assistance access", description: "A person from DTSC can ask to see part of your workspace to help you. Nothing opens without your agreement.",
    none: "DTSC has not asked you for any access.", requests: "Requests and accesses",
    asks: "{0}, from DTSC, asks to see part of your workspace", answerBy: "Answer before {0}. After that, the request falls.", ticket: "Ticket: {0}",
    subjects: "What you agree to show", hours: "For how long", hour: "1 hour", someHours: "{0} hours",
    accept: "Accept", decline: "Decline", stop: "Stop the access", stopTitle: "Stop this access?", stopText: "{0} will no longer see anything from your workspace. The report stays here.", cancel: "Cancel",
    accepted: "Access open.", declined: "Request declined.", stopped: "Access stopped.", choose: "Keep at least one subject, or decline the request.", failed: "The action did not go through. Refresh the page, then try again.", answered: "This request was already answered, or it is too old.",
    onlyCompany: "Your account belongs to DTSC: only an administrator of the company can answer.", onlyAdministrator: "Only an administrator of the company can answer.",
    openUntil: "Open until {0}", acceptedBy: "Accepted by {0} on {1}", declinedBy: "Declined by {0} on {1}", closedBy: "Stopped by {0} on {1}",
    report: "Report", noView: "No screen opened", oneView: "1 screen opened", views: "{0} screens opened", hide: "Close the report", page: "Page {0} of {1}", previous: "Previous", next: "Next",
    bannerOpen: "{0}, from DTSC, can see part of your workspace until {1}.", bannerAsk: "{0}, from DTSC, is waiting for your answer about an assistance access.", see: "See",
  },
} as const;
export type AssistanceText = keyof (typeof copy)["fr"];
export const assistanceText = (locale: "fr" | "en") => (key: AssistanceText, ...values: (string | number)[]) => values.reduce<string>((text, value, index) => text.replaceAll(`{${index}}`, String(value)), copy[locale][key]);
