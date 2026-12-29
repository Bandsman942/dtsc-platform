/**
 * Narrow, explicit intentions for the standard text chat.
 * The standard /api/chat/v2 stream does not offer tool calls to the model.
 * Only unambiguous public time and web/news requests enter the audited
 * read-only Tool Gateway. General messages keep the existing LLM workflow.
 *
 * All tool arguments are generated on the server, not accepted as arbitrary
 * provider output. These patterns deliberately avoid broad keyword matching.
 */
export type PublicChatMcpIntent = {
  toolCode: "MCP_TIME_GET_CURRENT_TIME" | "MCP_BRAVE_SEARCH_WEB" | "MCP_BRAVE_SEARCH_NEWS";
  args: Record<string, unknown>;
};

const zones: Array<{ pattern: RegExp; zone: string }> = [
  { pattern: /^Kinshasa$/i, zone: "Africa/Kinshasa" },
  { pattern: /^Lubumbashi$/i, zone: "Africa/Lubumbashi" },
  { pattern: /^Paris$/i, zone: "Europe/Paris" },
  { pattern: /^(?:Londres|London)$/i, zone: "Europe/London" },
  { pattern: /^Tokyo$/i, zone: "Asia/Tokyo" },
  { pattern: /^New\s+York$/i, zone: "America/New_York" },
  { pattern: /^UTC$/i, zone: "UTC" },
];

