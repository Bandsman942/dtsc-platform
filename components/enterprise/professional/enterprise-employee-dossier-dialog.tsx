"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Archive, BriefcaseBusiness, ChevronRight, FilePlus2, FileText, LogOut, Pencil, RotateCcw, type UserRound } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver, type LeavingPerson } from "@/components/enterprise/professional/hr-contracts-view";
import { contractPeriod, contractTypeLabel, DeadlineBadge, hrName, type HrLookups } from "@/components/enterprise/professional/hr-parts";
import { professionalErpDate, professionalErpEnumLabel, professionalErpMoney, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, ProfessionalLoading, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RecordFooter, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { StatusBadge } from "@/components/workspace/status-badge";

type Employee = {
  id: string; revision: number; employeeNumber: string; firstName: string; lastName: string; displayName: string;
  organizationMemberId: string | null; workEmail: string | null; workPhone: string | null; positionId: string | null; positionCode: string | null;
  departmentId: string | null; managerEmployeeId: string | null; siteId: string | null; hireDate: string;
  employmentType: string | null; employmentStatus: string; terminationDate: string | null; archivedAt: string | null;
  baseCompensation: string | number | null; compensationCurrency: string | null; identityLink: { status: string } | null;
  manager?: { id: string; displayName: string; employeeNumber: string } | null;
  site?: { id: string; name: string; timezone: string | null } | null;
  contracts: Array<{ id: string; reference: string; status: string; contractType: string; versionNumber: number; startDate: string; endDate: string | null; endedAt: string | null }>;
  _count: { directReports: number };
};
type Activity = { key: string; count: number; items: Array<{ title: string; status: string; date: string | null; href: string | null }> };
type Response = { employee: Employee; activities: Activity[]; canEdit: boolean };

const copyByLocale = {
  fr: {
    title: "Dossier du collaborateur", actions: "Actions du dossier", edit: "Modifier", editTitle: "Modifier le dossier", save: "Enregistrer",
    archive: "Archiver le dossier", restore: "Restaurer le dossier", confirmArchive: "Archiver ce dossier ?", confirmRestore: "Restaurer ce dossier ?", confirmArchiveSubmit: "Archiver", confirmRestoreSubmit: "Restaurer",
    confirmArchiveText: "Le dossier quitte les listes. Ses données et son historique sont conservés, et il peut être restauré.",
    confirmRestoreText: "Le dossier revient dans les listes, avec tout son historique.",
    reinstate: "Réintégrer", confirmReinstate: "Réintégrer cette personne ?", confirmReinstateText: "Elle redevient active dans l’entreprise. Son départ reste dans l’historique, et un nouveau contrat devra être validé.",
    newContract: "Nouveau contrat", departure: "Enregistrer le départ", archived: "Archivé", withoutContract: "Sans contrat",
    identity: "Identité et coordonnées", assignment: "Affectation", contracts: "Contrats", compensation: "Rémunération",
    activity: "Activités", email: "E-mail professionnel", phone: "Téléphone professionnel",
    number: "Matricule", employmentType: "Relation de travail", firstName: "Prénom", lastName: "Nom", position: "Poste",
    department: "Département", manager: "Responsable", site: "Site", hireDate: "Date d’entrée", termination: "Dernier jour",
    directReports: "Personnes encadrées", base: "Rémunération de base", currency: "Devise", private: "Réservée aux responsables RH",
    account: "Compte DTSC", linked: "Relié", notLinked: "Non relié", none: "Non renseigné",
    noContract: "Aucun contrat enregistré.", noActivity: "Aucune activité à afficher.", more: "Tout voir",
    timesheets: "Feuilles de temps", leave: "Congés", payroll: "Bulletins de paie", projects: "Projets", assets: "Matériel confié",
    success: "Dossier enregistré.", archiveSuccess: "Dossier archivé.", restoreSuccess: "Dossier restauré.", reinstateSuccess: "Personne réintégrée. Préparez son nouveau contrat.",
    loadFailed: "Impossible d’ouvrir ce dossier. Réessayez.",
  },
  en: {
    title: "Employee record", actions: "Record actions", edit: "Edit", editTitle: "Edit the record", save: "Save",
    archive: "Archive the record", restore: "Restore the record", confirmArchive: "Archive this record?", confirmRestore: "Restore this record?", confirmArchiveSubmit: "Archive", confirmRestoreSubmit: "Restore",
    confirmArchiveText: "The record leaves the lists. Its data and history are kept, and it can be restored.",
    confirmRestoreText: "The record comes back to the lists, with all its history.",
    reinstate: "Reinstate", confirmReinstate: "Reinstate this person?", confirmReinstateText: "They become active in the company again. The departure stays in the history, and a new contract will have to be approved.",
    newContract: "New contract", departure: "Record the departure", archived: "Archived", withoutContract: "No contract",
    identity: "Identity and contacts", assignment: "Assignment", contracts: "Contracts", compensation: "Compensation",
    activity: "Activity", email: "Work email", phone: "Work phone",
    number: "Employee number", employmentType: "Employment type", firstName: "First name", lastName: "Last name", position: "Position",
    department: "Department", manager: "Manager", site: "Site", hireDate: "Hire date", termination: "Last day",
    directReports: "Direct reports", base: "Base compensation", currency: "Currency", private: "For HR managers only",
    account: "DTSC account", linked: "Linked", notLinked: "Not linked", none: "Not provided",
    noContract: "No contract on record.", noActivity: "No activity to show.", more: "See all",
    timesheets: "Timesheets", leave: "Leave", payroll: "Payslips", projects: "Projects", assets: "Assigned equipment",
    success: "Record saved.", archiveSuccess: "Record archived.", restoreSuccess: "Record restored.", reinstateSuccess: "Person reinstated. Prepare their new contract.",
    loadFailed: "Unable to open this record. Try again.",
  },
} as const;
const ACTIVITY_MODULES: Record<string, string> = { timesheets: "TIME_ATTENDANCE", leave: "TIME_ATTENDANCE", payroll: "PAYROLL_OPERATIONS", projects: "PROJECTS_SERVICES", assets: "ASSETS_MAINTENANCE" };

function Section({ title, icon: Icon, children, defaultOpen = false }: { title: string; icon: typeof UserRound; children: ReactNode; defaultOpen?: boolean }) {
  return <details className="group min-w-0 rounded-group border border-dtsc-border bg-dtsc-surface p-3 text-dtsc-ink" open={defaultOpen ? true : undefined}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-body font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden">
      <Icon className="size-5 shrink-0 text-dtsc-muted" aria-hidden="true" /><h3 className="min-w-0 flex-1">{title}</h3><ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
    </summary>
    <div className="grid min-w-0 gap-3 pt-3">{children}</div>
  </details>;
}
const LINE = "flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left text-body text-dtsc-ink hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";

/** One person: who they are, where they work, their contracts, and what to do next. */
export function EnterpriseEmployeeDossierDialog({ organizationId, employeeId, lookups, onClose, onChanged, onOpenContract, onNewContract, onEnd }: {
  organizationId: string; employeeId: string | null; lookups: HrLookups; onClose: () => void; onChanged: () => void;
  onOpenContract: (contractId: string) => void; onNewContract: (employeeId: string) => void; onEnd: (person: LeavingPerson, contractId: string | null) => void;
}) {
  const locale = useProfessionalErpLocale();
  const copy = copyByLocale[locale === "en" ? "en" : "fr"];
  const [data, setData] = useState<Response | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"archive" | "restore" | "reinstate" | null>(null);
  const [loadError, setLoadError] = useState("");
  const endpoint = employeeId ? `/api/enterprise/${organizationId}/employees/${employeeId}` : "";
  const load = useCallback(async () => {
    if (!endpoint) return;
    try { const next = await professionalRequest<Response>(endpoint); setData(next); setLoadError(""); }
    catch (issue) { setLoadError(issue instanceof Error ? issue.message : copy.loadFailed); }
  }, [endpoint, copy.loadFailed]);
  const { saving, error, setError, save: write } = useHrSaver(() => { onChanged(); void load(); });

  useEffect(() => { setData(null); setEditing(false); setConfirmAction(null); setLoadError(""); if (employeeId) void load(); }, [employeeId, load]);

  const employee = data?.employee.id === employeeId ? data.employee : undefined;
  const active = Boolean(employee && !employee.archivedAt && employee.employmentStatus === "ACTIVE");
  const contract = employee?.contracts.find((item) => item.status === "ACTIVE");
  const actions: BusinessContextAction[] = !employee ? [] : [
    // One contract at a time is prepared from here: a pending one is opened from its line instead.
    ...(active && !contract && lookups.canWrite && !employee.contracts.some((item) => ["PENDING_APPROVAL", "DRAFT"].includes(item.status)) ? [{ id: "contract", label: copy.newContract, icon: FilePlus2, onSelect: () => { onClose(); onNewContract(employee.id); } }] : []),
    ...(data?.canEdit && !employee.archivedAt ? [{ id: "edit", label: copy.edit, icon: Pencil, onSelect: () => { setError(""); setEditing(true); } }] : []),
    ...(data?.canEdit && active ? [{ id: "departure", label: copy.departure, icon: LogOut, onSelect: () => { onClose(); onEnd({ id: employee.id, name: employee.displayName, revision: employee.revision, directReports: employee._count.directReports }, contract?.id || null); } }] : []),
    ...(data?.canEdit && !employee.archivedAt && employee.employmentStatus === "TERMINATED" ? [
      { id: "reinstate", label: copy.reinstate, icon: RotateCcw, onSelect: () => { setError(""); setConfirmAction("reinstate"); } },
      { id: "archive", label: copy.archive, icon: Archive, onSelect: () => { setError(""); setConfirmAction("archive"); } },
    ] : []),
    ...(data?.canEdit && employee.archivedAt ? [{ id: "restore", label: copy.restore, icon: RotateCcw, onSelect: () => { setError(""); setConfirmAction("restore"); } }] : []),
  ];

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || "").trim();
    const position = lookups.positions.find((item) => item.id === text("positionId"));
    void write(() => professionalMutation(endpoint, {
      revision: employee.revision, firstName: text("firstName"), lastName: text("lastName"), workEmail: text("workEmail") || null, workPhone: text("workPhone") || null,
      positionId: text("positionId") || null, positionCode: position?.positionCode || null, departmentId: text("departmentId") || null, managerEmployeeId: text("managerEmployeeId") || null, siteId: text("siteId") || null,
      hireDate: text("hireDate"), employmentType: text("employmentType") || null,
      baseCompensation: text("baseCompensation") || null, compensationCurrency: text("baseCompensation") ? text("compensationCurrency") : null,
    }, "PATCH"), copy.success, () => setEditing(false));
  }
  const confirmation = { archive: [copy.confirmArchive, copy.confirmArchiveText, copy.archiveSuccess, copy.confirmArchiveSubmit], restore: [copy.confirmRestore, copy.confirmRestoreText, copy.restoreSuccess, copy.confirmRestoreSubmit], reinstate: [copy.confirmReinstate, copy.confirmReinstateText, copy.reinstateSuccess, copy.reinstate] }[confirmAction || "archive"];
  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee || !confirmAction) return;
    const { revision } = employee;
    void write(() => confirmAction === "archive" ? professionalMutation(endpoint, { revision }, "DELETE")
      : confirmAction === "restore" ? professionalMutation(`${endpoint}/restore`, { revision }) : professionalMutation(endpoint, { action: "REINSTATE", revision }), confirmation[2], () => setConfirmAction(null));
  }

  const name = (items: HrLookups["positions"], id: string | null | undefined) => hrName(items.find((item) => item.id === id), locale, copy.none);
  const activities = data?.activities.filter((activity) => activity.key !== "contracts" && activity.count > 0) || [];
  const activityName = (key: string) => ({ timesheets: copy.timesheets, leave: copy.leave, payroll: copy.payroll, projects: copy.projects, assets: copy.assets }[key] || copy.activity);

  return <>
    {/* A form opens in the place of the record: one dialog at a time, and the record comes back after it. */}
    <Dialog open={Boolean(employeeId) && !editing && !confirmAction} onClose={onClose} title={employee?.displayName || copy.title} description={employee ? `${name(lookups.positions, employee.positionId)} · ${employee.employeeNumber}` : undefined} className="max-w-3xl"
      footer={actions.length ? <RecordFooter label={copy.actions} actions={actions} next="contract" onClose={() => undefined} /> : undefined}>
      <div role="group" aria-label={copy.title} tabIndex={0} className="grid min-w-0 gap-5 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
      {loadError ? <ProfessionalError message={loadError} notify={false} /> : null}
      {!employee ? loadError ? null : <ProfessionalLoading /> : <>
        <RegisterStanding inRecord>
          <StatusBadge tone={employee.archivedAt ? "neutral" : employee.employmentStatus === "ACTIVE" ? "success" : "neutral"}>{employee.archivedAt ? copy.archived : professionalErpEnumLabel(locale, "employmentStatus", employee.employmentStatus)}</StatusBadge>
          {active ? contract ? <DeadlineBadge contract={contract} locale={locale} person /> : <StatusBadge tone="warning">{copy.withoutContract}</StatusBadge> : null}
        </RegisterStanding>
        <RecordFacts facts={[
          { label: copy.department, value: name(lookups.departments, employee.departmentId) },
          { label: copy.manager, value: employee.manager?.displayName || copy.none },
          { label: copy.site, value: employee.site?.name || copy.none },
          { label: copy.employmentType, value: employee.employmentType ? professionalErpEnumLabel(locale, "employmentType", employee.employmentType) : copy.none },
          { label: copy.hireDate, value: professionalErpDate(employee.hireDate, locale) },
          ...(employee.terminationDate ? [{ label: copy.termination, value: professionalErpDate(employee.terminationDate, locale) }] : []),
          { label: copy.email, value: employee.workEmail || copy.none }, { label: copy.phone, value: employee.workPhone || copy.none },
          ...(employee._count.directReports ? [{ label: copy.directReports, value: employee._count.directReports }] : []),
          { label: copy.account, value: employee.organizationMemberId || employee.identityLink?.status === "ACTIVE" ? copy.linked : employee.identityLink ? professionalErpEnumLabel(locale, "identityStatus", employee.identityLink.status) : copy.notLinked },
          { label: copy.base, value: data?.canEdit ? employee.baseCompensation != null && employee.compensationCurrency ? professionalErpMoney(employee.baseCompensation, employee.compensationCurrency, locale) : copy.none : copy.private },
        ]} />
        <Section title={copy.contracts} icon={FileText} defaultOpen>
          {employee.contracts.length ? <ul className="grid min-w-0">{employee.contracts.map((item) => <li key={item.id}><button type="button" className={LINE} onClick={() => { onClose(); onOpenContract(item.id); }}>
            <span className="min-w-0"><span className="block break-words font-semibold">{contractTypeLabel(item.contractType, locale)} · {professionalErpEnumLabel(locale, "employmentContractStatus", item.status)}</span><span className="block break-words text-meta text-dtsc-muted">{contractPeriod(item, locale)} · {item.reference}</span></span><ChevronRight className="size-4 shrink-0" aria-hidden="true" />
          </button></li>)}</ul> : <p className="text-body text-dtsc-muted">{copy.noContract}</p>}
        </Section>
        <Section title={copy.activity} icon={BriefcaseBusiness}>
          {activities.length ? activities.map((activity) => <section key={activity.key} className="min-w-0 border-b border-dtsc-border pb-3 last:border-b-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-body font-semibold">{activityName(activity.key)} · {activity.count}</h4><Link className="inline-flex min-h-11 items-center gap-1 rounded-control text-body font-semibold text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" href={`/enterprise-modules/${ACTIVITY_MODULES[activity.key] || "HUMAN_RESOURCES"}`}>{copy.more}</Link></div>
            {activity.items.map((item, index) => item.href ? <Link href={item.href} key={index} className={LINE}><span className="min-w-0 break-words">{item.title}{item.date ? ` · ${professionalErpDate(item.date, locale)}` : ""}</span><ChevronRight className="size-4 shrink-0" aria-hidden="true" /></Link> : null)}
          </section>) : <p className="text-body text-dtsc-muted">{copy.noActivity}</p>}
        </Section>
      </>}
      </div>
    </Dialog>

    <FinanceFormDialog open={Boolean(employee && editing)} locale={locale} title={copy.editTitle} formId="hr-employee-edit" submitLabel={copy.save} busy={saving} error={error} onClose={() => { setError(""); setEditing(false); }} onSubmit={save}>
      {employee ? <>
        <ProfessionalFormSection title={copy.identity}>
          <Field label={copy.firstName}><Input name="firstName" defaultValue={employee.firstName} required /></Field>
          <Field label={copy.lastName}><Input name="lastName" defaultValue={employee.lastName} required /></Field>
          <Field label={copy.email}><Input name="workEmail" type="email" defaultValue={employee.workEmail || ""} /></Field>
          <Field label={copy.phone}><Input name="workPhone" type="tel" defaultValue={employee.workPhone || ""} /></Field>
          <Field label={copy.employmentType}><NativeSelect name="employmentType" defaultValue={employee.employmentType || "EMPLOYEE"} items={["EMPLOYEE", "CONTRACTOR", "INTERN", "TEMPORARY"].map((id) => ({ id, label: professionalErpEnumLabel(locale, "employmentType", id) }))} /></Field>
          <Field label={copy.hireDate}><Input name="hireDate" type="date" defaultValue={employee.hireDate.slice(0, 10)} required /></Field>
        </ProfessionalFormSection>
        <ProfessionalFormSection title={copy.assignment}>
          <Field label={copy.position}><NativeSelect name="positionId" defaultValue={employee.positionId || ""} items={[{ id: "", label: copy.none }, ...lookups.positions.map((item) => ({ id: item.id, label: hrName(item, locale) }))]} /></Field>
          <Field label={copy.department}><NativeSelect name="departmentId" defaultValue={employee.departmentId || ""} items={[{ id: "", label: copy.none }, ...lookups.departments.map((item) => ({ id: item.id, label: hrName(item, locale) }))]} /></Field>
          <Field label={copy.manager}><NativeSelect name="managerEmployeeId" defaultValue={employee.managerEmployeeId || ""} items={[{ id: "", label: copy.none }, ...lookups.employees.filter((item) => item.id !== employee.id).map((item) => ({ id: item.id, label: item.displayName }))]} /></Field>
          <Field label={copy.site}><NativeSelect name="siteId" defaultValue={employee.siteId || ""} items={[{ id: "", label: copy.none }, ...lookups.sites.map((item) => ({ id: item.id, label: hrName(item, locale) }))]} /></Field>
        </ProfessionalFormSection>
        <ProfessionalFormSection title={copy.compensation}>
          <Field label={copy.base}><Input name="baseCompensation" type="number" inputMode="decimal" min="0" step="0.01" defaultValue={employee.baseCompensation == null ? "" : String(employee.baseCompensation)} /></Field>
          <Field label={copy.currency}><NativeSelect name="compensationCurrency" defaultValue={employee.compensationCurrency || lookups.currencies[0]} items={lookups.currencies.map((id) => ({ id, label: id }))} /></Field>
        </ProfessionalFormSection>
      </> : null}
    </FinanceFormDialog>

    <FinanceFormDialog open={Boolean(employee && confirmAction)} locale={locale} title={confirmation[0]} formId="hr-employee-confirm" submitLabel={confirmation[3]} busy={saving} error={error} editor={false} className="max-w-xl" onClose={() => { setError(""); setConfirmAction(null); }} onSubmit={confirm}>
      <p className="text-body text-dtsc-ink">{confirmation[1]}</p>
    </FinanceFormDialog>
  </>;
}
