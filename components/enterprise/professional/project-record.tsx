"use client";

import Link from "next/link";
import { useState } from "react";
import { FileCheck2, Flag, Plus, ShieldAlert, TriangleAlert, UserPlus } from "lucide-react";
import { formatAnalyticsAmount } from "@/components/enterprise/professional/finance-design2-controls";
import { FinanceRecordDialog } from "@/components/enterprise/professional/finance-register";
import { NgoProgramPicker, type NgoProgramOption } from "@/components/enterprise/professional/ngo-program-panel";
import { NgoProjectClosurePanel } from "@/components/enterprise/professional/ngo-project-closure-panel";
import { NgoProjectIndicatorsPanel } from "@/components/enterprise/professional/ngo-project-indicators-panel";
import { NgoProjectZonesPanel } from "@/components/enterprise/professional/ngo-project-zones-panel";
import { professionalErpDate, professionalErpEnumLabel, useProfessionalErpLocale, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalLoading } from "@/components/enterprise/professional/professional-erp-ui";
import { dueText, issueTypes, itemName, itemReason, ItemStanding, itemStatusLabel, memberRoles, periodText, ProgressBar, ProjectStanding, projectText, ReasonNote, riskCategories, type ItemKind, type ProjectItem, type ProjectRecord, type TeamMember } from "@/components/enterprise/professional/project-parts";
import { RecordHistory, RecordSection, RecordWords, type RecordChange } from "@/components/enterprise/professional/record-sections";
import { RecordFacts } from "@/components/enterprise/professional/register-parts";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import type { ProjectMoney } from "@/lib/enterprise/projects-assets/project-money";
import { projectIsOpen } from "@/lib/enterprise/projects-assets/project-rules";
import { isNonprofitProjectType } from "@/lib/enterprise/sector-experience";

const minutesText = (locale: ProfessionalErpLocale, minutes: number) => projectText(locale)("time.minutesValue", { hours: Math.floor(minutes / 60), minutes: String(minutes % 60).padStart(2, "0") });

/** Everything that still keeps the project from ending, told before the attempt. */
function Missing({ blockers }: { blockers: NonNullable<ProjectRecord["blockers"]> }) {
  const t = projectText(useProfessionalErpLocale());
  const lines = ([["milestones", "pj.left.milestone", "pj.left.milestones"], ["deliverables", "pj.left.deliverable", "pj.left.deliverables"], ["risks", "pj.left.risk", "pj.left.risks"], ["issues", "pj.left.issue", "pj.left.issues"]] as const)
    .filter(([key]) => blockers[key] > 0).map(([key, one, many]) => t(blockers[key] === 1 ? one : many, { count: blockers[key] }));
  return lines.length ? <div data-project-missing className="rounded-control bg-dtsc-soft px-3 py-2 text-body text-dtsc-ink"><p className="font-semibold">{t("pj.left.title")}</p><p className="mt-0.5">{lines.join(" · ")}</p></div>
    : <p data-project-missing className="text-body text-dtsc-muted">{t("pj.left.nothing")}</p>;
}

function Money({ title, rows }: { title: string; rows: ProjectMoney[] | null }) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  if (!rows?.length) return null;
  return <div className="min-w-0"><h4 className="text-body font-semibold text-dtsc-ink">{title}</h4>
    <ul className="mt-1 grid min-w-0 gap-1 text-body text-dtsc-ink">{rows.map((row) => <li key={row.currency} className="min-w-0 [overflow-wrap:anywhere]"><span className="font-semibold tabular-nums">{formatAnalyticsAmount({ amount: row.total, currencyCode: row.currency }, locale)}</span> <span className="text-meta text-dtsc-muted">{[t(row.count === 1 ? "pj.money.one" : "pj.money.many", { count: row.count }), Number(row.outstanding) > 0 ? t("pj.money.left", { amount: formatAnalyticsAmount({ amount: row.outstanding, currencyCode: row.currency }, locale) }) : t("pj.money.settled")].join(" · ")}</span></li>)}</ul>
  </div>;
}

