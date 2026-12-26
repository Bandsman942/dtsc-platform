import { CeoExecutiveSummary } from "@/components/admin/ceo-executive-summary";
import { HrcfoInvoiceList } from "@/components/admin/hrcfo-invoice-list";
import { InternalDepartmentWorkspace } from "@/components/admin/internal-department-workspace";
import { InternalFinanceControls } from "@/components/admin/internal-finance-controls";
import { LegalDashboardSummary } from "@/components/admin/legal-dashboard-summary";
import { OperationsAdminPanel } from "@/components/admin/operations-admin-panel";
import { PayrollApprovalPanel } from "@/components/admin/payroll-approval-panel";
import { PayrollWorkflowPanel } from "@/components/admin/payroll-workflow-panel";
import { WorkSubmissionReviewPanel } from "@/components/admin/work-submission-review-panel";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { getConsoleInternalModulesDataset } from "@/lib/console/console-internal-modules";
import type { ConsoleSectionId } from "@/lib/console/console-routes";
import { translateInternalAdminSystemCopy } from "@/lib/i18n";
import type { ConsoleSectionContext } from "./context";
import { validDate } from "./section-utils";

type DepartmentId = Extract<ConsoleSectionId, "hr-cfo" | "sco" | "coo" | "ceo" | "mpo" | "cto" | "legal">;

/** The seven lines of work of the DTSC team. */
export default async function DepartmentSection({ section: activeSection, user, params, allowedMap, canManage, can }: ConsoleSectionContext) {
  const section = activeSection as DepartmentId;
  const ceoStart = validDate(params.ceoStart) ? params.ceoStart : undefined;
  const ceoEnd = validDate(params.ceoEnd) ? params.ceoEnd : undefined;
  const internal = await getConsoleInternalModulesDataset({
    section, references: [...allowedMap].filter(([, allowed]) => allowed).map(([id]) => id), pageSize: Number(params.pageSize) || 60,
    selectedCeoStart: ceoStart, selectedCeoEnd: ceoEnd,
    ceoStartDate: ceoStart ? new Date(`${ceoStart}T00:00:00+01:00`) : undefined, ceoEndDate: ceoEnd ? new Date(`${ceoEnd}T23:59:59.999+01:00`) : undefined,
  });
  return renderInternalSection(section, internal, canManage, user.locale, ceoStart, ceoEnd, section === "hr-cfo" && await can(CONSOLE_CAPABILITIES.HR_CFO_INVOICES_READ));
}

