"use client";

import { useAppLocale } from "@/components/i18n/locale-provider";
import { translateProfessionalErp, type ProfessionalErpKey as BaseProfessionalErpKey } from "@/lib/i18n";

export type ProfessionalErpLocale = "fr" | "en";
type ProfessionalErpSupplementKey =
  | "common.loadFailed"
  | "common.loading"
  | "common.page"
  | "common.previous"
  | "common.next"
  | "hr.schedule.weekly"
  | "hr.schedule.date"
  | "hr.source.manual"
  | "hr.source.import"
  | "hr.source.system"
  | "hr.source.label"
  | "hr.filter.status"
  | "hr.filter.search"
  | "hr.filter.from"
  | "hr.filter.to"
  | "hr.filter.archive"
  | "hr.filter.archived"
  | "hr.filter.current"
  | "common.submitting"
  | "common.saving"
  | "inventory.rejectionReasonRequired"
  | "inventory.tabAdjustments"
  | "inventory.adjustmentSection"
  | "inventory.adjustmentsAria"
  | "inventory.adjustmentActions"
  | "inventory.noAdjustment"
  | "inventory.noAdjustmentDescription"
  | "inventory.reviewApprove"
  | "inventory.reviewReject"
  | "inventory.decisionReviewDescription"
  | "inventory.transferKind"
  | "inventory.countKind"
  | "inventory.adjustmentKind"
  | "inventory.rejectionReason"
  | "inventory.decisionComment"
  | "inventory.batchRegister"
  | "inventory.batchAllStatuses"
  | "inventory.batchAvailable"
  | "inventory.batchBlocked"
  | "inventory.batchQuarantined"
  | "inventory.batchRecalled"
  | "inventory.batchExpired"
  | "inventory.batchExpiring"
  | "inventory.batchMetricScope"
  | "inventory.batchExpiryDateFilter"
  | "inventory.batchExpiryFrom"
  | "inventory.batchExpiryTo"
  | "inventory.batchExpiryHelp"
  | "inventory.batchExpiryApply"
  | "inventory.batchExpiryClear"
  | "inventory.batchExpiryActive"
  | "inventory.batchPanes"
  | "inventory.batchPane"
  | "inventory.rulesPane"
  | "inventory.batchIsolated"
  | "inventory.batchUndated"
  | "inventory.batchDisposal"
  | "inventory.batchExpiringSoon"
  | "inventory.batchDateOrder"
  | "inventory.batchActions"
  | "inventory.batchOpenTrace"
  | "inventory.ruleMinimum"
  | "inventory.ruleReorder"
  | "inventory.ruleLots"
  | "inventory.ruleExpiry"
  | "inventory.ruleNone"
  | "inventory.ruleActions"
  | "inventory.ruleEdit";
type ProfessionalErpAliasKey =
  | "assets.plannedAt"
  | "assets.dueAt"
  | "assets.occurredAt";
export type ProfessionalErpKey = BaseProfessionalErpKey | ProfessionalErpSupplementKey | ProfessionalErpAliasKey;

export function useProfessionalErpLocale(): ProfessionalErpLocale {
  const locale = useAppLocale();
  return locale === "en" ? "en" : "fr";
}

const approvalMessages = {
  fr: {
    SELF_APPROVAL_FORBIDDEN: "Vous ne pouvez pas vous choisir comme approbateur. Sélectionnez une autre personne autorisée.",
    APPROVER_NOT_MEMBER: "Cette personne n’est pas un membre actif de cette entreprise et ne peut pas être choisie comme approbateur.",
    APPROVER_PERMISSION_DENIED: "Cette personne n’a pas le droit d’approuver dans ce module. Choisissez un approbateur autorisé.",
    APPROVER_ELIGIBILITY_CHECK_FAILED: "Impossible de vérifier les droits de cet approbateur. Réessayez avant d’envoyer la demande.",
  },
  en: {
    SELF_APPROVAL_FORBIDDEN: "You cannot select yourself as approver. Choose another authorized person.",
    APPROVER_NOT_MEMBER: "This person is not an active member of this organization and cannot be selected as approver.",
    APPROVER_PERMISSION_DENIED: "This person does not have approval rights in this module. Choose an authorized approver.",
    APPROVER_ELIGIBILITY_CHECK_FAILED: "The approver’s permissions could not be verified. Try again before submitting the request.",
  },
} as const;

