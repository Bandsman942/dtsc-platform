"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalHelp, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { deliverableActions, ProjectActDialog, type ProjectAct } from "@/components/enterprise/professional/project-acts";
import { ProjectItemForm } from "@/components/enterprise/professional/project-forms";
import { DELIVERABLE_STATUSES, dueText, ItemStanding, itemStatusLabel, NO_PROJECT_LOOKUPS, projectText, type ListedDeliverable, type ProjectLookups } from "@/components/enterprise/professional/project-parts";
import { ProjectItemDialog } from "@/components/enterprise/professional/project-record";
import { useAddress, useAddressedRecord } from "@/components/enterprise/professional/register-parts";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

/** The deliverables of every project: what waits for a review first, then what is late. */
export function EnterpriseTimeDeliverablesWorkspace({ organizationId, organizationName, definition }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition }) {
  const locale = useProfessionalErpLocale();
  const t = projectText(locale);
  const base = `/api/enterprise/${organizationId}`;
  const [address, changeAddress] = useAddress();
  const [refreshKey, setRefreshKey] = useState(0);
  const [canWrite, setCanWrite] = useState(false);
  const [lookups, setLookups] = useState<ProjectLookups>(NO_PROJECT_LOOKUPS);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [shown, setShown] = useState<ListedDeliverable | null>(null);
  const [form, setForm] = useState<{ editing?: ListedDeliverable } | null>(null);
  const [act, setAct] = useState<ProjectAct | null>(null);
  useToastMessage(message, "error");
  const refresh = useCallback(() => setRefreshKey((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    void professionalRequest<Partial<ProjectLookups>>(`${base}/projects-assets-lookups?module=TIME_DELIVERABLES`)
      .then((body) => { if (active) { setLookups({ ...NO_PROJECT_LOOKUPS, ...body }); setError(""); } })
      .catch((issue) => { if (active) setError(issue instanceof Error ? issue.message : projectText(locale)("projects.selectorsUnavailable")); });
    return () => { active = false; };
  }, [base, locale, refreshKey]);
  // #878: a legacy sector activity sends here to hand in a deliverable, once the server has said this person can write.
  const submits = address.get("activityAction") === "SUBMIT_DELIVERABLE";
  useEffect(() => {
    if (!submits || !canWrite) return;
    changeAddress((params) => params.delete("activityAction"));
    setForm({});
  }, [canWrite, changeAddress, submits]);

  const forget = useAddressedRecord<ListedDeliverable>({ param: "deliverable", entityType: "EnterpriseProjectDeliverable", endpoint: `${base}/deliverables`, onFound: setShown, onMissing: () => { setMessage(""); setMessage(t("common.recordUnavailable")); } });
  const actionsFor = (item: ListedDeliverable): BusinessContextAction[] => deliverableActions(locale, base, item, setAct, () => setForm({ editing: item }));
  const hours = (minutes: number) => t("time.minutesValue", { hours: Math.floor(minutes / 60), minutes: String(minutes % 60).padStart(2, "0") });
  const columns = useMemo<FinanceExportColumn[]>(() => [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.reference || "") },
    { key: "name", labelFr: "Livrable", labelEn: "Deliverable", get: (row) => String(row.name || "") },
    { key: "project", labelFr: "Projet", labelEn: "Project", get: (row) => (row.project as { name?: string } | null)?.name || "" },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => itemStatusLabel(locale, String(row.status || "")) },
    { key: "owner", labelFr: "Responsable", labelEn: "Owner", get: (row) => String(row.ownerName || "") },
    { key: "due", labelFr: "Échéance", labelEn: "Due date", get: (row) => String(row.dueDate || "").slice(0, 10) },
    { key: "approvedMinutes", labelFr: "Minutes approuvées", labelEn: "Approved minutes", get: (row) => Number(row.approvedMinutes || 0) },
    { key: "billableMinutes", labelFr: "Minutes facturables", labelEn: "Billable minutes", get: (row) => Number(row.billableMinutes || 0) },
  ], [locale]);
  const onRead = useCallback((_: Record<string, unknown>, rights: { canWrite: boolean }) => setCanWrite(rights.canWrite), []);

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={locale === "en" ? definition.labelEn : definition.labelFr} primaryAction={canWrite ? <Button className="min-w-11" aria-label={t("projects.newDeliverable")} onClick={() => setForm({})}><Plus aria-hidden="true" /><HeaderActionLabel label={t("projects.newDeliverable")} /></Button> : undefined} />
    {error ? <ProfessionalError message={error} /> : null}
    <HrRegister<ListedDeliverable> kind={{ id: "deliverables", columns }} endpoint={`${base}/deliverables`} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
      title={t("projects.tabDeliverables")} searchLabel={t("pj.dl.search")} onRead={onRead}
      scopes={[{ id: "TO_REVIEW", label: t("pj.yours") }, { id: "LATE", label: t("pj.late") }, { id: "MINE", label: t("pj.mine") }]}
      statuses={DELIVERABLE_STATUSES.map((id) => ({ id, label: itemStatusLabel(locale, id) }))} quick={["TO_REVIEW", "LATE", "MINE"]}
      empty={{ title: t("projects.noDeliverable"), description: t("pj.dl.none") }}
      item={(item) => { const actions = actionsFor(item); return <BusinessListItem key={item.id} title={item.name} status={<ItemStanding entry={{ kind: "DELIVERABLE", item }} locale={locale} />}
        meta={[item.project.name, dueText(locale, item.dueDate) || t("projects.noDueDate")].join(" · ")} description={[item.ownerName, item.approvedMinutes ? t("pj.hoursApproved", { value: hours(item.approvedMinutes) }) : "", item.reference].filter(Boolean).join(" · ")}
        onOpen={() => setShown(item)} openLabel={t("pj.openItem", { name: item.name })} actions={actions.length ? <ContextActions label={t("tm.actionsFor", { name: item.name })} actions={actions} /> : undefined} />; }} />
    <ProfessionalHelp moduleCode="TIME_DELIVERABLES" />

    <ProjectItemDialog entry={shown ? { kind: "DELIVERABLE", item: shown } : null} open project={shown?.project} hours={shown ? { approved: shown.approvedMinutes, billable: shown.billableMinutes } : undefined} actions={shown ? actionsFor(shown) : []} onClose={() => { setShown(null); forget(); }} />
    <ProjectActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={refresh} />
    {form ? <ProjectItemForm organizationId={organizationId} lookups={lookups} kind="DELIVERABLE" project={form.editing ? { id: form.editing.projectId } : undefined} editing={form.editing ? { kind: "DELIVERABLE", item: form.editing } : undefined} onClose={() => setForm(null)} onChanged={refresh} /> : null}
  </ModuleWorkspace>;
}
