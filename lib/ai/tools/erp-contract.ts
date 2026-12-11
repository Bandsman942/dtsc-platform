import { MEETING_SOURCE_LINK_PATTERN, meetingIdFromCoordinationLink } from "@/lib/standard-work-coordination/deep-links";
import { z } from "zod";
import type { AiToolDefinition } from "@/lib/ai/tool-registry";
import { assistantCodesForErpModule } from "@/lib/ai/tools/erp-assistant-policy";
import { isCivilDate } from "@/lib/enterprise/retail/civil-date";

// Each trace is an independent monetary meaning, never an additive sales channel.
export const RETAIL_AI_TRACE_METRICS = ["posSales", "invoices", "financeCollections", "postedSalesRevenue", "mobileMoneyCommission", "telcoMargin"] as const;
export type RetailAiTraceMetric = typeof RETAIL_AI_TRACE_METRICS[number];

export const ERP_AI_READ_SPECS = [
  { code: "ERP_TASKS_READ", moduleCode: "TASKS_OPERATIONS", label: "Tâches & opérations", description: "Lire les tâches et opérations récentes autorisées de l’entreprise." },
  { code: "ERP_REQUESTS_READ", moduleCode: "INTERNAL_REQUESTS", label: "Demandes internes", description: "Lire les demandes internes récentes et leurs statuts." },
  { code: "ERP_APPROVALS_READ", moduleCode: "VALIDATIONS", label: "Validations", description: "Lire les validations et décisions récentes autorisées." },
  { code: "ERP_MEETINGS_READ", moduleCode: "MEETINGS", label: "Réunions", description: "Lire les réunions récentes, les comptes rendus publiés et les prochaines réunions autorisées avec ordre du jour et état agrégé des invitations. Aide à préparer une réunion et suivre les tâches liées autorisées par le module Tâches, avec leur état et échéance ; un résultat partiel ou non autorisé ne prouve pas l’absence de tâches. Pour une réunion précise, utiliser search (titre littéral, hors période glissante) ou meetingLink (lien interne exact retourné par une recherche précédente ou fourni par l’utilisateur, jamais inventé), sans les combiner ; includeWrittenExchanges uniquement sur demande explicite de synthèse des commentaires opérationnels, jamais le chat général, ni les notes privées. Si plusieurs résultats, demander de choisir le lien exact. includeLinkedDocuments uniquement sur demande explicite : métadonnées autorisées et liens vers Documents, jamais contenu de fichier ni chemin de stockage ; liste non exhaustive. Pour une réunion unique, lire aussi les demandes et validations liées seulement si les droits de leurs modules et objets le permettent ; une liste partielle ne prouve pas l’absence de validation. Les suggestions de compte rendu et décisions ne sont pas des décisions adoptées. Aucune modification de données." },
  { code: "ERP_WORKFLOWS_READ", moduleCode: "WORKFLOWS", label: "Workflows", description: "Lire les workflows actifs et leurs exécutions récentes." },
  { code: "ERP_PROCUREMENT_READ", moduleCode: "SUPPLIERS_PURCHASES", label: "Fournisseurs & achats", description: "Lire les fournisseurs et achats autorisés, avec montants, devises et statuts utiles." },
  { code: "ERP_DOCUMENTS_READ", moduleCode: "DOCUMENTS", label: "Documents", description: "Lire les métadonnées métier des documents autorisés, sans exposer les chemins de stockage." },
  { code: "ERP_REPORTS_READ", moduleCode: "REPORTS", label: "Rapports", description: "Lire les rapports d’entreprise autorisés et leurs statuts de publication." },
  { code: "ERP_CUSTOMERS_READ", moduleCode: "CRM_CUSTOMERS", label: "Tiers & clients", description: "Lire les tiers, clients, prospects et rôles métier autorisés." },
  { code: "ERP_CATALOG_READ", moduleCode: "CATALOG", label: "Catalogue", description: "Lire les produits et services, prix indicatifs et statuts du catalogue autorisé." },
  { code: "ERP_SITES_READ", moduleCode: "SITES_WAREHOUSES", label: "Sites & entrepôts", description: "Lire les sites et entrepôts autorisés de l’entreprise." },
  { code: "ERP_CRM_PIPELINE_READ", moduleCode: "CRM_PIPELINE", label: "CRM & pipeline", description: "Lire les opportunités commerciales autorisées, avec estimations par devise/statut et filtres currencyCode et from/to (date de mise à jour dans le fuseau entreprise) ou periodDays." },
  { code: "ERP_SALES_READ", moduleCode: "SALES_QUOTES_ORDERS", label: "Devis & commandes", description: "Lire les devis et commandes autorisés, séparés par type, devise et statut ; filtres currencyCode et from/to (date de création dans le fuseau entreprise) ou periodDays. Ne pas assimiler à du chiffre d’affaires." },
  { code: "ERP_CONTRACTS_READ", moduleCode: "CONTRACTS", label: "Contrats", description: "Lire les contrats autorisés, échéances, montants indicatifs et statuts." },
  { code: "ERP_INVENTORY_READ", moduleCode: "INVENTORY_LOGISTICS", label: "Stock & logistique", description: "Lire les niveaux de stock, disponibilités, seuils et mouvements autorisés." },
  { code: "ERP_HR_READ", moduleCode: "HUMAN_RESOURCES", label: "Ressources humaines", description: "Lire les informations professionnelles RH autorisées et les indicateurs d’effectif." },
  { code: "ERP_HR_AGGREGATES_READ", moduleCode: "HUMAN_RESOURCES", label: "Indicateurs RH agrégés", description: "Lire uniquement les effectifs actifs et la couverture contractuelle agrégée actuelle. Administrateurs RH entreprise seulement, aucune personne ni salaire, aucun filtre, petites cellules masquées (null, jamais zéro)." },
  { code: "ERP_TIME_ATTENDANCE_READ", moduleCode: "TIME_ATTENDANCE", label: "Temps, présences & congés", description: "Lire les présences, feuilles de temps et congés autorisés." },
  { code: "ERP_PAYROLL_READ", moduleCode: "PAYROLL_OPERATIONS", label: "Paie opérationnelle", description: "Lire les runs de paie autorisés, effectifs, montants et statuts." },
  { code: "ERP_PROJECTS_READ", moduleCode: "PROJECTS_SERVICES", label: "Projets & services", description: "Lire les projets autorisés, progression, budgets indicatifs et risques." },
  { code: "ERP_DELIVERABLES_READ", moduleCode: "TIME_DELIVERABLES", label: "Temps & livrables", description: "Lire les livrables projet et feuilles de temps liées autorisés." },
  { code: "ERP_ASSETS_READ", moduleCode: "ASSETS_MAINTENANCE", label: "Actifs & maintenance", description: "Lire les actifs, valeurs indicatives, maintenance et incidents autorisés." },
  { code: "ERP_RETAIL_POS_READ", moduleCode: "RETAIL_POS", label: "Point de vente", description: "Lire les ventes comptoir classiques et agrégats par boutique et devise. Filtres facultatifs siteId, currencyCode et from/to (dates civiles ensemble ou période glissante periodDays)." },
  { code: "ERP_RETAIL_FINANCIAL_TRACE_READ", moduleCode: "RETAIL_POS", label: "Traçabilité financière Retail", description: "Lire un indicateur financier canonique à la fois : posSales (ventes classiques), invoices (factures Retail émises nettes des avoirs), financeCollections (encaissements affectés), postedSalesRevenue (ventes comptabilisées), mobileMoneyCommission ou telcoMargin. Réservé aux administrateurs entreprise disposant des droits du module source. Filtres siteId, currencyCode et from/to ou periodDays. Ne jamais additionner ces métriques ni les présenter comme un chiffre d’affaires consolidé." },
  { code: "ERP_MOBILE_MONEY_READ", moduleCode: "MOBILE_MONEY_AGENCY", label: "Agence Mobile Money", description: "Lire les transactions Mobile Money autorisées, montants, frais et commissions séparés par devise et type d’opération ; filtres siteId, currencyCode et from/to ou periodDays. Le principal n’est pas un chiffre d’affaires." },
  { code: "ERP_TELCO_READ", moduleCode: "TELCO_TOPUPS", label: "Télécom & forfaits", description: "Lire les transactions Télécom autorisées avec ventes, coûts et marges ; filtres siteId (boutique du compte de paiement), currencyCode et from/to ou periodDays." },
  { code: "ERP_RETAIL_CLOSE_READ", moduleCode: "RETAIL_DAILY_CLOSE", label: "Clôture magasin", description: "Lire les clôtures magasin autorisées, statuts et écarts validés (manquants et excédents séparés par devise/type de compte). Filtres siteId, currencyCode et from/to (dates du registre UTC) ou periodDays. Les soldes de clôture ne sont pas des flux." },
  { code: "ERP_GAMING_PERFORMANCE_READ", moduleCode: "GAMING_DASHBOARD", label: "Performance Gaming", description: "Lire une synthèse factuelle de la performance Gaming autorisée : occupation, sessions, réservations, tournois, maintenance et facturation séparée par devise quand les permissions associées l’autorisent." },
] as const;