// Match the complete current-time question, not isolated words such as
// "heure" and "maintenant". A location must be one complete known alias;
// a comparison, unknown city, conversion or extra instruction is not Time.
const timeQuestion = /^(?:quelles?\s+(?:date\s+et\s+)?heure\s+est[-\s]il|il\s+est\s+quelle\s+heure|quelle\s+est\s+l['’]heure(?:\s+actuelle)?|(?:donne|dis|indique)(?:-moi)?\s+l['’]heure(?:\s+actuelle)?|what\s+time\s+is\s+it|what\s+is\s+the\s+(?:current\s+)?(?:date\s+and\s+)?time|what['’]s\s+the\s+(?:current\s+)?time|(?:tell|show)\s+me\s+the\s+(?:current\s+)?time)(?=\s|[?!.]?$)/iu;
const dateQuestion = /^(?:quelle\s+est\s+la\s+date\s+(?:actuelle|d['’]aujourd['’]hui|aujourd['’]hui)|(?:quelle\s+date|quel\s+jour)\s+sommes-nous\s+aujourd['’]hui|what\s+is\s+(?:the\s+current\s+date|today['’]s\s+date|the\s+date\s+today)|what\s+day\s+is\s+it\s+today)(?=\s|[?!.]?$)/iu;
const nowAtStart = /^(?:maintenant|en\s+ce\s+moment|actuellement|right\s+now|now)(?:\s+|$)/iu;
const nowAtEnd = /(?:^|\s+)(?:maintenant|en\s+ce\s+moment|actuellement|right\s+now|now)$/iu;

function resolveCurrentTime(text: string, prefix: string): PublicChatMcpIntent | null {
  if (text.length > 260) return null;
  const tail = text.slice(prefix.length).trim().replace(/[?!.]$/u, "").trim()
    .replace(nowAtStart, "").replace(nowAtEnd, "").trim();
  // Preserve the existing no-location default; never use it for an explicit
  // but unrecognized location (including "here" or "chez moi").
  const location = /^(?:à|au|aux|in|at)\s+(.+)$/iu.exec(tail);
  if (!tail) return { toolCode: "MCP_TIME_GET_CURRENT_TIME", args: { timezone: "Africa/Kinshasa" } };
  const alias = location?.[1] ?? (/^UTC$/i.test(tail) ? tail : null);
  const specified = alias && zones.find((entry) => entry.pattern.test(alias));
  return specified ? { toolCode: "MCP_TIME_GET_CURRENT_TIME", args: { timezone: specified.zone } } : null;
}

const sensitiveQueryPattern = /(?:[\w.%+-]+@[\w.-]+\.[a-z]{2,}|\b(?:mot de passe|password|num[eé]ro de carte|mon compte bancaire|dossier patient|identifiant personnel)\b|\bsk-[a-z\d_-]{18,}\b)/i;

export function detectPublicChatMcpIntent(content: string): PublicChatMcpIntent | null {
  const text = content.trim();
  if (!text || text.length > 1000 || sensitiveQueryPattern.test(text)) return null;
  if (/(?:sans (?:recherche|chercher|consulter)|ne (?:cherche|recherche|consulte) pas|without (?:searching|browsing)|do not (?:search|browse))/i.test(text)) return null;

  const currentTime = timeQuestion.exec(text) ?? dateQuestion.exec(text);
  if (currentTime) return resolveCurrentTime(text, currentTime[0]);

  // CX1: a bounded country-news request uses canonical public arguments.
  // Refuse an appended suffix rather than letting it fall through to the broader
  // explicit-news parser, since the suffix could contain private information.
  const countryFr = /^(?:quelles?\s+sont\s+les\s+|donne(?:z)?(?:-moi)?\s+les\s+)(?:derni[eè]res?\s+)?actualit[eé]s?\s+(politiques?|[eé]conomiques?|sociales?|sanitaires?)\s+(?:de\s+la|en|du|de)\s+(?:r[eé]publique\s+d[eé]mocratique\s+du\s+congo|rdc)\b/iu.exec(text);
  const countryEn = /^(?:what\s+(?:is|are)\s+the\s+|give\s+me\s+(?:the\s+)?)(?:(?:latest|recent)\s+)?(political|economic|social|health)\s+news\s+(?:in|about|of|from)\s+(?:the\s+)?(?:democratic\s+republic\s+of\s+(?:the\s+)?congo|drc)\b/iu.exec(text);
  const country = countryFr ?? countryEn;
  if (country) {
    if (!/^\s*[?!.]?\s*$/u.test(text.slice(country[0].length))) return null;
    const topic = country[1].toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
    const frTopic = topic.startsWith("politi") ? "politiques" : topic.startsWith("econom") ? "économiques" : topic.startsWith("social") ? "sociales" : "sanitaires";
    return {
      toolCode: "MCP_BRAVE_SEARCH_NEWS",
      args: { query: countryFr ? `actualités ${frTopic} République démocratique du Congo` : `${topic} news Democratic Republic of the Congo`, count: 5 },
    };
  }

  const directNewsQuestion = /^(?:quelles?\s+sont\s+les\s+actualit[eé]s?|what\s+(?:is|are)\s+the\s+news)\s+(?:[\p{L}\p{N}’'-]+\s+){0,4}(?:de|du|des|sur|en|about|in|of)\s+\S/iu.test(text);
  if (directNewsQuestion && privateEnterpriseSearch.test(text)) return null;
  const news = directNewsQuestion || /(?:\bactualit[eé]s?\b|\bnouvelles?\b|\bnews\b)/i.test(text) &&
    /(?:\b(?:derni[eè]res?|r[eé]centes?|aujourd['’]hui|latest|breaking)\b|\b(?:sur|concernant|about|of)\b)/i.test(text);
  const explicitWeb = /\b(?:cherche|recherche|rechercher|chercher|trouve|trouver|search|look\s+up|find)\b.{0,70}\b(?:web|internet|en ligne|online|brave)\b/i.test(text) ||
    /^\s*(?:recherche\s+web|cherche\s+(?:sur\s+)?(?:internet|web)|search\s+(?:the\s+)?web)\b/i.test(text);

  if (!news && !explicitWeb) return null;

  const query = text
    .replace(/^(?:cherche(?:r)?|recherche(?:r)?|trouve(?:r)?|search|look up|find|montre|show)\s*/i, "")
    .replace(/^(?:(?:sur|dans)\s+)?(?:le\s+)?(?:web|internet|brave|en ligne)\s*/i, "")
    .replace(/^(?:(?:les|des|la|the)\s+)?(?:derni[eè]res?|latest|r[eé]centes?)\s*(?:actualit[eé]s?|nouvelles?|news)\s*(?:sur|concernant|about|de|du|des|of)?\s*/i, "")
    .replace(/^[\s:;,.-]+|[\s?!.]+$/g, "")
    .trim();
  if (query.length < 3 || query.length > 400) return null;
  return {
    toolCode: news ? "MCP_BRAVE_SEARCH_NEWS" : "MCP_BRAVE_SEARCH_WEB",
    args: { query, count: 5 },
  };
}

/**
 * Enterprise/sector assistants carry private context by default. Allow a
 * provider-independent Brave call only for an explicit public question that
 * was supplied directly by the signed-in user; never source a query from
 * ERP/RAG/CAG or from the model's proposed arguments.
 *
 * Conservative privacy filter: false negatives are preferable to a tenant
 * identifier, client record or personal data leaving the DTSC boundary.
 */
const privateEnterpriseSearch = /\b(?:notre|mon|ma|mes|nos|our|my)\s+(?:entreprise|organisation|organization|company|client|customer|employ[eé]|employee|patient|facture|invoice|compte|account|rapport|report|stock|projet|project|contrat|contract)\b|\b(?:patient|dossier|medical|m[eé]dical|facture|invoice|salaire|payroll|paie|employ[eé]|collaborateur|client|customer|contrat|contract|confidentiel|confidential|secret|interne|internal|identifiant|personal|personnel)\b|\b\d{6,}\b/i;

export function detectPublicAgentSearchIntent(content: string): PublicChatMcpIntent | null {
  if (content.length > 320 || privateEnterpriseSearch.test(content)) return null;
  const match = detectPublicChatMcpIntent(content);
  return match && (match.toolCode === "MCP_BRAVE_SEARCH_WEB" || match.toolCode === "MCP_BRAVE_SEARCH_NEWS")
    ? match : null;
}