/** The line of one element, the same in each section of the record. */
function ItemLine({ entry, actions, onOpen }: { entry: ProjectItem; actions: BusinessContextAction[]; onOpen: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  const { item } = entry;
  const name = itemName(entry);
  const what = entry.kind === "MILESTONE" && entry.item.approverName ? t("pj.ms.with", { name: entry.item.approverName }) : entry.kind === "RISK" ? riskCategories.label(locale, entry.item.category) : entry.kind === "ISSUE" ? issueTypes.label(locale, entry.item.issueType) : "";
  return <BusinessListItem title={name} status={<ItemStanding entry={entry} locale={locale} />}
    meta={[dueText(locale, item.dueDate) || t("projects.noDueDate"), item.ownerName, what].filter(Boolean).join(" · ")} description={itemReason(entry) || undefined}
    onOpen={onOpen} openLabel={t("pj.openItem", { name })} actions={actions.length ? <ContextActions label={t("tm.actionsFor", { name })} actions={actions} /> : undefined} />;
}

/** One project: where it stands, what is missing, who leads it, for whom and until when; then what it holds. */
export function ProjectRecordDialog({ organizationId, project, loadingName, error, nonprofit, open, lifecycle, next, actionsFor, teamActions, onOpenItem, onAdd, onAddMember, onProgram, onClose }: {
  organizationId: string; project: ProjectRecord | null; loadingName: string; error: string; nonprofit: boolean; open: boolean;
  lifecycle: BusinessContextAction[]; next?: string; actionsFor: (entry: ProjectItem) => BusinessContextAction[]; teamActions: (member: TeamMember) => BusinessContextAction[];
  onOpenItem: (entry: ProjectItem) => void; onAdd: (kind: ItemKind) => void; onAddMember: () => void; onProgram: (program: NgoProgramOption | null) => Promise<void>; onClose: () => void;
}) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  const ngo = Boolean(nonprofit && project && isNonprofitProjectType(project.projectType));
  const lines = (entries: ProjectItem[], label: string, empty: string) => entries.length
    ? <BusinessList ariaLabel={label}>{entries.map((entry) => <ItemLine key={entry.item.id} entry={entry} actions={actionsFor(entry)} onOpen={() => onOpenItem(entry)} />)}</BusinessList>
    : <p className="text-meta text-dtsc-muted">{empty}</p>;
  const reasonTitle = project?.status === "CANCELLED" ? "pj.why.cancelled" : project?.status === "BLOCKED" ? "pj.why.blocked" : "pj.why.atRisk";
  return <FinanceRecordDialog open={open} wide locale={locale} title={project?.name || loadingName} description={project ? `${professionalErpEnumLabel(locale, "projectType", project.projectType)} · ${project.reference}` : undefined} actions={project ? lifecycle : []} next={next} busy={false} error={error} onClose={onClose}>
    {!project ? error ? null : <ProfessionalLoading /> : <>
      <ProjectStanding project={project} locale={locale} inRecord />
      {project.statusReason ? <ReasonNote title={t(reasonTitle)} danger={project.status === "BLOCKED"}>{project.statusReason}</ReasonNote> : null}
      {project.status === "CANCELLED" ? null : <ProgressBar value={project.progressPercent} label={t("pj.progress")} />}
      {project.blockers ? <Missing blockers={project.blockers} /> : null}
      <RecordFacts facts={[
        { label: t("projects.projectManager"), value: project.ownerName || t("projects.unassigned") },
        { label: t(nonprofit ? "projects.associatedParty" : "projects.client"), value: project.partyName || t(nonprofit ? "projects.noAssociatedParty" : "projects.noClient") },
        { label: t("contracts.period"), value: periodText(locale, project) || t("pj.noDates") },
        ...(project.completedAt ? [{ label: t("pj.completedOn"), value: professionalErpDate(project.completedAt, locale) }] : []),
        ...(project.closedAt ? [{ label: t("pj.closedOn"), value: professionalErpDate(project.closedAt, locale) }] : []),
        ...(project.cancelledAt ? [{ label: t("pj.cancelledOn"), value: professionalErpDate(project.cancelledAt, locale) }] : []),
        ...(project.contract ? [{ label: t("pj.contract"), value: `${project.contract.title} · ${project.contract.reference}` }] : []),
        ...(project.indicativeBudget == null ? [] : [{ label: t("projects.indicativeBudget"), value: project.currency ? formatAnalyticsAmount({ amount: String(project.indicativeBudget), currencyCode: project.currency }, locale) : `${project.indicativeBudget} · ${t("pj.form.noCurrency")}` }]),
        ...(project.budget ? [{ label: t("pj.linkedBudget"), value: `${project.budget.title} · ${project.budget.reference}` }] : project.budgetHidden ? [{ label: t("pj.linkedBudget"), value: t("pj.hidden") }] : []),
        ...(project.department ? [{ label: t("projects.department"), value: (locale === "en" && project.department.labelEn) || project.department.labelFr }] : []),
        ...(project.siteName ? [{ label: t("projects.site"), value: project.siteName }] : []),
        ...(project.approvedMinutes ? [{ label: t("pj.hours"), value: `${minutesText(locale, project.approvedMinutes)}${project.billableMinutes ? ` · ${t("pj.billable", { value: minutesText(locale, project.billableMinutes) })}` : ""}` }] : []),
      ]} />
      {project.description ? <p className="whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{project.description}</p> : null}
      {project.canEdit ? <ActionMenu label={t("pj.add")} align="left" triggerClassName="inline-flex min-h-11 w-fit items-center gap-2 rounded-control border border-dtsc-border bg-dtsc-surface px-4 text-body font-semibold text-dtsc-ink hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" trigger={<><Plus className="size-4" aria-hidden="true" />{t("pj.add")}</>} items={[
        { key: "milestone", label: t("projects.addMilestone"), icon: Flag, onSelect: () => onAdd("MILESTONE") },
        { key: "deliverable", label: t("projects.addDeliverable"), icon: FileCheck2, onSelect: () => onAdd("DELIVERABLE") },
        { key: "risk", label: t("projects.addRisk"), icon: ShieldAlert, onSelect: () => onAdd("RISK") },
        { key: "issue", label: t(ngo ? "pj.is.addNgo" : "pj.is.add"), icon: TriangleAlert, onSelect: () => onAdd("ISSUE") },
        { key: "member", label: t("projects.addMember"), icon: UserPlus, onSelect: onAddMember },
      ]} /> : null}
      <RecordSection title={t("projects.milestonesTitle")} count={project.milestones.length}>{lines(project.milestones.map((item) => ({ kind: "MILESTONE", item })), t("projects.milestonesAria"), t("pj.none.milestones"))}</RecordSection>
      <RecordSection title={t("projects.tabDeliverables")} count={project.deliverables.length}>{lines(project.deliverables.map((item) => ({ kind: "DELIVERABLE", item })), t("projects.deliverablesAria"), t("pj.none.deliverables"))}</RecordSection>
      <RecordSection title={t("pj.risksAndIssues")} count={project.risks.length + project.issues.length}>{lines([...project.risks.map((item) => ({ kind: "RISK" as const, item })), ...project.issues.map((item) => ({ kind: "ISSUE" as const, item }))], t("pj.risksAndIssues"), t("pj.none.risks"))}</RecordSection>
      <RecordSection title={t("projects.team")} count={project.members.length}>
        {project.members.length ? <BusinessList ariaLabel={t("projects.teamAria")}>{project.members.map((member) => { const actions = project.canEdit ? teamActions(member) : []; return <BusinessListItem key={member.id} title={member.employee.displayName} meta={`${memberRoles.label(locale, member.role)} · ${t("pj.team.shareOf", { value: member.allocationPercent || 100 })}`} actions={actions.length ? <ContextActions label={t("tm.actionsFor", { name: member.employee.displayName })} actions={actions} /> : undefined} />; })}</BusinessList> : <p className="text-meta text-dtsc-muted">{t("pj.none.team")}</p>}
      </RecordSection>
      {project.money.customers?.length || project.money.suppliers?.length ? <RecordSection title={t("pj.money.title")}><Money title={t("pj.money.customers")} rows={project.money.customers} /><Money title={t("pj.money.suppliers")} rows={project.money.suppliers} /><p className="text-meta text-dtsc-muted">{t("pj.money.note")}</p></RecordSection> : null}
      {ngo ? <>
        <RecordSection title={t("pj.program")}><ProjectProgram key={`${project.id}:${project.revision}`} organizationId={organizationId} project={project} onSave={onProgram} /></RecordSection>
        {project.actions.length ? <NgoProjectClosurePanel organizationId={organizationId} projectId={project.id} locale={locale} revision={project.revision} /> : null}
        <NgoProjectZonesPanel organizationId={organizationId} projectId={project.id} locale={locale} />
        <NgoProjectIndicatorsPanel organizationId={organizationId} projectId={project.id} locale={locale} />
      </> : null}
      <ProjectHistory key={`${project.id}:${project.revision}`} organizationId={organizationId} projectId={project.id} />
    </>}
  </FinanceRecordDialog>;
}

/** The programme of a nonprofit project, changed by whoever leads the module. */
function ProjectProgram({ organizationId, project, onSave }: { organizationId: string; project: ProjectRecord; onSave: (program: NgoProgramOption | null) => Promise<void> }) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  const [assignedProgram, setAssignedProgram] = useState<NgoProgramOption | null>(project.program ?? null);
  const [busy, setBusy] = useState(false);
  if (!project.actions.length || !projectIsOpen(project.status)) return <p className="text-body text-dtsc-ink">{project.program?.name || t("pj.noProgram")}</p>;
  return <><NgoProgramPicker organizationId={organizationId} locale={locale} value={assignedProgram} onChange={setAssignedProgram} />
    <Button type="button" variant="outline" className="w-fit" disabled={busy || (assignedProgram?.id ?? null) === (project.programId ?? null)} onClick={() => { setBusy(true); void onSave(assignedProgram).finally(() => setBusy(false)); }}>{t("pj.saveProgram")}</Button></>;
}

