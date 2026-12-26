"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { hrName, hrText, type HrContract, type HrLookups } from "@/components/enterprise/professional/hr-parts";
import { canonicalContractType, professionalErpEnumLabel, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, professionalMutation } from "@/components/enterprise/professional/professional-erp-ui";
import { Input } from "@/components/ui/input";

const CONTRACT_TYPES = ["EMPLOYMENT", "INDEFINITE", "FIXED_TERM", "CONSULTING", "INTERNSHIP"] as const;
const PAY_FREQUENCIES = ["MONTHLY", "BIWEEKLY", "WEEKLY", "DAILY", "HOURLY"];

/** `editing`: the draft or the request to correct. `from`: the contract whose terms a new one takes over. `employeeId`: the person it is for. */
export type ContractFormTarget = { editing?: HrContract; from?: HrContract; employeeId?: string };

/** The day after the last one of the former contract: the usual start of the next. */
function dayAfter(value: string | null | undefined) {
  if (!value) return "";
  const day = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(day);
}

export function HrContractForm({ organizationId, target, lookups, onClose, onChanged }: { organizationId: string; target: ContractFormTarget | null; lookups: HrLookups; onClose: () => void; onChanged: () => void }) {
  return target ? <ContractForm key={target.editing?.id || target.from?.id || target.employeeId || "new"} organizationId={organizationId} target={target} lookups={lookups} onClose={onClose} onChanged={onChanged} /> : null;
}