const professionalSupplements: Record<ProfessionalErpLocale, Record<ProfessionalErpSupplementKey, string>> = {
  fr: {
    "common.loadFailed": "Impossible de charger les données.",
    "common.loading": "Chargement…",
    "common.page": "Page {{current}} sur {{total}}",
    "common.previous": "Précédent",
    "common.next": "Suivant",
    "hr.schedule.weekly": "Hebdomadaire",
    "hr.schedule.date": "Date précise",
    "hr.source.manual": "Saisie manuelle",
    "hr.source.import": "Import",
    "hr.source.system": "Système",
    "hr.source.label": "Origine",
    "hr.filter.status": "Statut",
    "hr.filter.search": "Recherche",
    "hr.filter.from": "Du",
    "hr.filter.to": "Au",
    "hr.filter.archive": "Registre",
    "hr.filter.archived": "Archives",
    "hr.filter.current": "Contrats courants",
    "common.submitting": "Envoi…",
    "common.saving": "Enregistrement…",
    "inventory.rejectionReasonRequired": "Un motif est obligatoire pour rejeter l’opération.",
    "inventory.tabAdjustments": "Ajustements",
    "inventory.adjustmentSection": "Ajustements de stock contrôlés",
    "inventory.adjustmentsAria": "Ajustements de stock",
    "inventory.adjustmentActions": "Actions de l’ajustement",
    "inventory.noAdjustment": "Aucun ajustement",
    "inventory.noAdjustmentDescription": "Les ajustements de stock contrôlés apparaîtront ici.",
    "inventory.reviewApprove": "Revoir et approuver",
    "inventory.reviewReject": "Revoir et rejeter",
    "inventory.decisionReviewDescription": "Vérifiez l’opération avant d’enregistrer votre décision indépendante.",
    "inventory.transferKind": "Transfert de stock",
    "inventory.countKind": "Inventaire",
    "inventory.adjustmentKind": "Ajustement de stock",
    "inventory.rejectionReason": "Motif du rejet",
    "inventory.decisionComment": "Commentaire de décision",
    "inventory.batchRegister": "Registre des lots",
    "inventory.batchAllStatuses": "Tous les statuts",
    "inventory.batchAvailable": "Disponible",
    "inventory.batchBlocked": "Bloqué",
    "inventory.batchQuarantined": "En quarantaine",
    "inventory.batchRecalled": "Rappelé",
    "inventory.batchExpired": "Périmé",
    "inventory.batchExpiring": "Péremption proche",
    "inventory.batchMetricScope": "Les alertes de lots couvrent les dépôts, la recherche et les dates de péremption appliquées. Les catégories peuvent se chevaucher. Les destructions à attester couvrent uniquement le périmètre dépôt.",
    "inventory.batchExpiryDateFilter": "Dates de péremption",
    "inventory.batchExpiryFrom": "À partir du",
    "inventory.batchExpiryTo": "Jusqu’au",
    "inventory.batchExpiryHelp": "Pour une date précise, sélectionnez le même jour dans les deux champs. Une borne seule est possible. Les lots sans date sont exclus lorsque ce filtre est actif.",
    "inventory.batchExpiryApply": "Appliquer",
    "inventory.batchExpiryClear": "Toutes les dates",
    "inventory.batchExpiryActive": "Péremptions filtrées",
    "inventory.batchPanes": "Lots et règles",
    "inventory.batchPane": "Lots",
    "inventory.rulesPane": "Règles par article",
    "inventory.batchIsolated": "Isolés",
    "inventory.batchUndated": "Sans date",
    "inventory.batchDisposal": "Destructions à attester",
    "inventory.batchExpiringSoon": "Sous 30 jours",
    "inventory.batchDateOrder": "La date de fin précède la date de début.",
    "inventory.batchActions": "Actions du lot {{number}}",
    "inventory.batchOpenTrace": "Voir les mouvements de {{name}}, lot {{number}}",
    "inventory.ruleMinimum": "Seuil {{value}}",
    "inventory.ruleReorder": "réapprovisionnement {{value}}",
    "inventory.ruleLots": "suivi par lot",
    "inventory.ruleExpiry": "péremption obligatoire",
    "inventory.ruleNone": "Aucune règle",
    "inventory.ruleActions": "Actions pour {{name}}",
    "inventory.ruleEdit": "Modifier les règles de {{name}}",
  },
  en: {
    "common.loadFailed": "Unable to load data.",
    "common.loading": "Loading…",
    "common.page": "Page {{current}} of {{total}}",
    "common.previous": "Previous",
    "common.next": "Next",
    "hr.schedule.weekly": "Weekly",
    "hr.schedule.date": "Specific date",
    "hr.source.manual": "Manual entry",
    "hr.source.import": "Import",
    "hr.source.system": "System",
    "hr.source.label": "Source",
    "hr.filter.status": "Status",
    "hr.filter.search": "Search",
    "hr.filter.from": "From",
    "hr.filter.to": "Through",
    "hr.filter.archive": "Register",
    "hr.filter.archived": "Archived records",
    "hr.filter.current": "Current contracts",
    "common.submitting": "Submitting…",
    "common.saving": "Saving…",
    "inventory.rejectionReasonRequired": "A rejection reason is required.",
    "inventory.tabAdjustments": "Adjustments",
    "inventory.adjustmentSection": "Controlled stock adjustments",
    "inventory.adjustmentsAria": "Stock adjustments",
    "inventory.adjustmentActions": "Adjustment actions",
    "inventory.noAdjustment": "No adjustment",
    "inventory.noAdjustmentDescription": "Controlled stock adjustments will appear here.",
    "inventory.reviewApprove": "Review and approve",
    "inventory.reviewReject": "Review and reject",
    "inventory.decisionReviewDescription": "Check the operation before recording your independent decision.",
    "inventory.transferKind": "Stock transfer",
    "inventory.countKind": "Inventory count",
    "inventory.adjustmentKind": "Stock adjustment",
    "inventory.rejectionReason": "Rejection reason",
    "inventory.decisionComment": "Decision comment",
    "inventory.batchRegister": "Batch register",
    "inventory.batchAllStatuses": "All statuses",
    "inventory.batchAvailable": "Available",
    "inventory.batchBlocked": "Blocked",
    "inventory.batchQuarantined": "Quarantined",
    "inventory.batchRecalled": "Recalled",
    "inventory.batchExpired": "Expired",
    "inventory.batchExpiring": "Expires soon",
    "inventory.batchMetricScope": "Batch alerts cover the selected warehouses, search and applied expiry dates. Categories may overlap. Pending disposals cover the warehouse scope only.",
    "inventory.batchExpiryDateFilter": "Expiry dates",
    "inventory.batchExpiryFrom": "From",
    "inventory.batchExpiryTo": "Through",
    "inventory.batchExpiryHelp": "For an exact date, select the same day in both fields. Either bound can be used alone. Undated batches are excluded while this filter is active.",
    "inventory.batchExpiryApply": "Apply",
    "inventory.batchExpiryClear": "All dates",
    "inventory.batchExpiryActive": "Expiry dates filtered",
    "inventory.batchPanes": "Batches and rules",
    "inventory.batchPane": "Batches",
    "inventory.rulesPane": "Item rules",
    "inventory.batchIsolated": "Isolated",
    "inventory.batchUndated": "No expiry date",
    "inventory.batchDisposal": "Disposals to attest",
    "inventory.batchExpiringSoon": "Within 30 days",
    "inventory.batchDateOrder": "The end date is before the start date.",
    "inventory.batchActions": "Actions for batch {{number}}",
    "inventory.batchOpenTrace": "View the movements of {{name}}, batch {{number}}",
    "inventory.ruleMinimum": "Threshold {{value}}",
    "inventory.ruleReorder": "reorder {{value}}",
    "inventory.ruleLots": "batch tracking",
    "inventory.ruleExpiry": "expiry date required",
    "inventory.ruleNone": "No rule",
    "inventory.ruleActions": "Actions for {{name}}",
    "inventory.ruleEdit": "Edit the rules of {{name}}",
  },
};