export type ErpAiReadToolCode = (typeof ERP_AI_READ_SPECS)[number]["code"];

const inputSchema = z.object({
  periodDays: z.number().int().min(1).max(366).optional(),
  limit: z.number().int().min(1).max(25).optional(),
}).strict();

const meetingReadInputSchema = inputSchema.extend({
  search: z.string().trim().min(3).max(160).optional(),
  meetingLink: z.string().max(200).refine(value => Boolean(meetingIdFromCoordinationLink(value)), "Invalid canonical meeting link.").optional(),
  includeWrittenExchanges: z.boolean().optional(),
  includeLinkedDocuments: z.boolean().optional(),
}).refine(value => !(value.search && value.meetingLink), "Choose a title or an exact meeting link, not both.")
  .refine(value => !(value.includeWrittenExchanges || value.includeLinkedDocuments) || Boolean(value.search || value.meetingLink), "Written exchanges require an explicit meeting search or link; linked documents require the same context.");
const hrAggregateInputSchema = z.object({}).strict();
const analyticsInputSchema = inputSchema.extend({
  currencyCode: z.string().regex(/^[A-Z]{3}$/).optional(),
  from: z.string().refine(isCivilDate).optional(),
  to: z.string().refine(isCivilDate).optional(),
});

function validAnalyticsWindow({ from, to, periodDays }: { from?: string; to?: string; periodDays?: number }) {
  if (!from && !to) return true;
  if (!from || !to || periodDays !== undefined || from > to || to === "9999-12-31") return false;
  return Date.parse(to) - Date.parse(from) <= 365 * 86_400_000;
}

