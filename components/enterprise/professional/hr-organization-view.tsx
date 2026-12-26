"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { ErpDesign2RegisterSection } from "@/components/enterprise/professional/erp-design2-register";
import { hrName, hrText, type HrEmployeeChoice, type HrLookups } from "@/components/enterprise/professional/hr-parts";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import type { EnterpriseDepartmentItem, EnterpriseMemberItem, EnterpriseModuleItem, EnterprisePositionItem } from "@/lib/enterprise/enterprise-admin-types";
import { getEnterpriseModuleDefinition, normalizeEnterpriseModuleCode } from "@/lib/enterprise/module-registry";

// Heavy governance editors load only when an authorized administrator opens them.
const EnterpriseAdministrationDepartmentsPanel = dynamic(
  () => import("@/components/enterprise/enterprise-administration-panels-base").then((entry) => entry.EnterpriseAdministrationDepartmentsPanel),
  { ssr: false },
);
const EnterprisePositionsGuidedPanel = dynamic(
  () => import("@/components/enterprise/enterprise-positions-guided-panel").then((entry) => entry.EnterprisePositionsGuidedPanel),
  { ssr: false },
);

type OrganizationAdminData = { departments: EnterpriseDepartmentItem[]; positions: EnterprisePositionItem[]; modules: EnterpriseModuleItem[]; members: EnterpriseMemberItem[] };
const SUMMARY = "flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden";

/** Who works where, then the departments and positions for those who may change them. */
export function HrOrganizationView({ organizationId, lookups, loading, onOpen, onChanged }: { organizationId: string; lookups: HrLookups; loading: boolean; onOpen: (employeeId: string) => void; onChanged: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const [managing, setManaging] = useState(false);
  const [organizationAdmin, setOrganizationAdmin] = useState<OrganizationAdminData | null>(null);
  const [organizationError, setOrganizationError] = useState("");
  const [organizationRefresh, setOrganizationRefresh] = useState(0);

  // Governance CRUD stays behind the canonical administration permission and endpoints.
  useEffect(() => {
    if (!managing || !lookups.canManageOrganization) return;
    let active = true;
    setOrganizationError("");
    void professionalRequest<OrganizationAdminData>(`/api/enterprise/${organizationId}/administration`)
      .then((data) => { if (active) setOrganizationAdmin(data); })
      .catch((issue) => { if (active) setOrganizationError(issue instanceof Error ? issue.message : hrText(locale)("hr.org.loadFailed")); });
    return () => { active = false; };
  }, [managing, lookups.canManageOrganization, organizationId, organizationRefresh, locale]);

  const organizationModules = useMemo(() => (organizationAdmin?.modules || []).map((entry) => {
    const canonicalCode = normalizeEnterpriseModuleCode(entry.moduleCode);
    const definition = getEnterpriseModuleDefinition(canonicalCode);
    const implemented = definition?.implementationStatus === "ACTIVE" || definition?.implementationStatus === "BETA";
    return { ...entry, canonicalCode, registryKnown: Boolean(definition), implementationStatus: definition?.implementationStatus || "HIDDEN", routeKind: definition?.routeKind || "HIDDEN", isEnabled: entry.isEnabled && implemented };
  }), [organizationAdmin?.modules]);
  function refreshOrganization() { setOrganizationRefresh((value) => value + 1); onChanged(); }

  const grouped = useMemo(() => {
    const groups = new Map<string, HrEmployeeChoice[]>();
    const known = new Set(lookups.departments.map((department) => department.id));
    for (const employee of lookups.employees) { const id = employee.departmentId && known.has(employee.departmentId) ? employee.departmentId : ""; groups.set(id, [...(groups.get(id) || []), employee]); }
    // In the order of the departments; those without one come last, to be placed.
    return [...lookups.departments.map((department) => department.id), ""].filter((id) => groups.has(id)).map((id) => [id, groups.get(id) || []] as const);
  }, [lookups.departments, lookups.employees]);

  return <>
    <ErpDesign2RegisterSection id="hr-organization" hideHeading title={t("hr.orgTab")}>
      {loading ? <ProfessionalLoading /> : !grouped.length ? <EmptyState compact title={t("hr.nobody")} description={t("hr.nobodyHelp")} /> : <div className="grid min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
        {grouped.map(([departmentId, employees]) => <details key={departmentId || "none"} open={grouped.length <= 4 || undefined} className="group min-w-0 py-1">
          <summary className={SUMMARY}><ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" /><h3 className="min-w-0 flex-1 break-words text-body font-semibold">{departmentId ? hrName(lookups.departments.find((item) => item.id === departmentId), locale) : t("hr.noDepartment")}</h3><span className="shrink-0 text-meta tabular-nums text-dtsc-muted">{t(employees.length === 1 ? "hr.org.onePerson" : "hr.org.people", { count: employees.length })}</span></summary>
          <BusinessList className="border-b-0" ariaLabel={departmentId ? hrName(lookups.departments.find((item) => item.id === departmentId), locale) : t("hr.noDepartment")}>{employees.map((employee) => <BusinessListItem key={employee.id} className="!py-2 pl-6" title={employee.displayName}
            meta={hrName(lookups.positions.find((item) => item.id === employee.positionId), locale, t("people.positionToComplete"))} onOpen={() => onOpen(employee.id)} openLabel={t("identity.openEmployee", { name: employee.displayName })} />)}</BusinessList>
        </details>)}
      </div>}
    </ErpDesign2RegisterSection>
    {lookups.canManageOrganization ? <details className="group/manage min-w-0" onToggle={(event) => { if (event.target === event.currentTarget) setManaging(event.currentTarget.open); }}>
      <summary className={SUMMARY}><ChevronRight className="size-4 shrink-0 transition-transform group-open/manage:rotate-90" aria-hidden="true" /><span className="min-w-0 flex-1 break-words text-body font-semibold">{t("hr.org.manage")}</span></summary>
      <p className="mt-1 text-meta text-dtsc-muted">{t("hr.org.manageHelp")}</p>
      {organizationError ? <ProfessionalError message={organizationError} notify={false} /> : !organizationAdmin ? <ProfessionalLoading rows={2} /> : <div className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
        <EnterpriseAdministrationDepartmentsPanel organizationId={organizationId} departments={organizationAdmin.departments} members={organizationAdmin.members} locale={locale} onSaved={refreshOrganization} />
        <EnterprisePositionsGuidedPanel organizationId={organizationId} departments={organizationAdmin.departments} positions={organizationAdmin.positions} modules={organizationModules} locale={locale} allowPermissionsEdit={false} reloadOnSave={false} onSaved={refreshOrganization} />
      </div>}
    </details> : <p className="text-meta text-dtsc-muted">{t("hr.org.readOnly")}</p>}
  </>;
}