const professionalAliases: Record<ProfessionalErpAliasKey, BaseProfessionalErpKey> = {
  "assets.plannedAt": "assets.plannedDate",
  "assets.dueAt": "assets.dueDate",
  "assets.occurredAt": "assets.incidentDate",
};

const siteTypeSupplements = {
  fr: {
    ESTABLISHMENT: "Établissement",
    CENTER: "Centre",
    DEPOT: "Dépôt",
    FIELD_SITE: "Site terrain",
  },
  en: {
    ESTABLISHMENT: "Establishment",
    CENTER: "Center",
    DEPOT: "Depot",
    FIELD_SITE: "Field site",
  },
} as const;

const projectStatusSupplements = {
  fr: {
    APPROVED: "Approuvé",
    RESOLVED: "Résolu",
  },
  en: {
    APPROVED: "Approved",
    RESOLVED: "Resolved",
  },
} as const;

export type ProfessionalErpApprovalMessageCode = keyof typeof approvalMessages.fr;

export function professionalErpApprovalMessage(locale: ProfessionalErpLocale, code: string | null | undefined) {
  const key = code as ProfessionalErpApprovalMessageCode;
  return approvalMessages[locale][key] || approvalMessages[locale].APPROVER_ELIGIBILITY_CHECK_FAILED;
}

