// Pricing page wording. Offer names and descriptions come from the billing catalogue, not from here.
const fr = {
  metadata: {
    title: "Tarifs DTSC Platform — offres personnelles et organisations",
    description: "Comparez les offres mensuelles de DTSC Platform pour les comptes personnels et les organisations : prix en USD, volumes IA, utilisateurs, stockage et documents.",
  },
  hero: {
    label: "DTSC Platform · Tarifs",
    title: "Une offre lisible, avec les mêmes prix et limites partout.",
    text: "Les prix et les limites affichés ici sont ceux appliqués dans votre espace Abonnement.",
    catalogue: "Catalogue",
    billing: "Facturation mensuelle en USD",
  },
  free: "Gratuit",
  perMonth: "/ mois",
  units: { gigabytes: "Go", megabytes: "Mo" },
  personal: {
    label: "Comptes personnels",
    title: "Choisir le volume IA adapté à son usage individuel.",
    text: "Les offres personnelles augmentent principalement les volumes de messages, de tokens et de sources de connaissance IA.",
    messages: "messages IA/jour",
    tokens: "tokens/jour",
  },
  knowledgeSource: "source de connaissance IA",
  knowledgeSources: "sources de connaissance IA",
  organizations: {
    label: "Organisations",
    title: "Essentielle pour structurer. Croissance pour gérer. Premium pour piloter.",
    text: "Les capacités restent soumises à l’abonnement actif, au rôle, aux permissions, au secteur, aux modules activés et à l’isolation de l’organisation.",
    users: "utilisateurs",
    storage: "de stockage",
    calls: "min d’appels/mois",
    documents: "documents métier",
    ai: "IA :",
  },
  action: {
    title: "Prêt à utiliser DTSC Platform ?",
    text: "Connectez-vous pour voir l’offre réellement appliquée à votre compte ou à votre organisation, sa consommation et ses limites effectives.",
    subscription: "Ouvrir mon abonnement",
    contact: "Parler à DTSC",
  },
};

const en: typeof fr = {
  metadata: {
    title: "DTSC Platform pricing — personal and organization plans",
    description: "Compare DTSC Platform monthly plans for personal accounts and organizations: prices in USD, AI volumes, users, storage and documents.",
  },
  hero: {
    label: "DTSC Platform · Pricing",
    title: "Clear plans, with the same prices and limits everywhere.",
    text: "The prices and limits shown here are the ones applied in your Subscription area.",
    catalogue: "Catalogue",
    billing: "Billed monthly in USD",
  },
  free: "Free",
  perMonth: "/ month",
  units: { gigabytes: "GB", megabytes: "MB" },
  personal: {
    label: "Personal accounts",
    title: "Choose the AI volume that fits your own use.",
    text: "Personal plans mainly increase the number of messages, tokens and AI knowledge sources.",
    messages: "AI messages/day",
    tokens: "tokens/day",
  },
  knowledgeSource: "AI knowledge source",
  knowledgeSources: "AI knowledge sources",
  organizations: {
    label: "Organizations",
    title: "Essential to get organized. Growth to manage. Premium to lead.",
    text: "Capabilities still depend on the active subscription, role, permissions, industry, enabled modules and the isolation of each organization’s data.",
    users: "users",
    storage: "of storage",
    calls: "call minutes/month",
    documents: "business documents",
    ai: "AI:",
  },
  action: {
    title: "Ready to use DTSC Platform?",
    text: "Sign in to see the plan that actually applies to your account or organization, its usage and its effective limits.",
    subscription: "Open my subscription",
    contact: "Talk to DTSC",
  },
};

export const pricingCopy = { fr, en };

export function formatPublicNumber(value: number, locale: "fr" | "en") {
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR").format(value);
}

export function formatStorage(megabytes: number, locale: "fr" | "en") {
  const { gigabytes, megabytes: small } = pricingCopy[locale].units;
  return megabytes >= 1024 ? `${formatPublicNumber(Math.round(megabytes / 1024), locale)} ${gigabytes}` : `${formatPublicNumber(megabytes, locale)} ${small}`;
}
