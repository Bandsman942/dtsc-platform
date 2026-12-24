// Pricing page wording. Offer names, descriptions, prices and limits come from the billing catalogue, not from here.
const fr = {
  metadata: {
    title: "Tarifs de DTSC Platform : prix par mois et limites",
    description: "Prix par mois en dollars, nombre d’utilisateurs, stockage et documents de chaque offre de DTSC Platform. Aucun prélèvement automatique.",
  },
  title: "Le prix est écrit, avant de commencer.",
  lead: "Vous payez au mois, en dollars. Rien n’est prélevé automatiquement : vous renouvelez quand vous le décidez.",
  choose: "Type de compte",
  audiences: { ORGANIZATION: "Pour une entreprise", PERSONAL: "Pour moi seul" },
  free: "Gratuit",
  perMonth: "par mois",
  units: { gigabytes: "Go", megabytes: "Mo" },
  limits: {
    users: "Utilisateurs",
    storage: "Stockage",
    calls: "Appels par mois",
    minutes: "minutes",
    documents: "Documents",
    sources: "Documents lus par l’assistant",
    support: "Assistance",
    messages: "Questions à l’assistant",
    perDay: "par jour",
    text: "Volume de texte de l’assistant",
    tokens: "jetons par jour",
  },
  support: { standard: "Standard", priority: "Prioritaire", dedicated: "Dédiée" },
  includes: "Ce que vous pouvez faire",
  assistant: "L’assistant",
  choosePlan: "Choisir cette offre",
  createAccount: "Créer un compte",
  notes: {
    ORGANIZATION: "Les modules ouverts dépendent aussi de votre secteur et des droits que vous donnez à chacun.",
    PERSONAL: "Un jeton est un petit morceau de mot : il mesure le texte lu et écrit par l’assistant.",
  },
  questions: {
    title: "Les questions d’argent",
    items: [
      { question: "Puis-je changer d’offre ?", answer: "Oui, depuis votre espace Abonnement, où votre consommation est affichée. Écrivez-nous si vous hésitez." },
      { question: "Que se passe-t-il si j’arrête de payer ?", answer: "Rien n’est prélevé. À l’échéance, l’accès peut se réduire à la consultation et au support, jusqu’à la régularisation." },
      { question: "Mes collaborateurs doivent-ils payer aussi ?", answer: "Non. L’abonnement de l’entreprise couvre le nombre d’utilisateurs indiqué." },
      { question: "Comment payer ?", answer: "En ligne avec MaishaPay, quand cette option est ouverte, ou par un règlement que l’équipe DTSC contrôle. L’abonnement commence une fois le paiement confirmé." },
    ],
    terms: "Lire les conditions de paiement",
  },
  project: {
    title: "Un projet de conseil a son propre prix",
    text: "Audit, formation, site ou application sur mesure : nous vous écrivons un montant après un premier échange.",
    action: "Demander un prix",
    subscription: "Déjà client ? Ouvrir mon abonnement",
  },
};

const en: typeof fr = {
  metadata: {
    title: "DTSC Platform pricing: monthly prices and limits",
    description: "Monthly prices in US dollars, number of users, storage and documents of each DTSC Platform plan. No automatic payment.",
  },
  title: "The price is written down before you start.",
  lead: "You pay by the month, in US dollars. Nothing is charged automatically: you renew when you decide to.",
  choose: "Type of account",
  audiences: { ORGANIZATION: "For a company", PERSONAL: "Just for me" },
  free: "Free",
  perMonth: "per month",
  units: { gigabytes: "GB", megabytes: "MB" },
  limits: {
    users: "Users",
    storage: "Storage",
    calls: "Calls per month",
    minutes: "minutes",
    documents: "Documents",
    sources: "Documents read by the assistant",
    support: "Support",
    messages: "Questions to the assistant",
    perDay: "per day",
    text: "Text volume of the assistant",
    tokens: "tokens per day",
  },
  support: { standard: "Standard", priority: "Priority", dedicated: "Dedicated" },
  includes: "What you can do",
  assistant: "The assistant",
  choosePlan: "Choose this plan",
  createAccount: "Create an account",
  notes: {
    ORGANIZATION: "Open modules also depend on your industry and on the access you give to each person.",
    PERSONAL: "A token is a small piece of a word: it measures the text the assistant reads and writes.",
  },
  questions: {
    title: "Questions about money",
    items: [
      { question: "Can I change plans?", answer: "Yes, from your Subscription area, where your usage is shown. Write to us if you are unsure." },
      { question: "What happens if I stop paying?", answer: "Nothing is charged. At the end of the period, access may be reduced to reading and support until the situation is settled." },
      { question: "Do my staff have to pay as well?", answer: "No. The company subscription covers the number of users shown." },
      { question: "How can I pay?", answer: "Online with MaishaPay, when this option is open, or through a payment checked by the DTSC team. The subscription starts once the payment is confirmed." },
    ],
    terms: "Read the payment terms",
  },
  project: {
    title: "A consulting project has its own price",
    text: "Audit, training, website or custom application: we send you a written amount after a first conversation.",
    action: "Ask for a price",
    subscription: "Already a client? Open my subscription",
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
