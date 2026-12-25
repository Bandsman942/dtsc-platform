// Small wording shared by public components.
const fr = {
  notFound: {
    title: "Cette page n’existe pas.",
    text: "L’adresse a changé, ou elle contient une erreur. Voici où aller.",
    links: { home: "Accueil", services: "Services", resources: "Ressources", contact: "Contact" },
  },
  /** The same page inside the products, for a person who has a dashboard. */
  productNotFound: { title: "Page introuvable", text: "Cette page n’existe pas, ou votre compte n’y a pas accès.", back: "Retour au tableau de bord" },
  offline: {
    metadata: { title: "Hors ligne", description: "Cette page s’affiche quand la connexion est coupée." },
    title: "Vous êtes hors ligne.",
    text: "Vérifiez votre connexion, puis réessayez. Vos données restent protégées : elles ne s’ouvrent pas sans connexion.",
    retry: "Réessayer",
    contact: "Pour joindre DTSC par téléphone ou par e-mail :",
  },
};

const en: typeof fr = {
  notFound: {
    title: "This page does not exist.",
    text: "The address has changed, or it contains a mistake. Here is where to go.",
    links: { home: "Home", services: "Services", resources: "Resources", contact: "Contact" },
  },
  productNotFound: { title: "Page not found", text: "This page does not exist, or your account cannot open it.", back: "Back to the dashboard" },
  offline: {
    metadata: { title: "Offline", description: "This page appears when the connection is lost." },
    title: "You are offline.",
    text: "Check your connection, then try again. Your data stays protected: it does not open without a connection.",
    retry: "Try again",
    contact: "To reach DTSC by phone or email:",
  },
};

export const publicSharedCopy = { fr, en };

/** Shown on a French page to a visitor whose saved choice or browser is in English. */
export const englishVersionNotice = { text: "This page is also available in English.", link: "Read it in English" };

/** Shown on the English legal pages. Which version applies is the owner's decision (#1354). */
export const legalTranslationNotice = { text: "This page is a translation. If the two versions differ, the French version applies.", link: "Read the French version" };
