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