export function professionalErpT(locale: ProfessionalErpLocale, key: ProfessionalErpKey, values?: Record<string, string | number>) {
  const alias = professionalAliases[key as ProfessionalErpAliasKey];
  let text = alias
    ? translateProfessionalErp(locale, alias)
    : key in professionalSupplements[locale]
      ? professionalSupplements[locale][key as ProfessionalErpSupplementKey]
      : translateProfessionalErp(locale, key as BaseProfessionalErpKey);
  if (!values) return text;
  for (const [name, value] of Object.entries(values)) text = text.replaceAll(`{{${name}}}`, String(value));
  return text;
}

export function professionalErpEnumLabel(
  locale: ProfessionalErpLocale,
  group:
    | "role"
    | "identityStatus"
    | "partyType"
    | "status"
    | "opportunityStage"
    | "leadStatus"
    | "source"
    | "contractType"
    | "approvalStatus"
    | "renewalMode"
    | "itemType"
    | "priceType"
    | "unitCategory"
    | "inventoryStatus"
    | "countType"
    | "adjustmentType"
    | "siteStatus"
    | "siteType"
    | "warehouseType"
    | "locationType"
    | "projectStatus"
    | "projectType"
    | "projectRole"
    | "riskLevel"
    | "priority"
    | "assetStatus"
    | "assetCondition"
    | "maintenanceType"
    | "employmentContractStatus"
    | "employmentContractType"
    | "payFrequency"
    | "employmentStatus"
    | "employmentType"
    | "timeStatus"
    | "leaveType"
    | "payrollStatus",
  value: string,
) {
  if (group === "siteType") {
    const supplemented = siteTypeSupplements[locale][value as keyof typeof siteTypeSupplements.fr];
    if (supplemented) return supplemented;
  }
  if (group === "projectStatus") {
    const supplemented = projectStatusSupplements[locale][value as keyof typeof projectStatusSupplements.fr];
    if (supplemented) return supplemented;
  }
  if (group === "inventoryStatus" && value === "IN_TRANSIT") return locale === "fr" ? "En cours de transfert" : "In transit";
  const key = `${group}.${value}` as BaseProfessionalErpKey;
  const localized = translateProfessionalErp(locale, key);
  return localized || professionalErpT(locale, "common.valueToReview");
}

export function canonicalContractType(value: string | null | undefined): string {
  if (!value) return "EMPLOYMENT";
  switch (value) {
    case "EMPLOYEE": return "EMPLOYMENT";
    case "CONTRACTOR": return "CONSULTING";
    case "INTERN": return "INTERNSHIP";
    case "TEMPORARY": return "FIXED_TERM";
    default: return value;
  }
}

export function professionalHrCodeLabel(locale: ProfessionalErpLocale, group: "scheduleType" | "attendanceSource", value: string) {
  if (!value) return "";
  if (group === "scheduleType") {
    if (value === "WEEKLY") return professionalErpT(locale, "hr.schedule.weekly");
    if (value === "DATE") return professionalErpT(locale, "hr.schedule.date");
  } else {
    if (value === "MANUAL") return professionalErpT(locale, "hr.source.manual");
    if (value === "IMPORT") return professionalErpT(locale, "hr.source.import");
    if (value === "SYSTEM") return professionalErpT(locale, "hr.source.system");
  }
  return professionalErpT(locale, "common.valueToReview");
}

export function professionalErpMoney(value: string | number | null | undefined, currency: string | null | undefined, locale: ProfessionalErpLocale) {
  if (value === null || value === undefined || value === "") return professionalErpT(locale, "common.amountToDefine");
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return professionalErpT(locale, "common.amountToDefine");
  try {
    return new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { style: "currency", currency: currency || "USD", maximumFractionDigits: 2 }).format(numeric);
  } catch {
    return `${numeric.toFixed(2)} ${currency || "USD"}`;
  }
}

export function professionalErpNumber(value: string | number | null | undefined, locale: ProfessionalErpLocale, maximumFractionDigits = 3) {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) return "0";
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { maximumFractionDigits }).format(numeric);
}

export function professionalErpDate(value: string | null | undefined, locale: ProfessionalErpLocale) {
  if (!value) return professionalErpT(locale, "common.notScheduled");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return professionalErpT(locale, "common.notScheduled");
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "fr-FR", { dateStyle: "medium" }).format(date);
}

export function professionalErpDateTime(value: string | null | undefined, locale: ProfessionalErpLocale) {
  if (!value) return professionalErpT(locale, "common.notScheduled");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return professionalErpT(locale, "common.notScheduled");
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