const analyticsWindowError = "Specify both civil dates, with a maximum of 366 days, or use periodDays.";
const commercialReadInputSchema = analyticsInputSchema.refine(validAnalyticsWindow, analyticsWindowError);
const retailAnalyticsInputSchema = analyticsInputSchema.extend({
  siteId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
});
const posReadInputSchema = retailAnalyticsInputSchema.refine(validAnalyticsWindow, analyticsWindowError);
const retailTraceReadInputSchema = retailAnalyticsInputSchema.extend({
  metric: z.enum(RETAIL_AI_TRACE_METRICS),
}).refine(validAnalyticsWindow, analyticsWindowError);

function isRetailAnalytics(code: ErpAiReadToolCode) {
  return code === "ERP_RETAIL_POS_READ" || code === "ERP_MOBILE_MONEY_READ" || code === "ERP_TELCO_READ" || code === "ERP_RETAIL_CLOSE_READ";
}

function isCommercialAnalytics(code: ErpAiReadToolCode) {
  return code === "ERP_CRM_PIPELINE_READ" || code === "ERP_SALES_READ";
}

const outputSchema = z.object({
  toolName: z.string().min(1),
  label: z.string().min(1),
  status: z.string().min(1),
  summary: z.string(),
  asOf: z.string().min(1),
  data: z.record(z.string(), z.unknown()),
});

const INPUT_JSON_SCHEMA = {
  type: "object",
  properties: {
    periodDays: { type: "integer", minimum: 1, maximum: 366 },
    limit: { type: "integer", minimum: 1, maximum: 25 },
  },
  additionalProperties: false,
} as const;

const MEETING_INPUT_JSON_SCHEMA = { ...INPUT_JSON_SCHEMA, properties: { ...INPUT_JSON_SCHEMA.properties, search: { type: "string", minLength: 3, maxLength: 160, description: "Literal meeting title, across the authorized register. Narrow to one result before requesting written exchanges." }, meetingLink: { type: "string", pattern: MEETING_SOURCE_LINK_PATTERN.source, maxLength: 200, description: "Exact canonical relative link from an authorized source; mutually exclusive with search." }, includeWrittenExchanges: { type: "boolean", description: "Explicitly request written operational comments for a single matching meeting; requires search or meetingLink. No group chat or personal notes." }, includeLinkedDocuments: { type: "boolean", description: "Explicitly request authorized linked document metadata only, never file contents. Requires search or meetingLink; results are not exhaustive." } } } as const;