function ContractForm({ organizationId, target, lookups, onClose, onChanged }: { organizationId: string; target: ContractFormTarget; lookups: HrLookups; onClose: () => void; onChanged: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { editing } = target;
  const terms = editing || target.from;
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const known = lookups.employees.find((employee) => employee.id === target.employeeId);
  const knownPosition = lookups.positions.find((item) => item.id === known?.positionId);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(terms?.employeeId || target.employeeId || "");
  const [selectedOrganizationMemberId, setSelectedOrganizationMemberId] = useState("");
  const [selectedContractType, setSelectedContractType] = useState(canonicalContractType(terms?.contractType));
  const [selectedPositionCode, setSelectedPositionCode] = useState(terms ? terms.jobTitle || "" : knownPosition?.positionCode || "");
  const [selectedDepartmentId, setSelectedDepartmentId] = useState(terms ? terms.departmentId || "" : known?.departmentId || knownPosition?.departmentId || "");
  const [selectedSiteId, setSelectedSiteId] = useState(terms ? terms.siteId || "" : known?.siteId || "");

  // Someone invited to the company has no HR record until a contract is submitted for them.
  const membersWithoutHrRecord = useMemo(() => {
    const linked = new Set(lookups.employees.map((employee) => employee.organizationMemberId).filter(Boolean));
    return lookups.members.filter((member) => !linked.has(member.membershipId));
  }, [lookups.employees, lookups.members]);
  const contractCandidateItems = [
    // The person of a contract stays named, even when the selectors no longer list them.
    ...(terms && !lookups.employees.some((employee) => employee.id === terms.employeeId) ? [{ id: `employee:${terms.employeeId}`, label: `${terms.employee.displayName} · ${terms.employee.employeeNumber}` }] : []),
    ...lookups.employees.map((employee) => ({ id: `employee:${employee.id}`, label: `${employee.displayName} · ${employee.employeeNumber}` })),
    ...membersWithoutHrRecord.map((member) => ({ id: `member:${member.membershipId}`, label: `${member.label} · ${t("hr.form.withoutRecord")}` })),
  ];
  const selectedCollaboratorRef = selectedEmployeeId ? `employee:${selectedEmployeeId}` : selectedOrganizationMemberId ? `member:${selectedOrganizationMemberId}` : "";
  const currencies = [...new Set([...(terms ? [terms.compensationCurrency] : []), ...lookups.currencies])];
  const noApprover = lookups.approvers.length === 0;
  const noPerson = contractCandidateItems.length === 0;

  function applyCollaboratorSelection(value: string) {
    const [kind, id = ""] = value.split(":");
    const employee = kind === "employee" ? lookups.employees.find((item) => item.id === id) : undefined;
    const member = kind === "member" ? lookups.members.find((item) => item.membershipId === id) : undefined;
    const position = lookups.positions.find((item) => employee ? item.id === employee.positionId : Boolean(member?.positionCode) && item.positionCode === member?.positionCode);
    setSelectedEmployeeId(kind === "employee" ? id : "");
    setSelectedOrganizationMemberId(kind === "member" ? id : "");
    setSelectedPositionCode(position?.positionCode || "");
    setSelectedDepartmentId(employee?.departmentId || position?.departmentId || "");
    setSelectedSiteId(employee?.siteId || "");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) || "").trim();
    const [startDate, endDate, probationEndDate] = ["startDate", "endDate", "probationEndDate"].map(text);
    const problem = endDate && endDate < startDate ? "hr.form.endBeforeStart"
      : probationEndDate && (probationEndDate < startDate || (endDate && probationEndDate > endDate)) ? "hr.form.probationOutside" : null;
    if (problem) { setError(t(problem)); return; }
    const payload = {
      ...(editing ? { revision: editing.revision } : selectedEmployeeId ? { employeeId: selectedEmployeeId } : { organizationMemberId: selectedOrganizationMemberId }),
      contractType: selectedContractType, startDate, endDate: endDate || null, probationEndDate: probationEndDate || null,
      jobTitle: selectedPositionCode || null, departmentId: selectedDepartmentId || null, siteId: selectedSiteId || null,
      baseCompensation: text("baseCompensation"), compensationCurrency: text("compensationCurrency"), payFrequency: text("payFrequency"),
      standardHoursPerWeek: text("standardHoursPerWeek") || null, terms: text("terms") || null, approverUserId: text("approverUserId"),
    };
    const endpoint = `/api/enterprise/${organizationId}/employment-contracts`;
    void save(() => professionalMutation(editing ? `${endpoint}/${editing.id}` : endpoint, payload, editing ? "PATCH" : "POST"), t("hr.contractSubmitted"), onClose);
  }

  return <FinanceFormDialog open locale={locale} title={editing ? t("hr.form.editTitle") : target.from ? t("hr.form.nextTitle") : t("hr.newContractDialog")} formId="hr-contract-form" submitLabel={t("hr.form.submit")}
    busy={saving} error={error} disabled={noPerson || noApprover || !currencies.length} onClose={onClose} onSubmit={submit}>
    {editing?.refusal ? <RefusalNote contract={editing} /> : null}
    {noPerson ? <ProfessionalError message={t("hr.form.noPerson")} notify={false} /> : null}
    {noApprover ? <ProfessionalError message={t("hr.form.noApprover")} notify={false} /> : null}
    {!currencies.length ? <ProfessionalError message={t("hr.form.noCurrency")} notify={false} /> : null}
    <ProfessionalFormSection title={t("hr.employeeAndJob")}>
      <Field label={t("hr.employee")} required help={editing || target.from || known ? undefined : t("hr.form.personHelp")}>
        <NativeSelect name="collaboratorRef" value={selectedCollaboratorRef} onChange={applyCollaboratorSelection} required disabled={Boolean(editing || target.from)} items={[{ id: "", label: t("hr.form.choosePerson") }, ...contractCandidateItems]} />
      </Field>
      <Field label={t("hr.contractType")} required><NativeSelect value={selectedContractType} onChange={setSelectedContractType} required items={CONTRACT_TYPES.map((id) => ({ id, label: professionalErpEnumLabel(locale, "employmentContractType", id) }))} /></Field>
      <Field label={t("hr.jobTitle")}><NativeSelect value={selectedPositionCode} onChange={(value) => { setSelectedPositionCode(value); const department = lookups.positions.find((item) => item.positionCode === value)?.departmentId; if (department) setSelectedDepartmentId(department); }}
        items={[{ id: "", label: t("hr.form.noPosition") }, ...lookups.positions.map((item) => ({ id: item.positionCode || "", label: hrName(item, locale) }))]} /></Field>
      <Field label={t("hr.department")}><NativeSelect value={selectedDepartmentId} onChange={setSelectedDepartmentId} items={[{ id: "", label: t("hr.noDepartment") }, ...lookups.departments.map((item) => ({ id: item.id, label: hrName(item, locale) }))]} /></Field>
      <Field label={t("hr.site")}><NativeSelect value={selectedSiteId} onChange={setSelectedSiteId} items={[{ id: "", label: t("hr.form.noSite") }, ...lookups.sites.map((item) => ({ id: item.id, label: hrName(item, locale) }))]} /></Field>
    </ProfessionalFormSection>
    <ProfessionalFormSection title={t("hr.periodAndCompensation")} description={t("hr.form.payrollSource")}>
      <Field label={t("hr.startDate")}><Input name="startDate" type="date" required defaultValue={editing ? editing.startDate.slice(0, 10) : dayAfter(target.from?.endDate)} /></Field>
      <Field label={t("hr.endDate")} help={t("hr.form.endHelp")}><Input name="endDate" type="date" defaultValue={editing?.endDate?.slice(0, 10) || ""} /></Field>
      <Field label={t("hr.probationEnd")}><Input name="probationEndDate" type="date" defaultValue={editing?.probationEndDate?.slice(0, 10) || ""} /></Field>
      <Field label={t("hr.standardHoursWeek")}><Input name="standardHoursPerWeek" type="number" inputMode="decimal" min="0.1" max="168" step="0.1" defaultValue={terms?.standardHoursPerWeek == null ? "" : String(terms.standardHoursPerWeek)} /></Field>
      <Field label={t("hr.baseCompensation")}><Input name="baseCompensation" type="number" inputMode="decimal" min="0" step="0.01" required defaultValue={terms?.baseCompensation == null ? "" : String(terms.baseCompensation)} /></Field>
      <Field label={t("hr.currency")}><NativeSelect name="compensationCurrency" required defaultValue={currencies[0]} items={currencies.map((id) => ({ id, label: id }))} /></Field>
      <Field label={t("hr.frequency")}><NativeSelect name="payFrequency" required defaultValue={terms?.payFrequency || "MONTHLY"} items={PAY_FREQUENCIES.map((id) => ({ id, label: professionalErpEnumLabel(locale, "payFrequency", id) }))} /></Field>
      <div className="min-w-0 md:col-span-2"><Field label={t("hr.terms")}><textarea name="terms" rows={3} maxLength={12000} defaultValue={terms?.terms || ""} className={FINANCE_TEXTAREA} /></Field></div>
    </ProfessionalFormSection>
    <ProfessionalFormSection title={t("hr.form.decision")}>
      <Field label={t("hr.approver")} required help={t("hr.form.approverHelp")}><NativeSelect name="approverUserId" required disabled={noApprover} defaultValue={lookups.approvers.some((approver) => approver.userId === editing?.approverUserId) ? editing?.approverUserId || "" : lookups.approvers.length === 1 ? lookups.approvers[0].userId : ""}
        items={[{ id: "", label: t("hr.form.chooseApprover") }, ...lookups.approvers.map((approver) => ({ id: approver.userId, label: `${approver.name || approver.email} · ${approver.positionTitle || professionalErpEnumLabel(locale, "role", approver.role)}` }))]} /></Field>
    </ProfessionalFormSection>
  </FinanceFormDialog>;
}

/** Why a contract came back, as long as its author holds it. */
export function RefusalNote({ contract }: { contract: HrContract }) {
  const t = hrText(useProfessionalErpLocale());
  if (!contract.refusal) return null;
  return <div data-hr-refusal className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">
    <p className="font-semibold">{t("hr.returnedBecause")}</p>
    <p className="mt-0.5 whitespace-pre-wrap break-words">{contract.refusal.reason || t("hr.noReasonGiven")}</p>
  </div>;
}
