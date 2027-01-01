type Locale = "fr" | "en";
type Words = readonly [string, string];

/** The codes of the AI in words. A code that has no word here is shown as it is: a model name is a name. */
const WORDS: Record<string, Words> = {
  OPENAI: ["OpenAI", "OpenAI"], OPENROUTER: ["OpenRouter", "OpenRouter"], GEMINI: ["Google Gemini", "Google Gemini"], GOOGLE: ["Google", "Google"], ANTHROPIC: ["Anthropic", "Anthropic"], MISTRAL: ["Mistral", "Mistral"], DEEPSEEK: ["DeepSeek", "DeepSeek"],
  ACTIVE: ["En service", "In service"], DISABLED: ["Désactivé", "Off"], DEPRECATED: ["Bientôt retiré", "Leaving soon"], BETA: ["En essai", "In trial"], PLANNED: ["Prévu", "Planned"], CERTIFIED: ["Vérifié", "Checked"], SUSPENDED: ["Suspendu", "Suspended"],
  FAST: ["Rapide", "Fast"], BALANCED: ["Équilibré", "Balanced"], REASONING: ["Réflexion", "Reasoning"], DEEP: ["Approfondi", "Deep"], CODE: ["Code", "Code"], VISION: ["Images", "Images"], LONG_CONTEXT: ["Longs documents", "Long documents"], ECONOMY: ["Économique", "Economy"],
  TOOLS: ["Outils", "Tools"], PREMIUM: ["Haut de gamme", "Premium"],
  PERSONAL: ["Comptes personnels", "Personal accounts"], ORGANIZATION: ["Entreprises", "Companies"], BOTH: ["Tous", "Everyone"],
  GLOBAL: ["Tous les comptes", "Every account"], DTSC_INTERNAL: ["Équipe DTSC", "DTSC team"], ENTERPRISE: ["Entreprises", "Companies"], SECTOR: ["Un secteur", "One sector"], MODULE: ["Un module", "One module"], USER: ["Chaque personne", "Each person"], PUBLIC: ["Sources publiques", "Public sources"],
  DTSC_GENERAL: ["Assistant des comptes", "Account assistant"], ENTERPRISE_GENERAL: ["Assistant des entreprises", "Company assistant"], PHARMACY_ASSISTANT: ["Assistant Pharmacie", "Pharmacy assistant"], HEALTH_ASSISTANT: ["Assistant Santé", "Health assistant"], SHOP_ASSISTANT: ["Assistant Commerce", "Retail assistant"],
  GLOBAL_SAFE_TOOLS: ["Outils sans risque", "Safe tools"], ENTERPRISE_SAFE_TOOLS: ["Outils de l’entreprise", "Company tools"], PHARMACY_READ_ONLY: ["Lecture seule", "Read only"], SHOP_READ_ONLY: ["Lecture seule", "Read only"], HEALTH_NO_MUTATION: ["Aucune modification", "No change"],
  USER_SCOPED_RAG: ["Documents de la personne", "The person’s documents"], ENTERPRISE_RAG: ["Documents de l’entreprise", "Company documents"], ENTERPRISE_RAG_PHARMACY: ["Documents de la pharmacie", "Pharmacy documents"], ENTERPRISE_RAG_HEALTH: ["Documents de santé", "Health documents"], ENTERPRISE_RAG_SHOP: ["Documents du commerce", "Retail documents"],
  STANDARD_INTERNAL: ["Données ordinaires", "Ordinary data"], ENTERPRISE_INTERNAL: ["Données de l’entreprise", "Company data"], ENTERPRISE_RESTRICTED: ["Données à accès limité", "Restricted data"], HEALTH_SENSITIVE: ["Données de santé", "Health data"],
  maxSteps: ["Étapes", "Steps"], maxToolCalls: ["Appels d’outils", "Tool calls"], maxTokens: ["Tokens", "Tokens"], maxEstimatedCost: ["Coût, en USD", "Cost, in USD"], maxDurationMs: ["Durée, en secondes", "Duration, in seconds"],
  STARTER: ["Starter", "Starter"], BUSINESS: ["Business", "Business"],
};

export const aiWord = (code: string, locale: Locale) => WORDS[code]?.[locale === "en" ? 1 : 0] ?? code;
