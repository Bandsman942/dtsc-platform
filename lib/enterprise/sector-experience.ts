// Pure presentation contract. This does not grant or revoke ERP access.
type Copy = { fr: string; en: string };
const labels: Readonly<Record<string, Copy>> = {
  CRM_CUSTOMERS: { fr: "Tiers & partenaires", en: "Parties & partners" },
  CATALOG: { fr: "Catalogue des biens & prestations", en: "Goods & services catalogue" },
  CONTRACTS: { fr: "Contrats & conventions", en: "Contracts & agreements" },
  PROJECTS_SERVICES: { fr: "Programmes & projets", en: "Programs & projects" },
  SITES_WAREHOUSES: { fr: "Sites, antennes & entrepôts", en: "Sites, branches & warehouses" },
  ASSETS_MAINTENANCE: { fr: "Patrimoine & maintenance", en: "Assets & maintenance" },
  FINANCE_BUDGETS: { fr: "Budgets & dépenses", en: "Budgets & expenses" },
  FINANCE_RECEIVABLES: { fr: "Créances & facturation", en: "Receivables & invoicing" },
  REPORTS: { fr: "Rapports & redevabilité", en: "Reports & accountability" },
  AI_ASSISTANT: { fr: "Assistant IA de l’organisation", en: "Organization AI assistant" },
  SETTINGS: { fr: "Paramètres de l’organisation", en: "Organization settings" },
};
const healthLabels: Readonly<Record<string, Copy>> = {
  CRM_CUSTOMERS: { fr: "Tiers & payeurs", en: "Parties & payers" },
  CATALOG: { fr: "Biens & prestations", en: "Goods & services" },
  SITES_WAREHOUSES: { fr: "Sites & dépôts", en: "Sites & stores" },
  ASSETS_MAINTENANCE: { fr: "Équipements & maintenance", en: "Equipment & maintenance" },
  FINANCE_RECEIVABLES: { fr: "Créances & facturation ERP", en: "Receivables & ERP invoicing" },
  REPORTS: { fr: "Rapports de gestion", en: "Management reports" },
};
const pharmacyLabels: Readonly<Record<string, Copy>> = {
  CRM_CUSTOMERS: { fr: "Clients & partenaires", en: "Customers & partners" },
  CATALOG: { fr: "Catalogue ERP", en: "ERP catalogue" },
  SITES_WAREHOUSES: { fr: "Sites & dépôts", en: "Sites & stores" },
  FINANCE_RECEIVABLES: { fr: "Créances & facturation ERP", en: "Receivables & ERP invoicing" },
};
export function sectorModuleLabel(sectorCode: string | null, code: string, locale: string | null | undefined, fallback: string): string {
  const dictionary = sectorCode === "NGO_ASBL" ? labels : sectorCode === "HEALTH_CARE" ? healthLabels : sectorCode === "PHARMACY" ? pharmacyLabels : null;
  const copy = dictionary && Object.prototype.hasOwnProperty.call(dictionary, code) ? dictionary[code] : undefined;
  return copy ? (locale === "en" ? copy.en : copy.fr) : fallback;
}
export function sectorGroupLabel(sectorCode: string | null, group: string, locale: string | null | undefined, fallback: string): string {
  if (sectorCode === "NGO_ASBL" && group === "COMMERCIAL") return locale === "en" ? "Parties & commercial activities" : "Tiers & activités commerciales";
  if (sectorCode === "HEALTH_CARE" && group === "SECTOR_HEALTH") return locale === "en" ? "Hospital care" : "Gestion hospitalière";
  if (sectorCode === "PHARMACY" && group === "SECTOR_PHARMACY") return locale === "en" ? "Pharmacy operations" : "Gestion pharmaceutique";
  return fallback;
}
export type NgoNavigationPreferences = { commercialActivities: boolean; memberBenefits: boolean };
export const NGO_ORGANIZATION_SUBTYPES = ["GENERAL_NONPROFIT","HUMANITARIAN","DEVELOPMENT","HEALTH","FOUNDATION","PROFESSIONAL_ASSOCIATION","FAITH_BASED_CHARITY"] as const;
export type NgoOrganizationSubtype = typeof NGO_ORGANIZATION_SUBTYPES[number];
export type NgoOrganizationProfile = { subtype: NgoOrganizationSubtype; hasEmployees: boolean; managesStock: boolean; hasMultipleSites: boolean };
// These are declared operating needs, not a module provisioning or permission contract.
export function readNgoOrganizationProfile(settings: unknown): NgoOrganizationProfile | null {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;
  const experience = (settings as Record<string, unknown>).ngoExperience;
  if (!experience || typeof experience !== "object" || Array.isArray(experience)) return null;
  const profile = (experience as Record<string, unknown>).profile;
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) return null;
  const p = profile as Record<string, unknown>;
  const subtype = NGO_ORGANIZATION_SUBTYPES.find(value => value === p.subtype);
  if (!subtype || typeof p.hasEmployees !== "boolean" || typeof p.managesStock !== "boolean" || typeof p.hasMultipleSites !== "boolean") return null;
  return {subtype,hasEmployees:p.hasEmployees,managesStock:p.managesStock,hasMultipleSites:p.hasMultipleSites};
}
export function readNgoNavigationPreferences(settings: unknown): NgoNavigationPreferences | null {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;
  const profile = (settings as Record<string, unknown>).ngoExperience;
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) return null;
  const p = profile as Record<string, unknown>;
  if (typeof p.commercialActivities !== "boolean" || typeof p.memberBenefits !== "boolean") return null;
  return { commercialActivities: p.commercialActivities, memberBenefits: p.memberBenefits };
}
// Default policy is a navigation preference, not an authorization rule.
// Until onboarding persists an explicit profile, retain all authorized destinations.
export function sectorNavigationVisible(sectorCode: string | null, code: string, settings: unknown): boolean {
  if (sectorCode !== "NGO_ASBL") return true;
  const p = readNgoNavigationPreferences(settings);
  if (!p) return true;
  if (p.commercialActivities === false && (code === "CRM_PIPELINE" || code === "SALES_QUOTES_ORDERS")) return false;
  if (p.memberBenefits === false && code === "RELATIONSHIP_BENEFITS") return false;
  return true;
}
export const NONPROFIT_PROJECT_TYPES = ["NONPROFIT_SOCIAL", "NONPROFIT_HUMANITARIAN", "NONPROFIT_DEVELOPMENT"] as const;
export function isNonprofitProjectType(type: string): boolean {
  return NONPROFIT_PROJECT_TYPES.some(code => code === type);
}
export function projectPartyRoles(nonprofit: boolean): string[] {
  return nonprofit ? ["CUSTOMER", "PROSPECT", "DONOR", "PARTNER"] : ["CUSTOMER", "PROSPECT"];
}

export const NGO_AGREEMENT_TYPES = ["NGO_GRANT_AGREEMENT", "NGO_DONATION_AGREEMENT", "NGO_PARTNERSHIP_AGREEMENT"] as const;
export function isNgoAgreementType(type: string): boolean {
  return NGO_AGREEMENT_TYPES.some(code => code === type.trim().toUpperCase());
}
export function ngoAgreementRequiresDonor(type: string): boolean {
  return type.trim().toUpperCase() !== "NGO_PARTNERSHIP_AGREEMENT";
}
