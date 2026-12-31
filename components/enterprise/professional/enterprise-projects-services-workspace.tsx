"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceAmountScopes, formatAnalyticsAmount, type FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { NgoProgramPanel, type NgoProgramOption } from "@/components/enterprise/professional/ngo-program-panel";
import { professionalErpEnumLabel, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalHelp, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { itemActions, memberActions, ProjectActDialog, projectLifecycle, type ProjectAct } from "@/components/enterprise/professional/project-acts";
import { ProjectForm, ProjectItemForm, TeamForm } from "@/components/enterprise/professional/project-forms";
import { COMMERCIAL_TYPES, dueText, NO_PROJECT_LOOKUPS, PROJECT_STATUSES, ProjectStanding, projectText, type ItemKind, type ProjectItem, type ProjectLookups, type ProjectRecord, type ProjectRow, type TeamMember } from "@/components/enterprise/professional/project-parts";
import { ProjectItemDialog, ProjectRecordDialog } from "@/components/enterprise/professional/project-record";
import { useAddress } from "@/components/enterprise/professional/register-parts";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessListItem } from "@/components/workspace/business-list";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import type { MonetaryScopes } from "@/lib/enterprise/common/analytics";
import { inventoryQuantityExportValue as exactDecimalExportValue } from "@/lib/enterprise/inventory/quantity-display";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";
import { isNonprofitProjectType, NONPROFIT_PROJECT_TYPES } from "@/lib/enterprise/sector-experience";

type Totals = Partial<MonetaryScopes> & Record<string, unknown>;
type Form = { kind: "project"; editing?: ProjectRecord } | { kind: "item"; type: ItemKind; editing?: ProjectItem } | { kind: "member"; editing?: TeamMember };
/** The links of a notification, of Validations and of the other modules each name one record in their own way. */
const LINKS = { EnterpriseProject: "project", EnterpriseProjectMilestone: "milestone", EnterpriseProjectDeliverable: "deliverable", EnterpriseProjectRisk: "risk", EnterpriseProjectIssue: "issue" } as const;
const ID = /^[A-Za-z0-9_-]{1,191}$/;

