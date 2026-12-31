"use client";

import { professionalErpDate, professionalErpEnumLabel, professionalErpT, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { StatusBadge } from "@/components/workspace/status-badge";
import { ASSET_INCIDENT_TYPES, ASSET_RETIRE_REASONS, ASSET_RETIRED, CLOSED_WITH_ASSET } from "@/lib/enterprise/projects-assets/asset-rules";

type Coded = { id: string; code: string; name: string };
type Department = { id: string; labelFr: string; labelEn?: string | null };
export type AssetLookups = {
  employees: Array<{ id: string; employeeNumber: string; displayName: string }>;
  members: Array<{ id: string; label: string; positionTitle: string | null }>;
  departments: Department[]; sites: Coded[];
  locations: Array<Coded & { warehouse: { siteId: string | null } }>;
  suppliers: Array<{ id: string; legalName: string; displayName: string | null }>;
  assetCategories: Coded[];
  purchases: Array<{ id: string; reference: string; title: string; supplierId: string | null; currency: string }>;
  canReadProcurement: boolean;
};
export const NO_ASSET_LOOKUPS: AssetLookups = { employees: [], members: [], departments: [], sites: [], locations: [], suppliers: [], assetCategories: [], purchases: [], canReadProcurement: false };

export type AssetRow = {
  id: string; code: string; name: string; serialNumber: string | null; status: string; condition: string; indicativeValue: string | number | null; currency: string | null; revision: number;
  category: Coded | null; site: Coded | null; openIncidents: number; maintenanceLate: boolean; nextMaintenance: { id: string; title: string; status: string; dueAt: string | null } | null;
  holder: { name: string | null; department: Department | null; expectedReturnAt: string | null; late: boolean; gone: boolean } | null;
};
export type Assignment = {
  id: string; employeeId: string | null; employee: { id: string; displayName: string } | null; department: Department | null; assignedAt: string; expectedReturnAt: string | null; returnedAt: string | null;
  initialCondition: string; returnCondition: string | null; status: string; notes: string | null; revision: number; late: boolean; gone: boolean;
};
export type Work = {
  id: string; reference: string; maintenanceType: string; title: string; description: string | null; status: string; priority: string; responsibleUserId: string | null; responsibleName: string | null;
  supplierId: string | null; supplierName: string | null; supplierHidden?: boolean; plannedAt: string | null; dueAt: string | null; startedAt: string | null; completedAt: string | null; cancellationReason: string | null;
  indicativeCost: string | number | null; currency: string | null; notes: string | null; revision: number; late: boolean; canEdit: boolean; actions: Array<"START" | "COMPLETE" | "CANCEL">;
  incident?: { id: string; title: string; status: string } | null;
};
export type Incident = {
  id: string; reference: string; incidentType: string; title: string; description: string; severity: string; status: string; occurredAt: string | null; reportedAt: string; resolvedAt: string | null; resolution: string | null;
  reporterName: string | null; responsibleUserId: string | null; responsibleName: string | null; repair: { id: string; title: string; status: string } | null; revision: number;
  canEdit: boolean; canResolve: boolean; canReopen: boolean; canRepair: boolean;
};
export type AssetRecord = {
  id: string; code: string; name: string; description: string | null; serialNumber: string | null; status: string; condition: string; indicativeValue: string | number | null; currency: string | null; notes: string | null; revision: number;
  categoryId: string | null; category: Coded | null; siteId: string | null; site: Coded | null; storageLocationId: string | null; storageLocation: Coded | null;
  supplierId: string | null; supplierName: string | null; purchaseId: string | null; purchase: { reference: string; title: string } | null; sourceHidden: boolean;
  acquisitionDate: string | null; warrantyEndsAt: string | null; holder: Assignment | null; accounts: { status: string; profileId: string | null } | null; retired: { at: string; reason: string | null; comment: string | null } | null;
  canEdit: boolean; canReport: boolean; canAssign: boolean; canReturn: boolean; canRetire: boolean; canRestore: boolean;
  assignments: Assignment[]; maintenanceRecords: Work[]; incidents: Incident[];
};
/** A work as the list of all works reads it, with its asset. */
export type ListedWork = Work & { asset: { id: string; code: string; name: string; status: string; condition: string; currency: string | null; site: { name: string } | null } };
/** One work or one issue of an asset: what a form corrects, and what a dialog shows. */
export type AssetItem = { kind: "MAINTENANCE"; item: Work } | { kind: "INCIDENT"; item: Incident };

type Key = Parameters<typeof professionalErpT>[1];
export const assetText = (locale: ProfessionalErpLocale) => (key: Key, values?: Record<string, string | number>) => professionalErpT(locale, key, values);

export const ASSET_STATUSES = ["AVAILABLE", "ASSIGNED", "MAINTENANCE", "OUT_OF_SERVICE", ASSET_RETIRED];
export const WORK_STATUSES = ["PLANNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
export const WORK_TYPES = ["PREVENTIVE", "CORRECTIVE"];
const isOne = <T extends string>(codes: readonly T[], value: string | null): value is T => codes.includes(value as T);
export const incidentTypes = (locale: ProfessionalErpLocale) => ASSET_INCIDENT_TYPES.map((id) => ({ id: id as string, label: professionalErpT(locale, `as.kind.${id}`) }));
export const incidentType = (locale: ProfessionalErpLocale, value: string) => isOne(ASSET_INCIDENT_TYPES, value) ? professionalErpT(locale, `as.kind.${value}`) : value;
export const retireReasons = (locale: ProfessionalErpLocale) => ASSET_RETIRE_REASONS.map((id) => ({ id: id as string, label: professionalErpT(locale, `as.reason.${id}`) }));
export const retireReason = (locale: ProfessionalErpLocale, value: string | null) => isOne(ASSET_RETIRE_REASONS, value) ? professionalErpT(locale, `as.reason.${value}`) : professionalErpT(locale, "as.reason.OTHER");
/** What was closed because its asset left says so in words. */
export const closingWords = (locale: ProfessionalErpLocale, value: string | null) => value === CLOSED_WITH_ASSET ? professionalErpT(locale, "as.closedWithAsset") : value;
export const statusLabel = (locale: ProfessionalErpLocale, status: string) => professionalErpEnumLabel(locale, "assetStatus", status);
export const conditionLabel = (locale: ProfessionalErpLocale, condition: string) => professionalErpEnumLabel(locale, "assetCondition", condition);
export const departmentName = (locale: ProfessionalErpLocale, department: Department) => (locale === "en" && department.labelEn) || department.labelFr;
export const holderName = (locale: ProfessionalErpLocale, holder: { name?: string | null; employee?: { displayName: string } | null; department: Department | null }) => holder.name || holder.employee?.displayName || (holder.department ? departmentName(locale, holder.department) : "");

function tone(status: string) {
  if (["AVAILABLE", "COMPLETED", "RESOLVED"].includes(status)) return "success" as const;
  if (["ASSIGNED", "IN_PROGRESS"].includes(status)) return "info" as const;
  if (["MAINTENANCE", "OPEN"].includes(status)) return "warning" as const;
  if (status === "OUT_OF_SERVICE") return "danger" as const;
  return "neutral" as const;
}

/** Where an asset stands, and what waits on it. */
export function AssetStanding({ asset, locale, inRecord = false }: { asset: { status: string; maintenanceLate: boolean; holder: { late: boolean; gone: boolean } | null }; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = assetText(locale);
  return <RegisterStanding inRecord={inRecord}>
    <StatusBadge tone={tone(asset.status)}>{statusLabel(locale, asset.status)}</StatusBadge>
    {asset.holder?.gone ? <StatusBadge tone="danger">{t("as.holderGone")}</StatusBadge> : asset.holder?.late ? <StatusBadge tone="danger">{t("as.returnLate")}</StatusBadge> : null}
    {asset.maintenanceLate ? <StatusBadge tone="danger">{t("as.maintenanceLate")}</StatusBadge> : null}
  </RegisterStanding>;
}
export function AssetItemStanding({ entry, locale, inRecord = false }: { entry: AssetItem; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = assetText(locale);
  const { item } = entry;
  return <RegisterStanding inRecord={inRecord}>
    <StatusBadge tone={tone(item.status)}>{statusLabel(locale, item.status)}</StatusBadge>
    {entry.kind === "INCIDENT" && item.status === "OPEN" ? <StatusBadge tone={["HIGH", "CRITICAL"].includes(entry.item.severity) ? "danger" : "neutral"}>{professionalErpEnumLabel(locale, "riskLevel", entry.item.severity)}</StatusBadge> : null}
    {entry.kind === "MAINTENANCE" && entry.item.late ? <StatusBadge tone="danger">{t("pj.late")}</StatusBadge>
      : entry.kind === "MAINTENANCE" && entry.item.actions.length && ["HIGH", "CRITICAL"].includes(entry.item.priority) ? <StatusBadge tone="warning">{t("pj.priorityIs", { value: professionalErpEnumLabel(locale, "priority", entry.item.priority) })}</StatusBadge> : null}
  </RegisterStanding>;
}
/** The day a work is expected, or the day it was done. */
export const workDay = (locale: ProfessionalErpLocale, work: Work) => work.completedAt ? professionalErpDate(work.completedAt, locale) : work.dueAt || work.plannedAt ? professionalErpT(locale, "pj.dueOn", { date: professionalErpDate((work.dueAt || work.plannedAt)!, locale) }) : professionalErpT(locale, "projects.noDueDate");