function renderInternalSection(
  section: DepartmentId,
  data: Awaited<ReturnType<typeof getConsoleInternalModulesDataset>>,
  canManage: boolean,
  locale: string,
  ceoStart?: string,
  ceoEnd?: string,
  canReadHrcfoInvoices = false,
) {
  const copy = (source: string) => translateInternalAdminSystemCopy(locale, source);
  if (section === "hr-cfo") return (
    <InternalDepartmentWorkspace locale={locale} sections={[
      { id: "payroll", titleKey: "payroll", content: <PayrollWorkflowPanel locale={locale} canManage={canManage} embedded /> },
      { id: "invoices", titleKey: "invoices", content: <HrcfoInvoiceList canRead={canReadHrcfoInvoices} /> },
      { id: "treasury", titleKey: "operations", content: <InternalFinanceControls /> },
      { id: "operations", titleKey: "operations", content: <OperationsAdminPanel totals={data.registerTotals} eyebrow={copy("Gestion interne")} title={copy("Opérations HR & CFO")} description={copy("Dossiers RH, budgets, dépenses, comptes et contrôles depuis les moteurs canoniques.")} playbook={["Dossier RH", "Budget", "Dépense", "Validation", "Paiement", "Audit"].map(copy)} datasets={data.hrcfoDatasets.filter((item) => item.id !== "payrolls")} canEdit={canManage} embedded /> },
    ]} />
  );
  if (section === "sco") return (
    <InternalDepartmentWorkspace locale={locale} sections={[
      { id: "operations", titleKey: "supplyChain", content: <OperationsAdminPanel totals={data.registerTotals} eyebrow="Supply Chain Operations" title={copy("Opérations SCO")} description={copy("Fournisseurs, achats, stocks, actifs et logistique.")} playbook={["Besoin", "Budget", "Fournisseur", "Commande", "Réception", "Audit"].map(copy)} datasets={data.scoDatasets} canEdit={canManage} embedded /> },
    ]} />
  );
  if (section === "coo") return (
    <InternalDepartmentWorkspace locale={locale} sections={[
      ...(canManage ? [
        { id: "payroll-approvals", titleKey: "payrollApprovals", content: <PayrollApprovalPanel approverRole="COO" locale={locale} embedded /> },
        { id: "work-approvals", titleKey: "workApprovals", content: <WorkSubmissionReviewPanel reviewerRole="COO" locale={locale} embedded /> },
      ] as const : []),
      { id: "operations", titleKey: "operations", content: <OperationsAdminPanel totals={data.registerTotals} eyebrow="Chief Operating Officer" title={copy("Pilotage COO")} description={copy("Opérations, tâches, demandes, blocages, réunions et rapports.")} playbook={["Cadrage", "Assignation", "Coordination", "Validation", "Rapport"].map(copy)} datasets={data.cooDatasets} canEdit={canManage} embedded /> },
    ]} />
  );
  if (section === "ceo") return (
    <InternalDepartmentWorkspace locale={locale} sections={[
      { id: "executive", titleKey: "executive", content: <CeoExecutiveSummary groups={data.ceoExecutiveGroups} dateStart={ceoStart} dateEnd={ceoEnd} embedded /> },
      ...(canManage ? [
        { id: "payroll-approvals", titleKey: "payrollApprovals", content: <PayrollApprovalPanel approverRole="CEO" locale={locale} embedded /> },
        { id: "work-approvals", titleKey: "workApprovals", content: <WorkSubmissionReviewPanel reviewerRole="CEO" locale={locale} embedded /> },
      ] as const : []),
      { id: "operations", titleKey: "operations", content: <OperationsAdminPanel totals={data.registerTotals} eyebrow="Chief Executive Officer" title={copy("Supervision CEO")} description={copy("Objectifs, décisions, risques et indicateurs réels consolidés.")} playbook={["Synthèse", "Alerte", "Décision", "Arbitrage", "Suivi"].map(copy)} datasets={data.ceoDatasets} canEdit={canManage} embedded /> },
    ]} />
  );
  if (section === "mpo") return (
    <InternalDepartmentWorkspace locale={locale} sections={[
      { id: "operations", titleKey: "projects", content: <OperationsAdminPanel totals={data.registerTotals} eyebrow="Management & Projects Officer" title={copy("MPO — Management & Projets")} description={copy("Projets, livrables, risques, jalons et dépendances.")} playbook={["Cadrage", "Plan", "Livrable", "Risque", "Validation", "Clôture"].map(copy)} datasets={data.mpoDatasets} canEdit={canManage} embedded /> },
    ]} />
  );
  if (section === "cto") return (
    <InternalDepartmentWorkspace locale={locale} sections={[
      { id: "operations", titleKey: "technology", content: <OperationsAdminPanel totals={data.registerTotals} eyebrow="Chief Technical Officer" title={copy("CTO — Technologie & Développement")} description={copy("Projets techniques, qualité, sécurité, API et incidents.")} playbook={["Analyse", "Architecture", "Développement", "Test", "Déploiement", "Documentation"].map(copy)} datasets={data.ctoDatasets} canEdit={canManage} embedded /> },
    ]} />
  );
  return (
    <InternalDepartmentWorkspace locale={locale} sections={[
      { id: "legal-overview", titleKey: "legalOverview", content: <LegalDashboardSummary metrics={data.legalMetrics} charts={data.legalCharts} locale={locale} embedded /> },
      { id: "operations", titleKey: "legalOperations", content: <OperationsAdminPanel totals={data.registerTotals} eyebrow="Legal Advisor" title="Legal Advisor" description={copy("Dossiers, contrats, risques, litiges, documents et échéances.")} playbook={["Demande", "Analyse", "Avis", "Validation", "Arbitrage", "Archivage"].map(copy)} datasets={data.laDatasets} canEdit={canManage} embedded /> },
    ]} />
  );
}
