"use client";

import { useEffect, useState, type FormEvent } from "react";
import { currencyChoices, Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { NgoProgramPicker, type NgoProgramOption } from "@/components/enterprise/professional/ngo-program-panel";
import { professionalErpEnumLabel, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalFormSection, ProfessionalSearch, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { COMMERCIAL_TYPES, issueTypes, memberRoles, PRIORITIES, projectText, RISK_LEVELS, riskCategories, type ItemKind, type ProjectItem, type ProjectLookups, type ProjectRecord, type TeamMember } from "@/components/enterprise/professional/project-parts";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Input } from "@/components/ui/input";
import { projectIsOpen } from "@/lib/enterprise/projects-assets/project-rules";
import { isNonprofitProjectType, NONPROFIT_PROJECT_TYPES } from "@/lib/enterprise/sector-experience";

type Common = { organizationId: string; lookups: ProjectLookups; onClose: () => void; onChanged: () => void };
type Choice = { id: string; label: string };
const text = (data: FormData, name: string) => String(data.get(name) || "").trim();
const orNull = (data: FormData, name: string) => text(data, name) || null;
const day = (value: string | null | undefined) => value?.slice(0, 10) || "";
/** What the record holds stays among the choices, even when it is no longer offered: opening a form must not empty it. */
const keeping = (choices: Choice[], id: string | null | undefined, label: string | null | undefined): Choice[] => id && !choices.some((choice) => choice.id === id) ? [{ id, label: label || id }, ...choices] : choices;
const people = (lookups: ProjectLookups): Choice[] => lookups.members.map((member) => ({ id: member.id, label: [member.label, member.positionTitle].filter(Boolean).join(" · ") }));

/** A project, created or corrected. Its state, its team and its elements have their own dialogs. */
export function ProjectForm({ organizationId, lookups, project, nonprofit, onClose, onChanged, onCreated }: Common & { project?: ProjectRecord; nonprofit: boolean; onCreated?: (id: string) => void }) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const { context: businessContext } = useEnterpriseBusinessContext(organizationId);
  const [type, setType] = useState(project?.projectType || (nonprofit ? NONPROFIT_PROJECT_TYPES[0] : "CLIENT"));
  const [partyId, setPartyId] = useState(project?.businessPartyId || "");
  const [contractId, setContractId] = useState(project?.contractId || "");
  const [start, setStart] = useState(day(project?.startDate));
  const [team, setTeam] = useState<string[]>([]);
  const [person, setPerson] = useState("");
  const [program, setProgram] = useState<NgoProgramOption | null>(null);
  const [amount, setAmount] = useState(project?.indicativeBudget == null ? "" : String(project.indicativeBudget));
  const [currency, setCurrency] = useState<string | null>(project ? project.currency || "" : null);
  const chosenCurrency = currency ?? businessContext?.functionalCurrencyCode ?? "";
  // A project keeps its nature: the choices of the other one are not offered on an existing one.
  const types = project ? isNonprofitProjectType(project.projectType) ? [...NONPROFIT_PROJECT_TYPES] : COMMERCIAL_TYPES : nonprofit ? [...NONPROFIT_PROJECT_TYPES, ...COMMERCIAL_TYPES] : COMMERCIAL_TYPES;
  const parties = keeping(lookups.parties.map((party) => ({ id: party.id, label: `${party.displayName || party.legalName} · ${party.code}` })), project?.businessPartyId, project?.partyName);
  const contracts = keeping(lookups.contracts.filter((contract) => !partyId || contract.businessPartyId === partyId).map((contract) => ({ id: contract.id, label: `${contract.title} · ${contract.reference}` })),
    partyId === (project?.businessPartyId || "") ? project?.contractId : null, project?.contract && `${project.contract.title} · ${project.contract.reference}`);
  const found = lookups.employees.filter((employee) => !person.trim() || `${employee.displayName} ${employee.employeeNumber}`.toLowerCase().includes(person.trim().toLowerCase()));
  const client = type === "CLIENT";

  function chooseContract(next: string) {
    setContractId(next);
    const party = lookups.contracts.find((contract) => contract.id === next)?.businessPartyId;
    if (party && !partyId) setPartyId(party);
  }
  function chooseParty(next: string) {
    setPartyId(next);
    if (contractId && lookups.contracts.find((contract) => contract.id === contractId)?.businessPartyId !== next) setContractId("");
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const end = text(data, "targetEndDate");
    if (start && end && end < start) { setError(t("pj.form.endBeforeStart")); return; }
    if (client && !partyId && !contractId) { setError(t("pj.form.clientNeeded")); return; }
    if (amount && !chosenCurrency) { setError(t("pj.form.currencyNeeded")); return; }
    const body = {
      name: text(data, "name"), description: orNull(data, "description"), projectType: type, businessPartyId: partyId || null, contractId: contractId || null, ownerUserId: orNull(data, "ownerUserId"),
      departmentId: orNull(data, "departmentId"), siteId: orNull(data, "siteId"), ...(lookups.canReadBudgets ? { budgetId: orNull(data, "budgetId") } : {}),
      currency: chosenCurrency || null, indicativeBudget: amount ? Number(amount) : null, startDate: start || null, targetEndDate: end || null,
    };
    const base = `/api/enterprise/${organizationId}/projects`;
    let created = "";
    void save(async () => {
      if (project) return professionalMutation(`${base}/${project.id}/details`, { ...body, revision: project.revision }, "PATCH");
      const result = await professionalMutation(base, { ...body, ...(program ? { programId: program.id } : {}), members: team.map((employeeId) => ({ employeeId, role: "MEMBER", allocationPercent: 100 })) }) as { project?: { id: string } };
      created = result.project?.id || "";
      return result;
    }, t(project ? "pj.done.project" : "pj.done.created"), () => { onClose(); if (created) onCreated?.(created); });
  }

  return <FinanceFormDialog open locale={locale} title={t(project ? "pj.form.edit" : "projects.newProject")} formId="project-form" submitLabel={t(project ? "tm.save" : "projects.createProject")} busy={saving} error={error} className="max-w-3xl" onClose={onClose} onSubmit={submit}>
    <ProfessionalFormSection title={t("pj.form.what")}>
      <div className="md:col-span-2"><Field label={t("pj.form.name")} required help=""><Input name="name" defaultValue={project?.name} minLength={2} maxLength={240} required /></Field></div>
      <Field label={t("projects.type")} required help=""><NativeSelect name="projectType" value={type} onChange={setType} items={types.map((id) => ({ id, label: professionalErpEnumLabel(locale, "projectType", id) }))} /></Field>
      <Field label={t("projects.projectManager")} help={project ? "" : t("pj.form.managerHelp")}><NativeSelect name="ownerUserId" defaultValue={project?.ownerUserId || ""} items={[...(project?.ownerUserId ? [] : [{ id: "", label: t(project ? "projects.unassigned" : "pj.form.me") }]), ...keeping(people(lookups), project?.ownerUserId, project?.ownerName)]} /></Field>
      <Field label={t(nonprofit ? "projects.associatedParty" : "projects.client")} required={client && !contractId} help=""><NativeSelect name="businessPartyId" value={partyId} onChange={chooseParty} items={[{ id: "", label: t(nonprofit ? "projects.noAssociatedParty" : "projects.noClient") }, ...parties]} /></Field>
      <Field label={t("pj.contract")} help=""><NativeSelect name="contractId" value={contractId} onChange={chooseContract} items={[{ id: "", label: t("pj.form.noContract") }, ...contracts]} /></Field>
      <Field label={t("projects.start")} help=""><Input name="startDate" type="date" value={start} onChange={(event) => setStart(event.target.value)} /></Field>
      <Field label={t("pj.plannedEnd")} help=""><Input name="targetEndDate" type="date" min={start || undefined} defaultValue={day(project?.targetEndDate)} /></Field>
      <div className="md:col-span-2"><Field label={t("projects.description")} help=""><textarea name="description" rows={4} maxLength={8000} defaultValue={project?.description || ""} className={FINANCE_TEXTAREA} /></Field></div>
    </ProfessionalFormSection>
    <ProfessionalFormSection title={t("pj.form.context")}>
      <Field label={t("projects.indicativeBudget")} help=""><Input name="indicativeBudget" type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
      <Field label={t("projects.currency")} required={Boolean(amount)} help=""><NativeSelect name="currency" value={chosenCurrency} onChange={setCurrency} items={[{ id: "", label: t("pj.form.noCurrency") }, ...keeping(currencyChoices(locale), chosenCurrency, chosenCurrency)]} /></Field>
      <Field label={t("projects.department")} help=""><NativeSelect name="departmentId" defaultValue={project?.departmentId || ""} items={[{ id: "", label: t("projects.none") }, ...keeping(lookups.departments.map((department) => ({ id: department.id, label: locale === "en" && department.labelEn ? department.labelEn : department.labelFr })), project?.departmentId, project?.department?.labelFr)]} /></Field>
      <Field label={t("projects.site")} help=""><NativeSelect name="siteId" defaultValue={project?.siteId || ""} items={[{ id: "", label: t("projects.none") }, ...keeping(lookups.sites.map((site) => ({ id: site.id, label: `${site.name} · ${site.code}` })), project?.siteId, project?.siteName)]} /></Field>
      {lookups.canReadBudgets ? <Field label={t("pj.linkedBudget")} help=""><NativeSelect name="budgetId" defaultValue={project?.budgetId || ""} items={[{ id: "", label: t("projects.none") }, ...keeping(lookups.budgets.map((budget) => ({ id: budget.id, label: `${budget.title} · ${budget.reference} · ${budget.currency}` })), project?.budgetId, project?.budget && `${project.budget.title} · ${project.budget.reference}`)]} /></Field> : null}
    </ProfessionalFormSection>
    {!project && nonprofit && isNonprofitProjectType(type) ? <NgoProgramPicker organizationId={organizationId} locale={locale} value={program} onChange={setProgram} /> : null}
    {!project && lookups.employees.length ? <ProfessionalFormSection title={t("projects.initialTeam")} description={t("pj.form.teamHelp")}>
      <div className="grid min-w-0 gap-2 md:col-span-2">
        {lookups.employees.length > 8 ? <ProfessionalSearch value={person} onChange={setPerson} label={t("tm.searchPerson")} placeholder={t("tm.searchPerson")} /> : null}
        <div role="group" tabIndex={0} aria-label={t("projects.initialTeam")} className="grid max-h-64 min-w-0 divide-y divide-dtsc-border overflow-y-auto rounded-control border border-dtsc-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
          {found.map((employee) => <label key={employee.id} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 px-3 text-body text-dtsc-ink"><input type="checkbox" className="size-5 shrink-0" checked={team.includes(employee.id)} onChange={(event) => setTeam((current) => event.target.checked ? [...current, employee.id] : current.filter((id) => id !== employee.id))} /><span className="min-w-0 break-words">{employee.displayName} <span className="text-meta text-dtsc-muted">{employee.employeeNumber}</span></span></label>)}
          {found.length ? null : <p className="px-3 py-3 text-meta text-dtsc-muted">{t("sales.noMatch")}</p>}
        </div>
        {team.length ? <p className="text-meta text-dtsc-muted" aria-live="polite">{t(team.length === 1 ? "pj.form.onePicked" : "pj.form.picked", { count: team.length })}</p> : null}
      </div>
    </ProfessionalFormSection> : null}
  </FinanceFormDialog>;
}

type MilestoneChoice = { id: string; name: string; status: string };
const CREATE_PATH: Record<ItemKind, string> = { MILESTONE: "milestones", DELIVERABLE: "deliverables", RISK: "risks", ISSUE: "issues" };

/**
 * A milestone, a deliverable, a risk or an incident, added or corrected with the same fields.
 * `project`: where it goes. Without one, the form asks for it: the list of deliverables holds those of every project.
 */
export function ProjectItemForm({ organizationId, lookups, kind, project, editing, ngo = false, onClose, onChanged }: Common & {
  kind: ItemKind; project?: { id: string; startDate?: string | null; targetEndDate?: string | null; milestones?: MilestoneChoice[] }; editing?: ProjectItem; ngo?: boolean;
}) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const base = `/api/enterprise/${organizationId}`;
  const [projectId, setProjectId] = useState(project?.id || "");
  const [milestones, setMilestones] = useState<MilestoneChoice[]>(project?.milestones || []);
  const asksMilestones = kind === "DELIVERABLE" && !project?.milestones;
  useEffect(() => {
    if (!asksMilestones) return;
    setMilestones([]);
    if (!projectId) return;
    let active = true;
    void professionalRequest<{ milestones?: MilestoneChoice[] }>(`${base}/projects-assets-lookups?module=TIME_DELIVERABLES&projectId=${encodeURIComponent(projectId)}`)
      .then((body) => { if (active) setMilestones(body.milestones || []); })
      .catch((issue) => { if (active) setError(issue instanceof Error ? issue.message : projectText(locale)("projects.selectorsUnavailable")); });
    return () => { active = false; };
  }, [asksMilestones, base, locale, projectId, setError]);

  const item = editing?.item;
  const milestone = editing?.kind === "MILESTONE" ? editing.item : undefined;
  const deliverable = editing?.kind === "DELIVERABLE" ? editing.item : undefined;
  const risk = editing?.kind === "RISK" ? editing.item : undefined;
  const issue = editing?.kind === "ISSUE" ? editing.item : undefined;
  const told = kind === "RISK" || kind === "ISSUE";
  const titles = { MILESTONE: item ? "pj.ms.edit" : "projects.newMilestone", DELIVERABLE: item ? "pj.dl.edit" : "projects.newDeliverable", RISK: item ? "pj.rk.edit" : "projects.newRisk", ISSUE: item ? "pj.is.edit" : "pj.is.new" } as const;
  const levels = RISK_LEVELS.map((id) => ({ id, label: professionalErpEnumLabel(locale, "riskLevel", id) }));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const common = { description: orNull(data, "description"), ownerUserId: orNull(data, "ownerUserId"), dueDate: orNull(data, "dueDate") };
    const body = kind === "MILESTONE" ? { ...common, name: text(data, "name"), approvalRequired: data.get("approvalRequired") === "on" }
      : kind === "DELIVERABLE" ? { ...common, name: text(data, "name"), milestoneId: orNull(data, "milestoneId"), documentId: data.has("documentId") ? orNull(data, "documentId") : deliverable?.documentId ?? null }
        : kind === "RISK" ? { ...common, title: text(data, "title"), category: orNull(data, "category"), probability: text(data, "probability"), impact: text(data, "impact"), severity: text(data, "severity"), mitigationPlan: orNull(data, "mitigationPlan") }
          : { ...common, title: text(data, "title"), issueType: orNull(data, "issueType"), priority: text(data, "priority") };
    void save(() => item
      ? professionalMutation(`${base}/projects/${projectId}/items`, { ...body, kind, itemId: item.id, revision: item.revision }, "PATCH")
      : professionalMutation(`${base}/projects/${projectId}/${CREATE_PATH[kind]}`, body), t(item ? "pj.done.item" : "pj.done.added"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(titles[kind])} formId="project-item-form" submitLabel={t(item ? "tm.save" : "pj.add")} busy={saving} error={error} disabled={!projectId && !lookups.projects.length} className="max-w-2xl" onClose={onClose} onSubmit={submit}>
    {kind === "ISSUE" && ngo ? <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t("pj.is.ngoWarning")}</p> : null}
    <ProfessionalFormSection title={t("projects.information")}>
      {project ? null : <div className="md:col-span-2"><Field label={t("time.project")} required help=""><NativeSelect name="projectId" value={projectId} onChange={setProjectId} required items={[{ id: "", label: t("pj.chooseProject") }, ...lookups.projects.filter((entry) => projectIsOpen(entry.status)).map((entry) => ({ id: entry.id, label: `${entry.name} · ${entry.reference}` }))]} /></Field></div>}
      <div className="md:col-span-2">{told
        ? <Field label={t("projects.title")} required help=""><Input name="title" defaultValue={risk?.title || issue?.title} minLength={2} maxLength={240} required /></Field>
        : <Field label={t("projects.name")} required help=""><Input name="name" defaultValue={milestone?.name || deliverable?.name} minLength={2} maxLength={240} required /></Field>}</div>
      <div className="md:col-span-2"><Field label={t(told ? "pj.whatHappens" : "projects.description")} required={told} help=""><textarea name="description" rows={3} defaultValue={item?.description || ""} minLength={told ? 2 : undefined} maxLength={told ? 6000 : 4000} required={told} className={FINANCE_TEXTAREA} /></Field></div>
      <Field label={t("projects.responsible")} help=""><NativeSelect name="ownerUserId" defaultValue={item?.ownerUserId || ""} items={[{ id: "", label: t(kind === "DELIVERABLE" && !item ? "pj.form.me" : "projects.unassigned") }, ...keeping(people(lookups), item?.ownerUserId, item?.ownerName)]} /></Field>
      <Field label={t("projects.dueDate")} help=""><Input name="dueDate" type="date" min={day(project?.startDate) || undefined} max={day(project?.targetEndDate) || undefined} defaultValue={day(item?.dueDate)} /></Field>
      {kind === "DELIVERABLE" ? <>
        <Field label={t("projects.milestone")} help=""><NativeSelect key={milestones.length} name="milestoneId" defaultValue={deliverable?.milestoneId || ""} items={[{ id: "", label: t("projects.noMilestone") }, ...milestones.filter((entry) => entry.status !== "CANCELLED" || entry.id === deliverable?.milestoneId).map((entry) => ({ id: entry.id, label: entry.name }))]} /></Field>
        {lookups.canReadDocuments && !deliverable?.documentHidden ? <Field label={t("pj.document")} help=""><NativeSelect name="documentId" defaultValue={deliverable?.documentId || ""} items={[{ id: "", label: t("pj.noDocument") }, ...keeping(lookups.documents.map((entry) => ({ id: entry.id, label: entry.title })), deliverable?.documentId, deliverable?.documentTitle)]} /></Field> : null}
      </> : null}
      {kind === "RISK" ? <>
        <Field label={t("projects.category")} help=""><NativeSelect name="category" defaultValue={risk?.category || "OTHER"} items={keeping(riskCategories.choices(locale), risk?.category, risk?.category)} /></Field>
        <Field label={t("projects.severity")} required help=""><NativeSelect name="severity" defaultValue={risk?.severity || "MEDIUM"} items={levels} /></Field>
        <Field label={t("projects.probability")} required help=""><NativeSelect name="probability" defaultValue={risk?.probability || "MEDIUM"} items={levels} /></Field>
        <Field label={t("projects.impact")} required help=""><NativeSelect name="impact" defaultValue={risk?.impact || "MEDIUM"} items={levels} /></Field>
        <div className="md:col-span-2"><Field label={t("pj.rk.plan")} help=""><textarea name="mitigationPlan" rows={3} maxLength={6000} defaultValue={risk?.mitigationPlan || ""} className={FINANCE_TEXTAREA} /></Field></div>
      </> : null}
      {kind === "ISSUE" ? <>
        <Field label={t("pj.is.type")} help=""><NativeSelect name="issueType" defaultValue={issue?.issueType || "OTHER"} items={keeping(issueTypes.choices(locale, ngo), issue?.issueType, issue?.issueType)} /></Field>
        <Field label={t("pj.is.priority")} required help=""><NativeSelect name="priority" defaultValue={issue?.priority || "NORMAL"} items={PRIORITIES.map((id) => ({ id, label: professionalErpEnumLabel(locale, "priority", id) }))} /></Field>
      </> : null}
      {kind === "MILESTONE" ? <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-body text-dtsc-ink md:col-span-2"><input name="approvalRequired" type="checkbox" className="size-5 shrink-0" defaultChecked={milestone?.approvalRequired} /><span className="min-w-0">{t("pj.ms.needsApproval")}</span></label> : null}
    </ProfessionalFormSection>
  </FinanceFormDialog>;
}

/** Someone joins the team, or takes another part in it. */
export function TeamForm({ organizationId, lookups, project, editing, onClose, onChanged }: Common & { project: ProjectRecord; editing?: TeamMember }) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  const free = lookups.employees.filter((employee) => !project.members.some((member) => member.employee.id === employee.id));
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save(() => professionalMutation(`/api/enterprise/${organizationId}/projects/${project.id}/members`, {
      action: "ADD", employeeId: editing?.employee.id || text(data, "employeeId"), role: text(data, "role"), allocationPercent: Number(text(data, "allocationPercent")),
    }), t("pj.done.team"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(editing ? "pj.team.edit" : "projects.addMember")} formId="project-member-form" submitLabel={t(editing ? "tm.save" : "pj.add")} busy={saving} error={error} disabled={!editing && !free.length} editor={false} className="max-w-xl" onClose={onClose} onSubmit={submit}>
    {editing ? <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{editing.employee.displayName}</p>
      : free.length ? <Field label={t("projects.collaborator")} required help=""><NativeSelect name="employeeId" required items={[{ id: "", label: t("hr.form.choosePerson") }, ...free.map((employee) => ({ id: employee.id, label: `${employee.displayName} · ${employee.employeeNumber}` }))]} /></Field>
        : <p className="text-body text-dtsc-muted">{t("pj.team.everyone")}</p>}
    <Field label={t("projects.projectRole")} required help=""><NativeSelect name="role" defaultValue={editing?.role || "MEMBER"} items={keeping(memberRoles.choices(locale), editing?.role, editing?.role)} /></Field>
    <Field label={t("pj.team.share")} required help=""><Input name="allocationPercent" type="number" inputMode="numeric" min="1" max="100" defaultValue={editing?.allocationPercent || 100} required /></Field>
    {editing ? null : <p className="text-meta text-dtsc-muted">{t("projects.descriptionSuffix")}</p>}
  </FinanceFormDialog>;
}