/** The portfolio first; then one project, with everything it holds, and one dialog at a time that comes back to it. */
export function EnterpriseProjectsServicesWorkspace({ organizationId, organizationName, definition, sectorCode }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition; sectorCode?: string | null }) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  const nonprofit = sectorCode === "NGO_ASBL";
  const base = `/api/enterprise/${organizationId}`;
  const [address, changeAddress] = useAddress();
  const [refreshKey, setRefreshKey] = useState(0);
  const [canWrite, setCanWrite] = useState(false);
  const [lookups, setLookups] = useState<ProjectLookups>(NO_PROJECT_LOOKUPS);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [projectTypeFilter, setProjectTypeFilter] = useState("");
  const [programFilter, setProgramFilter] = useState<NgoProgramOption | null>(null);
  const [opened, setOpened] = useState<{ id: string; name: string } | null>(null);
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [recordError, setRecordError] = useState("");
  const [shown, setShown] = useState<ProjectItem | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [act, setAct] = useState<ProjectAct | null>(null);
  const request = useRef(0);
  useToastMessage(message, "error");

  useEffect(() => {
    let active = true;
    void professionalRequest<Partial<ProjectLookups>>(`${base}/projects-assets-lookups?module=PROJECTS_SERVICES`)
      .then((body) => { if (active) { setLookups({ ...NO_PROJECT_LOOKUPS, ...body }); setError(""); } })
      .catch((issue) => { if (active) setError(issue instanceof Error ? issue.message : projectText(locale)("projects.selectorsUnavailable")); });
    return () => { active = false; };
  }, [base, locale, refreshKey]);

  const read = useCallback(async (id: string) => {
    const mine = ++request.current;
    setRecordError("");
    try {
      const body = await professionalRequest<{ project: ProjectRecord }>(`${base}/projects/${encodeURIComponent(id)}/overview`);
      if (mine !== request.current) return null;
      setProject(body.project);
      return body.project;
    } catch (issue) {
      if (mine === request.current) setRecordError(issue instanceof Error ? issue.message : projectText(locale)("projects.openFailed"));
      return null;
    }
  }, [base, locale]);
  const open = useCallback((id: string, name = "") => { setProject(null); setShown(null); setOpened({ id, name }); return read(id); }, [read]);

  // A link names the project, or one of its elements: that one opens over its project, which the server finds.
  const kind = (Object.keys(LINKS) as Array<keyof typeof LINKS>).find((entity) => address.get(LINKS[entity]) || (address.get("entityType") === entity && address.get("recordId")));
  const linked = kind ? address.get(LINKS[kind]) || address.get("recordId") || "" : "";
  useEffect(() => {
    if (!kind || !ID.test(linked)) return;
    let active = true;
    void (async () => {
      let projectId = linked;
      if (kind !== "EnterpriseProject") {
        const found = await professionalRequest<{ items: Array<{ id: string }> }>(`${base}/projects?${new URLSearchParams({ holds: linked, page: "1", pageSize: "5" })}`).catch(() => null);
        projectId = found?.items[0]?.id || "";
      }
      if (!active) return;
      const record = projectId ? await open(projectId) : null;
      if (!active) return;
      if (!record) { setOpened(null); setMessage(""); setMessage(projectText(locale)("common.recordUnavailable")); return; }
      const held = elements(record).find((entry) => entry.item.id === linked);
      if (held) setShown(held);
    })();
    return () => { active = false; };
  }, [base, kind, linked, locale, open]);

  const forget = () => { if (kind) changeAddress((params) => ["project", "milestone", "deliverable", "risk", "issue", "recordId", "entityType", "section"].forEach((name) => params.delete(name))); };
  const close = () => { request.current++; setOpened(null); setProject(null); setShown(null); forget(); };
  const changed = () => { setRefreshKey((value) => value + 1); if (opened) void read(opened.id); };
  // A step taken from the foot of a record closes it first. It is put back under the dialog that follows.
  const over = (then: () => void) => () => { const current = opened; const record = project; then(); setOpened(current); setProject(record); setShown(null); };
  const start = (next: ProjectAct) => over(() => setAct(next))();
  const edit = (next: Form) => over(() => setForm(next));

  const ngo = Boolean(nonprofit && project && isNonprofitProjectType(project.projectType));
  const actionsFor = (entry: ProjectItem): BusinessContextAction[] => project ? itemActions(locale, base, project.id, entry, start, edit({ kind: "item", type: entry.kind, editing: entry })) : [];
  const lifecycle: BusinessContextAction[] = project ? [
    ...projectLifecycle(locale, base, project, start),
    ...(project.canEdit ? [{ id: "edit", label: t("pj.edit"), icon: Pencil, onSelect: edit({ kind: "project", editing: project }) }] : []),
  ] : [];
  const next = ["RESUME", "PLAN", "START", "COMPLETE", "CLOSE", "edit"].find((id) => lifecycle.some((action) => action.id === id && !action.disabled));
  async function saveProgram(assignedProgram: NgoProgramOption | null) {
    if (!project) return;
    try { await professionalMutation(`${base}/projects/${project.id}/overview?ngoOperation=program-assignment`, { programId: assignedProgram?.id ?? null, revision: project.revision }, "PATCH"); changed(); }
    catch (issue) { setMessage(""); setMessage(issue instanceof Error ? issue.message : t("hr.actionFailed")); }
  }

  const types = nonprofit ? [...NONPROFIT_PROJECT_TYPES, ...COMMERCIAL_TYPES] : COMMERCIAL_TYPES;
  const typeLabel = (id: string) => professionalErpEnumLabel(locale, "projectType", id);
  const columns = useMemo<FinanceExportColumn[]>(() => [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.reference || "") },
    { key: "name", labelFr: "Projet", labelEn: "Project", get: (row) => String(row.name || "") },
    ...(nonprofit ? [{ key: "program", labelFr: "Programme", labelEn: "Program", get: (row: Record<string, unknown>) => (row.program as NgoProgramOption | null)?.name ?? "" }] : []),
    { key: "type", labelFr: "Type", labelEn: "Type", get: (row) => professionalErpEnumLabel(locale, "projectType", String(row.projectType || "")) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => professionalErpEnumLabel(locale, "projectStatus", String(row.status || "")) },
    { key: "owner", labelFr: "Chef de projet", labelEn: "Project manager", get: (row) => String(row.ownerName || "") },
    { key: "progress", labelFr: "Avancement (%)", labelEn: "Progress (%)", get: (row) => Number(row.progressPercent || 0) },
    { key: "budget", labelFr: "Budget indicatif", labelEn: "Indicative budget", get: (row) => exactDecimalExportValue(String(row.indicativeBudget ?? "")) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currency || "") },
    { key: "target", labelFr: "Fin prévue", labelEn: "Planned end", get: (row) => String(row.targetEndDate || "").slice(0, 10) },
  ], [locale, nonprofit]);
  const applied = [
    ...(projectTypeFilter ? [{ key: "type", label: typeLabel(projectTypeFilter), onRemove: () => setProjectTypeFilter("") }] : []),
    ...(programFilter ? [{ key: "program", label: programFilter.name, onRemove: () => setProgramFilter(null) }] : []),
  ];
  const onRead = useCallback((_: Partial<Totals>, rights: { canWrite: boolean }) => setCanWrite(rights.canWrite), []);
  const dialog = Boolean(form || act);
  const common = { organizationId, lookups, onClose: () => setForm(null), onChanged: changed };

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={locale === "en" ? definition.labelEn : definition.labelFr} primaryAction={canWrite ? <Button className="min-w-11" aria-label={t("projects.newProject")} onClick={() => setForm({ kind: "project" })}><Plus aria-hidden="true" /><HeaderActionLabel label={t("projects.newProject")} /></Button> : undefined} />
    {error ? <ProfessionalError message={error} /> : null}
    <HrRegister<ProjectRow, Totals> kind={{ id: "projects", columns }} endpoint={`${base}/projects`} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
      title={t("projects.portfolio")} searchLabel={t("projects.search")} onRead={onRead}
      scopes={[{ id: "LATE", label: t("pj.late") }, { id: "RISK", label: t("projectStatus.AT_RISK") }, { id: "MINE", label: t("pj.mine") }]}
      statuses={PROJECT_STATUSES.map((id) => ({ id, label: professionalErpEnumLabel(locale, "projectStatus", id) }))} quick={["LATE", "RISK", "MINE"]}
      narrowed={{ params: { projectType: projectTypeFilter, programId: programFilter?.id ?? "" }, applied,
        fields: <Field label={t("projects.type")} help=""><NativeSelect value={projectTypeFilter} onChange={setProjectTypeFilter} items={[{ id: "", label: t("pj.allTypes") }, ...types.map((id) => ({ id, label: typeLabel(id) }))]} /></Field> }}
      empty={{ title: t("projects.noProject"), description: t("pj.none.projects") }}
      item={(row) => <BusinessListItem key={row.id} title={row.name} status={<ProjectStanding project={row} locale={locale} />}
        meta={[dueText(locale, row.targetEndDate) || t("projects.noDueDate"), row.ownerName, row.indicativeBudget != null && row.currency ? formatAnalyticsAmount({ amount: String(row.indicativeBudget), currencyCode: row.currency }, locale) : ""].filter(Boolean).join(" · ")}
        description={[typeLabel(row.projectType), row.program?.name, row.reference].filter(Boolean).join(" · ")} onOpen={() => void open(row.id, row.name)} openLabel={t("pj.openProject", { name: row.name })} />}
      after={(totals) => totals.generalTotals?.length ? <details className="group min-w-0"><summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-control text-body font-semibold text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{t("pj.budgetTotals")}</summary><FinanceAmountScopes totals={totals} locale={locale} statusLabel={(status) => professionalErpEnumLabel(locale, "projectStatus", status)} /></details> : null} />
    {nonprofit ? <NgoProgramPanel organizationId={organizationId} locale={locale} onFilter={setProgramFilter} /> : null}
    <ProfessionalHelp moduleCode="PROJECTS_SERVICES" />

    <ProjectRecordDialog organizationId={organizationId} project={project} loadingName={opened?.name || t("time.project")} error={recordError} nonprofit={nonprofit} open={Boolean(opened) && !dialog && !shown}
      lifecycle={lifecycle} next={next} actionsFor={actionsFor} teamActions={(member) => project ? memberActions(locale, base, project.id, member, start, edit({ kind: "member", editing: member })) : []}
      onOpenItem={setShown} onAdd={(type) => setForm({ kind: "item", type })} onAddMember={() => setForm({ kind: "member" })} onProgram={saveProgram} onClose={close} />
    <ProjectItemDialog entry={shown} open={!dialog} actions={shown ? actionsFor(shown) : []} onClose={() => { setShown(null); forget(); }} />
    <ProjectActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={changed} />
    {form?.kind === "project" ? <ProjectForm {...common} project={form.editing} nonprofit={nonprofit} onCreated={(id) => void open(id)} /> : null}
    {form?.kind === "item" && project ? <ProjectItemForm {...common} kind={form.type} project={project} editing={form.editing} ngo={ngo} /> : null}
    {form?.kind === "member" && project ? <TeamForm {...common} project={project} editing={form.editing} /> : null}
  </ModuleWorkspace>;
}

function elements(project: ProjectRecord): ProjectItem[] {
  return [
    ...project.milestones.map((item) => ({ kind: "MILESTONE" as const, item })), ...project.deliverables.map((item) => ({ kind: "DELIVERABLE" as const, item })),
    ...project.risks.map((item) => ({ kind: "RISK" as const, item })), ...project.issues.map((item) => ({ kind: "ISSUE" as const, item })),
  ];
}