/** One element of a project, in full, with what can be done on it. `project`: named when the element is read outside its project. */
export function ProjectItemDialog({ entry, open, project, hours, actions, onClose }: { entry: ProjectItem | null; open: boolean; project?: { id: string; name: string } | null; hours?: { approved: number; billable: number }; actions: BusinessContextAction[]; onClose: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  const reason = entry && itemReason(entry);
  const next = ["approve", "accept", "resolve", "complete", "submit"].find((id) => actions.some((action) => action.id === id));
  const kinds = { MILESTONE: "projects.milestone", DELIVERABLE: "pj.deliverable", RISK: "pj.risk", ISSUE: "pj.issue" } as const;
  const status = entry?.item.status;
  const why = status === "CANCELLED" ? "pj.why.removed" : status === "REJECTED" ? "tm.refusedBecause" : status === "CHANGES_REQUESTED" ? "pj.why.changes" : entry?.kind === "ISSUE" ? "pj.is.resolution" : entry?.kind === "RISK" ? "pj.why.closed" : "pj.why.comment";
  return <FinanceRecordDialog open={open && Boolean(entry)} locale={locale} title={entry ? itemName(entry) : ""} description={entry ? `${t(kinds[entry.kind])} · ${entry.item.reference}` : undefined} actions={actions} next={next} busy={false} error="" onClose={onClose}>
    {entry ? <>
      <ItemStanding entry={entry} locale={locale} inRecord />
      {reason ? <ReasonNote title={t(why)} danger={status === "REJECTED"}>{reason}</ReasonNote> : null}
      <RecordFacts facts={[
        ...(project ? [{ label: t("time.project"), value: <Link href={`/enterprise-modules/PROJECTS_SERVICES?project=${encodeURIComponent(project.id)}`} className="font-semibold text-dtsc-blue underline-offset-4 hover:underline">{project.name}</Link> }] : []),
        { label: t("projects.responsible"), value: entry.item.ownerName || t("projects.unassigned") },
        { label: t("projects.dueDate"), value: entry.item.dueDate ? professionalErpDate(entry.item.dueDate, locale) : t("projects.noDueDate") },
        ...(entry.kind === "MILESTONE" ? [{ label: t("projects.approval"), value: entry.item.approverName ? t("pj.ms.with", { name: entry.item.approverName }) : t(entry.item.approvalRequired ? "projects.approvalRequired" : "projects.approvalNotRequired") }] : []),
        ...(entry.kind === "DELIVERABLE" && (entry.item.documentTitle || entry.item.documentHidden) ? [{ label: t("pj.document"), value: entry.item.documentTitle || t("pj.hidden") }] : []),
        ...(hours?.approved ? [{ label: t("pj.hours"), value: `${minutesText(locale, hours.approved)}${hours.billable ? ` · ${t("pj.billable", { value: minutesText(locale, hours.billable) })}` : ""}` }] : []),
        ...(entry.kind === "RISK" ? [
          { label: t("projects.category"), value: riskCategories.label(locale, entry.item.category) || t("pj.other") },
          { label: t("projects.probability"), value: professionalErpEnumLabel(locale, "riskLevel", entry.item.probability) },
          { label: t("projects.impact"), value: professionalErpEnumLabel(locale, "riskLevel", entry.item.impact) },
          { label: t("projects.severity"), value: professionalErpEnumLabel(locale, "riskLevel", entry.item.severity) },
        ] : []),
        ...(entry.kind === "ISSUE" ? [
          { label: t("pj.is.type"), value: issueTypes.label(locale, entry.item.issueType) || t("pj.other") },
          { label: t("pj.is.priority"), value: professionalErpEnumLabel(locale, "priority", entry.item.priority) },
        ] : []),
      ]} />
      {entry.item.description ? <RecordWords title={t(entry.kind === "RISK" || entry.kind === "ISSUE" ? "pj.whatHappens" : "projects.description")}>{entry.item.description}</RecordWords> : null}
      {entry.kind === "RISK" && entry.item.mitigationPlan ? <RecordWords title={t("pj.rk.plan")}>{entry.item.mitigationPlan}</RecordWords> : null}
    </> : null}
  </FinanceRecordDialog>;
}
const FIELDS = {
  name: "pj.form.name", title: "projects.title", description: "projects.description", projectType: "projects.type", businessPartyId: "projects.client", contractId: "pj.contract", ownerUserId: "projects.responsible", departmentId: "projects.department",
  siteId: "projects.site", budgetId: "pj.linkedBudget", currency: "projects.currency", indicativeBudget: "projects.indicativeBudget", startDate: "projects.start", targetEndDate: "pj.plannedEnd", dueDate: "projects.dueDate", approvalRequired: "projects.approval",
  milestoneId: "projects.milestone", documentId: "pj.document", category: "projects.category", probability: "projects.probability", impact: "projects.impact", severity: "projects.severity", mitigationPlan: "pj.rk.plan", issueType: "pj.is.type", priority: "pj.is.priority",
} as const;
/** The former value, when it can be read as it is. A link says only that it changed: its former target may be closed to this person. */
function formerly(locale: ProfessionalErpLocale, { field, from }: RecordChange) {
  if (from == null || from === "") return projectText(locale)("pj.history.empty");
  if (["startDate", "targetEndDate", "dueDate"].includes(field)) return professionalErpDate(String(from), locale);
  if (field === "projectType") return professionalErpEnumLabel(locale, "projectType", String(from));
  if (["probability", "impact", "severity"].includes(field)) return professionalErpEnumLabel(locale, "riskLevel", String(from));
  if (field === "priority") return professionalErpEnumLabel(locale, "priority", String(from));
  if (field === "category") return riskCategories.label(locale, String(from));
  if (field === "issueType") return issueTypes.label(locale, String(from));
  return ["name", "title", "description", "mitigationPlan", "currency", "indicativeBudget"].includes(field) ? String(from) : "";
}
/** What an event says, from its code: the kind of record, then what became of it. */
function happened(locale: ProfessionalErpLocale, type: string) {
  const t = projectText(locale);
  const [, kind = "", what = ""] = /^PROJECT_(?:(MILESTONE|DELIVERABLE|RISK|ISSUE|MEMBER)_)?(.+)$/.exec(type) || [];
  const did = { CREATED: "pj.history.created", UPDATED: "pj.history.updated", ADDED: "pj.history.added", REMOVED: "pj.history.removed", REOPENED: "pj.history.reopened", APPROVAL_CANCELLED: "pj.history.withdrawn", PROGRAM_UPDATED: "pj.history.program" }[what] as Parameters<typeof t>[0] | undefined;
  const noun = { MILESTONE: "projects.milestone", DELIVERABLE: "pj.deliverable", RISK: "pj.risk", ISSUE: "pj.issue", MEMBER: "pj.history.member" }[kind] as Parameters<typeof t>[0] | undefined;
  return `${t(noun || "time.project")} · ${(did ? t(did) : kind && what === "CANCELLED" ? t("pj.removed") : kind ? itemStatusLabel(locale, what) : professionalErpEnumLabel(locale, "projectStatus", what)).toLocaleLowerCase(locale)}`;
}

/** Who changed what on a project. The person in charge of the project itself is its manager. */
function ProjectHistory({ organizationId, projectId }: { organizationId: string; projectId: string }) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  return <RecordHistory endpoint={`/api/enterprise/${organizationId}/projects/${projectId}/history`} say={(entry) => ({ what: happened(locale, entry.type), comment: entry.comment })} former={(change) => formerly(locale, change)}
    field={(name, entry) => { const key = name === "ownerUserId" && entry.type === "PROJECT_UPDATED" ? "projects.projectManager" : FIELDS[name as keyof typeof FIELDS]; return key ? t(key) : name; }} />;
}
