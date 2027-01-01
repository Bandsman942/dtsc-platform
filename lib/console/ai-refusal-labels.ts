/** What a refusal code means for DTSC, and where to act. */
const REFUSALS: Record<string, [string, string]> = {
  PROVIDER_TERMS: ["Refusé par les conditions du fournisseur du modèle.", "Refused under the terms of the model provider."],
  REGION: ["Refusé pour le pays ou la région.", "Refused for the country or region."],
  ACCOUNT_RULE: ["Refusé par une règle de notre compte chez le fournisseur.", "Refused by a rule of our account at the provider."],
  KEY_BUDGET: ["Plafond de dépense atteint.", "Spending limit reached."],
  ACCOUNT_CREDIT: ["Crédit du compte épuisé.", "Account credit used up."],
  KEY: ["Clé refusée par le fournisseur.", "Key refused by the provider."],
  AUTHENTICATION_FAILED: ["Accès refusé par le fournisseur.", "Access refused by the provider."],
  CONTENT: ["Demande refusée pour son contenu.", "Request refused for its content."],
  CONTENT_REJECTED: ["Demande refusée pour son contenu.", "Request refused for its content."],
  MODEL_ACCESS_DENIED: ["Refusé par le fournisseur, sans motif précis.", "Refused by the provider, without a precise reason."],
  MODEL_UNAVAILABLE: ["Modèle introuvable chez le fournisseur.", "Model not found at the provider."],
  RATE_LIMITED: ["Trop de demandes en même temps.", "Too many requests at once."],
  STREAM_INTERRUPTED: ["Réponse interrompue avant la fin.", "Answer interrupted before the end."],
  CANCELLED: ["Annulé par la personne.", "Cancelled by the person."],
  CLIENT_DISCONNECTED: ["La personne a quitté la page.", "The person left the page."],
  TIMEOUT: ["Réponse trop lente.", "Answer too slow."],
  SERVICE: ["Service de lecture des documents indisponible.", "Document reading service unavailable."],
  SENSITIVE: ["Document sensible, non envoyé.", "Sensitive document, not sent."],
  DOCUMENT: ["Document illisible ou incomplet.", "Unreadable or incomplete document."],
  INTERNAL: ["Erreur interne pendant la préparation.", "Internal error during the preparation."],
};
const OTHER_FAILURE: [string, string] = ["Erreur du fournisseur.", "Provider error."];

export function refusalLabel(code: string, locale: "fr" | "en") {
  return (Object.hasOwn(REFUSALS, code) ? REFUSALS[code] : OTHER_FAILURE)[locale === "en" ? 1 : 0];
}

/** Why an action was refused to the AI. The families of codes come from lib/ai/tools. */
const TOOL_REFUSALS: ReadonlyArray<readonly [RegExp, readonly [string, string]]> = [
  [/^CONFIRMATION_|_CONFIRMATION_/, ["La personne n’a pas confirmé à temps.", "The person did not confirm in time."]],
  [/SENSITIVE|SECRET|PUBLIC_DATA_ONLY/, ["Donnée sensible, non envoyée.", "Sensitive data, not sent."]],
  [/^(PLAN|MODULE|SECTOR)_NOT_ALLOWED$/, ["Non compris dans l’offre ou l’activité de l’entreprise.", "Not included in the offer or the activity of the company."]],
  [/BUDGET_REACHED|MAX_TOOL_CALLS|TOO_LARGE/, ["Limite de la tâche atteinte.", "Limit of the task reached."]],
  [/READ_DISABLED|NOT_REGISTERED|NOT_SUPPORTED|NOT_AVAILABLE/, ["Outil suspendu ou non disponible.", "Tool suspended or not available."]],
  [/DENIED|REVOKED|NOT_ALLOWED|FORBIDDEN|CONTEXT_REQUIRED/, ["La personne n’a pas ce droit.", "The person does not have this right."]],
];

export function toolRefusalLabel(code: string, locale: "fr" | "en") {
  return (TOOL_REFUSALS.find(([pattern]) => pattern.test(code))?.[1] ?? ["Demande incomplète ou non reconnue.", "Incomplete or unrecognised request."])[locale === "en" ? 1 : 0];
}
