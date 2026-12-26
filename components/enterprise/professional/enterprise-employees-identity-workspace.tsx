"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Archive } from "lucide-react";
import { EnterpriseIdentityLinkChoice, type EnterpriseIdentityLinkChoiceValue } from "@/components/enterprise/identity-links/identity-link-choice";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { DeadlineBadge, hrName, hrText, type HrLookups } from "@/components/enterprise/professional/hr-parts";
import { professionalErpDate, professionalErpEnumLabel, professionalErpT, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, ProfessionalLoading, ProfessionalSearch, professionalMutation, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { knownTotal, RegisterPager, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { Input } from "@/components/ui/input";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleToolbar } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";

export type HrEmployeeRow = {
  id: string; revision: number; archivedAt: string | null; employeeNumber: string; displayName: string; workEmail: string | null; workPhone: string | null;
  positionId: string | null; departmentId: string | null; hireDate: string; terminationDate: string | null; employmentStatus: string; employmentType: string | null;
  contracts: Array<{ id: string; reference: string; status: string; contractType: string; startDate: string; endDate: string | null }>; _count: { directReports: number };
};

/** Not a status: people who work here and whom no contract in force covers. */
const WITHOUT_CONTRACT = "WITHOUT_CONTRACT";
const QUICK_VIEWS = ["ACTIVE", WITHOUT_CONTRACT, "TERMINATED"];
const VIEW_LABELS: Record<string, Parameters<typeof professionalErpT>[1]> = { ACTIVE: "hr.view.atWork", [WITHOUT_CONTRACT]: "hr.view.withoutContract", TERMINATED: "hr.view.departed" };

/** The people of the company: the list first, each one opened from its line. */
export function EnterpriseEmployeesIdentityWorkspace({ organizationId, organizationName, lookups, refreshKey, onOpen, actionsFor }: {
  organizationId: string; organizationName: string; lookups: HrLookups; refreshKey: number; onOpen: (employeeId: string) => void; actionsFor: (employee: HrEmployeeRow) => BusinessContextAction[];
}) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const [view, setView] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const filters = useMemo(() => ({
    ...(search.trim() ? { search: search.trim() } : {}), ...(departmentId ? { departmentId } : {}), ...(showArchived ? { archived: "true" } : {}),
    ...(view === WITHOUT_CONTRACT ? { scope: view } : view ? { status: view } : {}),
  }) as Record<string, string>, [departmentId, search, showArchived, view]);
  const params = useMemo(() => new URLSearchParams({ page: String(page), pageSize: "25", ...filters }), [filters, page]);
  const endpoint = `/api/enterprise/${organizationId}/employees`;
  const collection = useProfessionalCollection<HrEmployeeRow, { statusTotals?: Record<string, number>; canAdminister?: boolean }>({ endpoint, params, refreshKey });

  const select = (next: string) => { setView(next); setPage(1); };
  const chooseDepartment = (next: string) => { setDepartmentId(next); setPage(1); };
  const showArchive = (next: boolean) => { setShowArchived(next); setView(""); setPage(1); };
  const position = (employee: HrEmployeeRow) => hrName(lookups.positions.find((item) => item.id === employee.positionId), locale, t("people.positionToComplete"));
  const department = (id: string | null) => hrName(lookups.departments.find((item) => item.id === id), locale);
  const state = (employee: HrEmployeeRow) => employee.archivedAt ? t("hr.archived") : professionalErpEnumLabel(locale, "employmentStatus", employee.employmentStatus);
  const filtered = Boolean(search.trim() || view || departmentId || showArchived);
  const title = t("hr.peopleTab");

  const standing = (employee: HrEmployeeRow) => <RegisterStanding>
    <StatusBadge tone={employee.archivedAt ? "neutral" : employee.employmentStatus === "ACTIVE" ? "success" : "neutral"}>{state(employee)}</StatusBadge>
    {employee.employmentStatus === "ACTIVE" && !employee.archivedAt ? employee.contracts[0] ? <DeadlineBadge contract={employee.contracts[0]} locale={locale} person /> : <StatusBadge tone="warning">{t("hr.view.withoutContract")}</StatusBadge> : null}
  </RegisterStanding>;
  // The export carries what the list shows: never what a person earns.
  const columns: FinanceExportColumn[] = [
    { key: "employeeNumber", labelFr: "Matricule", labelEn: "Employee number", get: (row) => String(row.employeeNumber || "") },
    { key: "displayName", labelFr: "Nom", labelEn: "Name", get: (row) => String(row.displayName || "") },
    { key: "position", labelFr: "Poste", labelEn: "Position", get: (row) => hrName(lookups.positions.find((item) => item.id === row.positionId), locale) },
    { key: "department", labelFr: "Département", labelEn: "Department", get: (row) => department(row.departmentId as string | null) },
    { key: "employmentType", labelFr: "Relation", labelEn: "Relationship", get: (row) => row.employmentType ? professionalErpEnumLabel(locale, "employmentType", String(row.employmentType)) : "" },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => state(row as HrEmployeeRow) },
    { key: "hireDate", labelFr: "Entrée", labelEn: "Hired", get: (row) => String(row.hireDate || "").slice(0, 10) },
    { key: "terminationDate", labelFr: "Départ", labelEn: "Left", get: (row) => String(row.terminationDate || "").slice(0, 10) },
    { key: "contract", labelFr: "Contrat actif", labelEn: "Active contract", get: (row) => (row as HrEmployeeRow).contracts?.[0]?.reference || "" },
    { key: "workEmail", labelFr: "E-mail professionnel", labelEn: "Work email", get: (row) => String(row.workEmail || "") },
  ];

  return <>
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} label={t("hr.searchPeople")} placeholder={t("hr.searchPeople")} />}
      controls={<ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={title} subtitleFr="DTSC Platform · Ressources humaines" subtitleEn="DTSC Platform · Human resources" endpoint={endpoint} columns={columns} filters={filters}
        reportFilters={[
          ...(search.trim() ? [{ label: t("common.reportSearch"), value: search.trim() }] : []),
          ...(view ? [{ label: t("hr.filter.status"), value: t(VIEW_LABELS[view]) }] : []),
          ...(departmentId ? [{ label: t("hr.department"), value: department(departmentId) }] : []),
          ...(showArchived ? [{ label: t("hr.filter.archive"), value: t("hr.archives") }] : []),
        ]}
        folded={{
          applied: [
            ...(showArchived ? [{ key: "archived", label: t("hr.archives"), onRemove: () => showArchive(false) }] : []),
            ...(departmentId ? [{ key: "department", label: department(departmentId), onRemove: () => chooseDepartment("") }] : []),
          ],
          resultCount: collection.pagination.total, onReset: () => { showArchive(false); chooseDepartment(""); },
          filters: <Field label={t("hr.department")}><NativeSelect value={departmentId} onChange={chooseDepartment} items={[{ id: "", label: t("hr.allDepartments") }, ...lookups.departments.map((item) => ({ id: item.id, label: hrName(item, locale) }))]} /></Field>,
          quick: showArchived ? undefined : QUICK_VIEWS.map((entry) => { const count = knownTotal(collection, collection.extra.statusTotals?.[entry] ?? 0); return <FilterChip key={entry} active={view === entry} onSelect={() => select(view === entry ? "" : entry)}>{t(VIEW_LABELS[entry])}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
          menu: collection.extra.canAdminister ? [{ key: "archives", label: t(showArchived ? "hr.currentRecords" : "hr.viewArchives"), icon: Archive, onSelect: () => showArchive(!showArchived) }] : [],
        }} />} />
    <ErpDesign2RegisterSection id="hr-people-register" hideHeading title={title}>
      {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading />
        : !collection.items.length ? <EmptyState compact title={filtered ? t("sales.noMatch") : t("hr.nobody")} description={filtered ? t("common.noMatchHelp") : t("hr.nobodyHelp")} />
          : <BusinessList ariaLabel={title}>{collection.items.map((employee) => <BusinessListItem key={employee.id} title={employee.displayName} status={standing(employee)}
            meta={[position(employee), department(employee.departmentId)].filter(Boolean).join(" · ")}
            description={[employee.terminationDate ? t("hr.leftOn", { date: professionalErpDate(employee.terminationDate, locale) }) : "", employee.employeeNumber, employee.workEmail || employee.workPhone].filter(Boolean).join(" · ")}
            onOpen={() => onOpen(employee.id)} openLabel={t("identity.openEmployee", { name: employee.displayName })}
            actions={actionsFor(employee).length ? <ContextActions label={t("hr.personActionsFor", { name: employee.displayName })} actions={actionsFor(employee)} /> : undefined} />)}</BusinessList>}
    </ErpDesign2RegisterSection>
    <RegisterPager page={page} pageCount={collection.error ? 1 : collection.pagination.pageCount} onPage={setPage} />
  </>;
}

type Invitation = { employeeId: string; displayName: string; payload: Record<string, unknown> };

/** A new record. The invitation goes out after it: when it fails, it alone is tried again, and the person is never created twice. */
export function EmployeeCreateDialog({ open, organizationId, organizationName, lookups, onClose, onChanged }: { open: boolean; organizationId: string; organizationName: string; lookups: HrLookups; onClose: () => void; onChanged: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const [membershipId, setMembershipId] = useState("");
  const [identityChoice, setIdentityChoice] = useState<EnterpriseIdentityLinkChoiceValue>("MANUAL_ONLY");
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const linked = useMemo(() => new Set(lookups.employees.map((employee) => employee.organizationMemberId).filter(Boolean)), [lookups.employees]);
  const member = lookups.members.find((item) => item.membershipId === membershipId);
  const [memberFirstName, ...memberLastName] = member && !member.label.includes("@") ? member.label.trim().split(/\s+/) : [""];
  const memberPosition = lookups.positions.find((item) => Boolean(member?.positionCode) && item.positionCode === member?.positionCode);
  const invites = lookups.canInvite && !membershipId && ["INVITE_EXISTING_ACCOUNT", "INVITE_ACCOUNT_CREATION"].includes(identityChoice);
  const close = () => { setError(""); setMembershipId(""); setIdentityChoice("MANUAL_ONLY"); setInvitation(null); onClose(); };
  const invite = (request: Invitation) => professionalMutation(`/api/enterprise/${organizationId}/identity-link-invitations`, request.payload);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) || "").trim();
    const email = text("workEmail");
    if (invites && !email) { setError(t("identity.exactEmailRequired")); return; }
    const selectedPosition = lookups.positions.find((position) => position.id === text("positionId"));
    let pending: Invitation | null = null;
    void save(async () => {
      const result = await professionalMutation(`/api/enterprise/${organizationId}/employees`, {
        organizationMemberId: membershipId || null, firstName: text("firstName"), lastName: text("lastName"), workEmail: email || null, workPhone: text("workPhone") || null,
        positionId: selectedPosition?.id || null, positionCode: selectedPosition?.positionCode || null, departmentId: text("departmentId") || null, managerEmployeeId: text("managerEmployeeId") || null, siteId: text("siteId") || null,
        hireDate: text("hireDate"), employmentType: text("employmentType") || null,
        baseCompensation: text("baseCompensation") || null, compensationCurrency: text("baseCompensation") ? text("compensationCurrency") || null : null,
      });
      const employee = result.employee as { id: string; displayName: string } | undefined;
      if (!invites || !employee) return;
      const request: Invitation = { employeeId: employee.id, displayName: employee.displayName, payload: {
        email, displayName: employee.displayName, employeeId: employee.id, relationType: text("employmentType") === "CONTRACTOR" ? "COLLABORATOR" : "EMPLOYEE", roleCode: selectedPosition?.positionCode || null,
        // Kept with the consent it asks for: its words are the ones the person agreed to.
        purpose: `Permettre à cette personne d’accéder aux services professionnels autorisés par ${organizationName}, sans synchroniser silencieusement son dossier RH.`,
      } };
      await invite(request).catch(() => { pending = request; });
    }, t("hr.recordSaved"), () => { if (pending) setInvitation(pending); else close(); });
  }

  if (invitation) return <FinanceFormDialog open={open} locale={locale} title={t("hr.invitationFailedTitle")} formId="hr-invitation-retry" submitLabel={t("hr.invitationRetry")} busy={saving} error={error} editor={false} className="max-w-xl" onClose={close}
    onSubmit={(event) => { event.preventDefault(); void save(() => invite(invitation), t("hr.invitationSent"), close); }}>
    <p className="text-body text-dtsc-ink">{t("hr.invitationFailedHelp", { name: invitation.displayName })}</p>
  </FinanceFormDialog>;

  return <FinanceFormDialog open={open} locale={locale} title={t("identity.newEmployeeDialog")} formId="hr-employee-form" submitLabel={t("identity.saveRecord")} busy={saving} error={error} onClose={close} onSubmit={create}>
    <ProfessionalFormSection key={membershipId || "none"} title={t("identity.professionalIdentity")}>
      <div className="min-w-0 md:col-span-2"><Field label={t("identity.existingMember")} help={t("hr.memberHelp")}><NativeSelect name="organizationMemberId" value={membershipId} onChange={setMembershipId} items={[{ id: "", label: t("identity.noMember") }, ...lookups.members.filter((item) => !linked.has(item.membershipId)).map((item) => ({ id: item.membershipId, label: `${item.label} · ${item.positionTitle || professionalErpEnumLabel(locale, "role", item.role)}` }))]} /></Field></div>
      <Field label={t("identity.firstName")}><Input name="firstName" required defaultValue={memberFirstName} /></Field>
      <Field label={t("identity.lastName")}><Input name="lastName" required defaultValue={memberLastName.join(" ")} /></Field>
      <Field label={t("identity.workEmail")}><Input name="workEmail" type="email" defaultValue={member?.email || ""} /></Field>
      <Field label={t("identity.workPhone")}><Input name="workPhone" type="tel" /></Field>
      <Field label={t("identity.relationshipType")}><NativeSelect name="employmentType" defaultValue="EMPLOYEE" items={["EMPLOYEE", "CONTRACTOR", "INTERN", "TEMPORARY"].map((id) => ({ id, label: professionalErpEnumLabel(locale, "employmentType", id) }))} /></Field>
      <Field label={t("identity.hireDate")}><Input name="hireDate" type="date" required /></Field>
    </ProfessionalFormSection>
    <ProfessionalFormSection key={`${membershipId || "none"}-place`} title={t("identity.assignment")}>
      <Field label={t("identity.position")}><NativeSelect name="positionId" defaultValue={memberPosition?.id || ""} items={[{ id: "", label: t("identity.positionUndefined") }, ...lookups.positions.map((item) => ({ id: item.id, label: hrName(item, locale) }))]} /></Field>
      <Field label={t("identity.department")}><NativeSelect name="departmentId" defaultValue={memberPosition?.departmentId || ""} items={[{ id: "", label: t("people.none") }, ...lookups.departments.map((item) => ({ id: item.id, label: hrName(item, locale) }))]} /></Field>
      <Field label={t("identity.manager")}><NativeSelect name="managerEmployeeId" items={[{ id: "", label: t("people.none") }, ...lookups.employees.map((employee) => ({ id: employee.id, label: `${employee.displayName} · ${employee.employeeNumber}` }))]} /></Field>
      <Field label={t("identity.site")}><NativeSelect name="siteId" items={[{ id: "", label: t("people.none") }, ...lookups.sites.map((item) => ({ id: item.id, label: hrName(item, locale) }))]} /></Field>
    </ProfessionalFormSection>
    <ProfessionalFormSection title={t("identity.compensationSection")} description={t("hr.compensationFromContract")}>
      <Field label={t("identity.baseCompensation")}><Input name="baseCompensation" type="number" inputMode="decimal" min="0" step="0.01" /></Field>
      <Field label={t("identity.currency")}><NativeSelect name="compensationCurrency" defaultValue={lookups.currencies[0]} items={lookups.currencies.map((id) => ({ id, label: id }))} /></Field>
    </ProfessionalFormSection>
    {lookups.canInvite && !membershipId ? <EnterpriseIdentityLinkChoice value={identityChoice} onChange={setIdentityChoice} disabled={saving} helper={t("identity.accountHelper")} /> : null}
  </FinanceFormDialog>;
}
