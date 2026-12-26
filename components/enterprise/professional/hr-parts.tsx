"use client";

import { canonicalContractType, professionalErpDate, professionalErpEnumLabel, professionalErpT, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { StatusBadge } from "@/components/workspace/status-badge";
import { employmentContractDeadline } from "@/lib/enterprise/hr-payroll/employment-life";

export type HrLookupItem = { id: string; labelFr?: string; labelEn?: string | null; name?: string; code?: string; positionCode?: string; departmentId?: string | null; employeeNumber?: string; displayName?: string };
export type HrEmployeeChoice = { id: string; employeeNumber: string; displayName: string; departmentId: string | null; positionId: string | null; siteId: string | null; organizationMemberId?: string | null };
export type HrMember = { id: string; membershipId: string; label: string; email: string; role: string; positionCode: string | null; positionTitle: string | null };
export type HrApprover = { userId: string; name: string | null; email: string; positionTitle: string | null; role: string };
export type HrLookups = {
  members: HrMember[]; employees: HrEmployeeChoice[]; departments: HrLookupItem[]; positions: HrLookupItem[]; sites: HrLookupItem[]; approvers: HrApprover[]; currencies: string[];
  canManageOrganization: boolean; canWrite: boolean; canAdminister: boolean; canInvite: boolean;
};
export const NO_LOOKUPS: HrLookups = { members: [], employees: [], departments: [], positions: [], sites: [], approvers: [], currencies: [], canManageOrganization: false, canWrite: false, canAdminister: false, canInvite: false };

export type HrContract = {
  id: string; reference: string; employeeId: string; contractType: string; status: string; revision: number; versionNumber: number;
  startDate: string; endDate: string | null; endedAt: string | null; endReason: string | null; probationEndDate: string | null;
  jobTitle: string | null; departmentId: string | null; siteId: string | null;
  baseCompensation: string | number | null; compensationCurrency: string; payFrequency: string; standardHoursPerWeek: string | number | null; terms: string | null;
  approverUserId: string | null; refusal: { reason: string | null; at: string | null } | null; archivedAt: string | null;
  canEdit: boolean; canDecide: boolean; canEnd: boolean; canArchive: boolean; canRestore: boolean; canViewHistory: boolean;
  employee: { id: string; employeeNumber: string; displayName: string; employmentStatus: string };
};

type Keyed = (key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => string;
export const hrText = (locale: ProfessionalErpLocale): Keyed => (key, values) => professionalErpT(locale, key, values);

export function hrName(item: HrLookupItem | undefined, locale: ProfessionalErpLocale, fallback = "") {
  if (!item) return fallback;
  return (locale === "en" ? item.labelEn || item.labelFr : item.labelFr || item.labelEn) || item.name || item.displayName || item.code || fallback;
}

/** A day the company writes, compared with today where the screen is read. */
export const isAhead = (day: string | null | undefined, now = new Date()) => {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return Boolean(day) && String(day).slice(0, 10) > today;
};

export const contractTypeLabel = (contractType: string | null | undefined, locale: ProfessionalErpLocale) => professionalErpEnumLabel(locale, "employmentContractType", canonicalContractType(contractType));
export function contractPeriod(contract: Pick<HrContract, "startDate" | "endDate" | "endedAt">, locale: ProfessionalErpLocale) {
  const end = contract.endedAt || contract.endDate;
  return end
    ? professionalErpT(locale, "contracts.fromTo", { start: professionalErpDate(contract.startDate, locale), end: professionalErpDate(end, locale) })
    : professionalErpT(locale, "contracts.since", { start: professionalErpDate(contract.startDate, locale) });
}

/** Near its last day, or after it: the same rule in both lists and in both records. */
export function DeadlineBadge({ contract, locale, person = false }: { contract: { status: string; endDate: string | null }; locale: ProfessionalErpLocale; /** Beside the state of a person, it says what ends. */ person?: boolean }) {
  const deadline = employmentContractDeadline(contract);
  return deadline ? <StatusBadge tone={deadline === "OVER" ? "danger" : "warning"}>{professionalErpT(locale, person ? deadline === "OVER" ? "hr.contractEndOver" : "hr.contractEndSoon" : deadline === "OVER" ? "contracts.endOver" : "contracts.endSoon")}</StatusBadge> : null;
}

/** Where a contract stands. Its amount is in the record: a list is read by whoever stands behind the screen. */
export function ContractStanding({ contract, locale, inRecord = false }: { contract: HrContract; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = hrText(locale);
  if (contract.archivedAt) return <RegisterStanding inRecord={inRecord}><StatusBadge>{t("hr.archived")}</StatusBadge></RegisterStanding>;
  return <RegisterStanding inRecord={inRecord}>
    {contract.canDecide ? <StatusBadge tone="warning">{t("contracts.decisionRequired")}</StatusBadge>
      : <StatusBadge tone={contract.status === "ACTIVE" ? "success" : contract.status === "PENDING_APPROVAL" ? "warning" : "neutral"}>{professionalErpEnumLabel(locale, "employmentContractStatus", contract.status)}</StatusBadge>}
    {contract.status === "DRAFT" && contract.refusal ? <StatusBadge tone="danger">{t("hr.toCorrect")}</StatusBadge> : null}
    {contract.status === "ACTIVE" && isAhead(contract.startDate) ? <StatusBadge tone="info">{t("hr.startsOn", { date: professionalErpDate(contract.startDate, locale) })}</StatusBadge> : null}
    {contract.status === "ENDED" && isAhead(contract.endedAt) ? <StatusBadge tone="info">{t("hr.inForceUntil", { date: professionalErpDate(contract.endedAt, locale) })}</StatusBadge> : null}
    <DeadlineBadge contract={contract} locale={locale} />
  </RegisterStanding>;
}