const ANALYTICS_INPUT_JSON_SCHEMA = {
  ...INPUT_JSON_SCHEMA,
  properties: {
    ...INPUT_JSON_SCHEMA.properties,
    currencyCode: { type: "string", pattern: "^[A-Z]{3}$" },
    from: { type: "string", description: "First business day in YYYY-MM-DD format. Supply to as well." },
    to: { type: "string", description: "Last business day in YYYY-MM-DD format. Supply from as well." },
  },
} as const;

const POS_INPUT_JSON_SCHEMA = {
  ...ANALYTICS_INPUT_JSON_SCHEMA,
  properties: {
    ...ANALYTICS_INPUT_JSON_SCHEMA.properties,
    siteId: { type: "string", minLength: 1, maxLength: 128 },
  },
} as const;

const RETAIL_TRACE_INPUT_JSON_SCHEMA = {
  ...POS_INPUT_JSON_SCHEMA,
  properties: { ...POS_INPUT_JSON_SCHEMA.properties, metric: { type: "string", enum: [...RETAIL_AI_TRACE_METRICS] } },
  required: ["metric"],
} as const;

const OUTPUT_JSON_SCHEMA = { type: "object" } as const;

export const ERP_AI_TOOL_INPUT_SCHEMAS = Object.fromEntries(
  ERP_AI_READ_SPECS.map((spec) => [spec.code, spec.code === "ERP_MEETINGS_READ" ? meetingReadInputSchema : spec.code === "ERP_HR_AGGREGATES_READ" ? hrAggregateInputSchema : spec.code === "ERP_RETAIL_FINANCIAL_TRACE_READ" ? retailTraceReadInputSchema : isRetailAnalytics(spec.code) ? posReadInputSchema : isCommercialAnalytics(spec.code) ? commercialReadInputSchema : inputSchema]),
) as Record<ErpAiReadToolCode, typeof inputSchema | typeof posReadInputSchema | typeof commercialReadInputSchema | typeof retailTraceReadInputSchema | typeof hrAggregateInputSchema | typeof meetingReadInputSchema>;

export const ERP_AI_TOOL_OUTPUT_SCHEMAS = Object.fromEntries(
  ERP_AI_READ_SPECS.map((spec) => [spec.code, outputSchema]),
) as Record<ErpAiReadToolCode, typeof outputSchema>;

export const ERP_AI_TOOL_DESCRIPTIONS = Object.fromEntries(
  ERP_AI_READ_SPECS.map((spec) => [spec.code, spec.description]),
) as Record<ErpAiReadToolCode, string>;

export const ERP_AI_TOOL_DEFINITIONS: AiToolDefinition[] = ERP_AI_READ_SPECS.map((spec) => ({
  code: spec.code,
  labelKey: `ai.tools.erp.${spec.moduleCode.toLowerCase()}.label`,
  descriptionKey: spec.description,
  inputSchema: spec.code === "ERP_MEETINGS_READ" ? MEETING_INPUT_JSON_SCHEMA : spec.code === "ERP_HR_AGGREGATES_READ" ? { type: "object", properties: {}, additionalProperties: false } : spec.code === "ERP_RETAIL_FINANCIAL_TRACE_READ" ? RETAIL_TRACE_INPUT_JSON_SCHEMA : isRetailAnalytics(spec.code) ? POS_INPUT_JSON_SCHEMA : isCommercialAnalytics(spec.code) ? ANALYTICS_INPUT_JSON_SCHEMA : INPUT_JSON_SCHEMA,
  outputSchema: OUTPUT_JSON_SCHEMA,
  contexts: ["ORGANIZATION"],
  requiredModuleCodes: [spec.moduleCode],
  requiredPermissions: ["ENTERPRISE_AI.TOOLS.READ"],
  minimumPlan: "BUSINESS",
  allowedAssistantCodes: assistantCodesForErpModule(spec.moduleCode),
  mode: "READ",
  requiresConfirmation: false,
  idempotent: false,
  auditLevel: "SENSITIVE",
}));

export function getErpAiReadSpec(code: string) {
  return ERP_AI_READ_SPECS.find((spec) => spec.code === code) || null;
}
