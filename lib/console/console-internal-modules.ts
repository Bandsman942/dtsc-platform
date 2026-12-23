import { decisionTotals, financialOverview, hrcfoRegisterFinance } from "./console-decision-totals";
import { getInternalRegisterStatusCounts } from "./internal-register-page";
import { summarizeRegister, taskExecution, type RegisterTotals } from "./register-totals";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatEnumLabel } from "@/lib/labels";
import { buildCeoDatasets, buildCooDatasets, buildCtoDatasets, buildHrcfoDatasets, buildLaDatasets, buildMpoDatasets, buildScoDatasets } from "@/lib/admin-operations";
import { toJsonSafe } from "@/lib/console/console-utils";
import type { ConsoleSectionId } from "@/lib/console/console-routes";

export async function getConsoleInternalModulesDataset({
  ceoEndDate,
  ceoStartDate,
  section,
  references = [],
  pageSize = 60,
  selectedCeoEnd,
  selectedCeoStart,
}: {
  ceoEndDate?: Date;
  ceoStartDate?: Date;
  section: Extract<ConsoleSectionId, "hr-cfo" | "sco" | "coo" | "ceo" | "mpo" | "cto" | "legal">;
  references?: ConsoleSectionId[];
  pageSize?: number;
  selectedCeoEnd?: string;
  selectedCeoStart?: string;
}) {
  const boundedTake = Math.min(Math.max(pageSize, 10), 100);
  const needsPeople = true;
  const loadHrcfo = section === "hr-cfo";
  const loadSco = section === "sco";
  const loadCoo = section === "coo";
  const loadMpo = section === "mpo" || section === "cto";
  const loadCto = section === "cto";
  const loadLegal = section === "legal";
  const [referenceBudgets, referenceMpo, referenceCto, referenceTasks, referencePurchases] = await Promise.all([
    section === "sco" && references.includes("hr-cfo") ? prisma.hrcfoBudget.findMany({ where: { status: { not: "CLOSED" } }, select: { id: true, name: true, ownerDepartment: true, status: true }, orderBy: { name: "asc" }, take: 50 }) : [],
    (section === "sco" || section === "legal") && references.includes("mpo") ? prisma.mpoProject.findMany({ select: { id: true, title: true, status: true }, orderBy: { updatedAt: "desc" }, take: 50 }) : [],
    (section === "sco" || section === "legal") && references.includes("cto") ? prisma.ctoTechnicalProject.findMany({ select: { id: true, title: true, status: true }, orderBy: { updatedAt: "desc" }, take: 50 }) : [],
    section === "sco" && references.includes("coo") ? prisma.cooTask.findMany({ select: { id: true, title: true, status: true }, orderBy: { updatedAt: "desc" }, take: 50 }) : [],
    section === "legal" && references.includes("sco") ? prisma.scoPurchaseRequest.findMany({ select: { id: true, title: true }, orderBy: { updatedAt: "desc" }, take: 50 }) : [],
  ]);
  const [
    hrcfoEmployees,
    hrcfoBudgets,
    hrcfoTransactions,
    hrcfoPayrolls,
    hrcfoDepartments,
    hrcfoAccounts,
    hrcfoPositions,
    hrcfoStaffUsers,
    scoMaterialItems,
    scoVendors,
    scoPurchaseRequests,
    scoInventory,
    scoAssets,
    scoLogistics,
    cooOperations,
    cooTasks,
    cooRecurringTasks,
    cooDepartmentRequests,
    cooBlockers,
    cooMeetings,
    cooMeetingGroups,
    cooWorkflows,
    cooReports,
    ceoObjectives,
    ceoSupervisionLogs,
    mpoProjects,
    mpoRecords,
    ctoProjects,
    ctoRecords,
    legalCases,
    legalContracts,
    legalTemplates,
    legalRisks,
    legalDocuments,
    legalDisputes,
    legalRequests,
    legalReports,
  ] = await Promise.all([
    needsPeople ? prisma.hrcfoEmployee.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadHrcfo ? prisma.hrcfoBudget.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadHrcfo ? prisma.hrcfoExpense.findMany({
      orderBy: { updatedAt: "desc" },
      include: { account: true, department: true, budget: true, invoice: true },
      take: boundedTake,
    }) : Promise.resolve([]),
    loadHrcfo ? prisma.hrcfoPayroll.findMany({
      orderBy: { updatedAt: "desc" },
      include: { employee: true, account: true, budget: true },
      take: boundedTake,
    }) : Promise.resolve([]),
    needsPeople ? prisma.department.findMany({ orderBy: { name: "asc" }, take: boundedTake }) : Promise.resolve([]),
    loadHrcfo ? prisma.financialAccount.findMany({ orderBy: { name: "asc" }, take: boundedTake }) : Promise.resolve([]),
    needsPeople ? prisma.dtscPosition.findMany({ orderBy: [{ hierarchyLevel: "asc" }, { title: "asc" }], take: boundedTake }) : Promise.resolve([]),
    needsPeople ? prisma.user.findMany({
      where: { role: { not: UserRole.CLIENT } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, role: true, status: true },
      take: boundedTake,
    }) : Promise.resolve([]),
    loadSco ? prisma.materialItem.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadSco ? prisma.scoVendor.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadSco ? prisma.scoPurchaseRequest.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadSco ? prisma.scoInventoryItem.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadSco ? prisma.scoAsset.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadSco ? prisma.scoLogisticsEvent.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadCoo ? prisma.cooOperation.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadCoo ? prisma.cooTask.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadCoo ? prisma.cooRecurringTask.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadCoo ? prisma.cooDepartmentRequest.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadCoo ? prisma.cooBlocker.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadCoo ? prisma.cooMeeting.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadCoo ? prisma.collaborationGroup.findMany({ where: { status: "ACTIVE" }, orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadCoo ? prisma.cooWorkflow.findMany({ orderBy: { updatedAt: "desc" }, include: { _count: { select: { shares: true } } }, take: boundedTake }) : Promise.resolve([]),
    loadCoo ? prisma.cooOperationalReport.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    section === "ceo" ? prisma.ceoObjective.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    section === "ceo" ? prisma.ceoSupervisionLog.findMany({ orderBy: { logDate: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadMpo ? prisma.mpoProject.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadMpo ? prisma.mpoProjectRecord.findMany({ orderBy: { updatedAt: "desc" }, include: { project: { select: { title: true } } }, take: boundedTake }) : Promise.resolve([]),
    loadCto ? prisma.ctoTechnicalProject.findMany({ orderBy: { updatedAt: "desc" }, include: { mpoProject: { select: { title: true } } }, take: boundedTake }) : Promise.resolve([]),
    loadCto ? prisma.ctoTechnicalRecord.findMany({ orderBy: { updatedAt: "desc" }, include: { technicalProject: { select: { title: true } }, mpoProject: { select: { title: true } } }, take: boundedTake }) : Promise.resolve([]),
    loadLegal ? prisma.legalCase.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadLegal ? prisma.legalContract.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadLegal ? prisma.legalTemplate.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadLegal ? prisma.legalRisk.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadLegal ? prisma.legalDocument.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadLegal ? prisma.legalDispute.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadLegal ? prisma.legalRequest.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
    loadLegal ? prisma.legalReport.findMany({ orderBy: { updatedAt: "desc" }, take: boundedTake }) : Promise.resolve([]),
  ]);

  const hrcfoDatasets = buildHrcfoDatasets(toJsonSafe({
    employees: hrcfoEmployees,
    budgets: hrcfoBudgets,
    transactions: hrcfoTransactions.map((transaction) => ({
      ...transaction,
      accountName: transaction.account?.name,
      departmentName: transaction.department?.name,
      budgetName: transaction.budget?.name,
      invoiceId: transaction.invoice?.id,
    })),
    payrolls: hrcfoPayrolls.map((payroll) => ({
      ...payroll,
      employeeName: payroll.employee.fullName,
      accountName: payroll.account?.name,
      budgetName: payroll.budget?.name,
    })),
    departments: hrcfoDepartments,
    accounts: hrcfoAccounts,
    positions: hrcfoPositions,
    staffUsers: hrcfoStaffUsers,
  }));
  const scoDatasets = buildScoDatasets(toJsonSafe({
    materialItems: scoMaterialItems,
    employees: hrcfoEmployees,
    vendors: scoVendors,
    purchaseRequests: scoPurchaseRequests,
    inventory: scoInventory,
    assets: scoAssets,
    logistics: scoLogistics,
    departments: hrcfoDepartments,
    budgets: referenceBudgets,
    mpoProjects: referenceMpo,
    ctoProjects: referenceCto,
    cooTasks: referenceTasks,
  }));
  const cooDatasets = buildCooDatasets(toJsonSafe({
    operations: cooOperations,
    tasks: cooTasks,
    recurringTasks: cooRecurringTasks,
    departmentRequests: cooDepartmentRequests,
    blockers: cooBlockers,
    meetings: cooMeetings,
    meetingGroups: cooMeetingGroups,
    workflows: cooWorkflows.map((workflow) => ({ ...workflow, shareCount: workflow._count.shares })),
    reports: cooReports,
    departments: hrcfoDepartments,
    employees: hrcfoEmployees,
  }));
  const ceoDatasets = buildCeoDatasets(toJsonSafe({
    objectives: ceoObjectives,
    supervisionLogs: ceoSupervisionLogs,
    departments: hrcfoDepartments,
    employees: hrcfoEmployees,
  }));
  const mpoDatasets = buildMpoDatasets(toJsonSafe({
    projects: mpoProjects,
    records: mpoRecords.map((record) => ({ ...record, projectTitle: record.project?.title })),
    departments: hrcfoDepartments,
    employees: hrcfoEmployees,
  }));
  const ctoDatasets = buildCtoDatasets(toJsonSafe({
    projects: ctoProjects.map((project) => ({ ...project, mpoProjectTitle: project.mpoProject?.title })),
    records: ctoRecords.map((record) => ({
      ...record,
      technicalProjectTitle: record.technicalProject?.title,
      mpoProjectTitle: record.mpoProject?.title,
    })),
    mpoProjects,
    departments: hrcfoDepartments,
    employees: hrcfoEmployees,
  }));
  const laDatasets = buildLaDatasets(toJsonSafe({
    cases: legalCases,
    contracts: legalContracts,
    templates: legalTemplates,
    risks: legalRisks,
    documents: legalDocuments,
    disputes: legalDisputes,
    requests: legalRequests,
    reports: legalReports,
    departments: hrcfoDepartments,
    employees: hrcfoEmployees,
    mpoProjects: referenceMpo,
    ctoProjects: referenceCto,
    scoPurchaseRequests: referencePurchases,
  }));

  const [totals, finance, statusCounts, registerFinance] = await Promise.all([
    section === "legal" || section === "ceo" ? decisionTotals(section === "ceo", ceoStartDate, ceoEndDate) : null,
    section === "ceo" ? financialOverview(ceoStartDate, ceoEndDate) : null,
    getInternalRegisterStatusCounts(section),
    section === "hr-cfo" ? hrcfoRegisterFinance() : null,
  ]);
  const registerTotals: RegisterTotals = {
    registers: Object.fromEntries(Object.entries(statusCounts).map(([id, rows]) => [id, summarizeRegister(rows)])),
    taskExecution: section === "coo" ? taskExecution(statusCounts.tasks) : null,
    finance: registerFinance,
  };
  const legalMetrics = !totals ? [] : [
    { label: "Dossiers ouverts", value: totals.cases, detail: "Dossiers juridiques encore actifs." },
    { label: "Contrats à relire", value: totals.contracts, detail: "Contrats en relecture LA ou à corriger." },
    { label: "Risques critiques", value: totals.risks, detail: "Risques juridiques à escalader." },
    { label: "Arbitrage CEO", value: totals.escalated + totals.escalatedcontracts + totals.escalatedrisks, detail: "Dossiers sensibles nécessitant une décision." },
    { label: "Documents bientôt expirés", value: totals.duedocs, detail: "Échéances documentaires à anticiper." },
    { label: "Demandes en retard", value: totals.overdue, detail: "Demandes internes dépassant l'échéance." },
    { label: "Litiges ouverts", value: totals.disputes, detail: "Réclamations et litiges en suivi." },
    { label: "Documents archivés", value: totals.archived, detail: "Archives juridiques sécurisées." },
  ];
  const chart = (title: string, rows: Array<[string | null, number]>) => ({ title,
    items: rows.map(([label, value]) => ({ label: label ? formatEnumLabel(label) : "Non renseigné", value })).sort((a,b) => b.value - a.value) });
  const legalCharts = section !== "legal" || !totals ? [] : await Promise.all([
    prisma.legalCase.groupBy({ by: ["status"], _count: { _all: true } }).then(rows => chart("Dossiers juridiques par statut",rows.map(r => [r.status,r._count._all]))),
    prisma.legalCase.groupBy({ by: ["requesterDepartmentName"], _count: { _all: true } }).then(rows => chart("Dossiers par département demandeur",rows.map(r => [r.requesterDepartmentName,r._count._all]))),
    prisma.legalRisk.groupBy({ by: ["riskLevel"], _count: { _all: true } }).then(rows => chart("Risques juridiques par niveau",rows.map(r => [r.riskLevel,r._count._all]))),
    prisma.legalContract.groupBy({ by: ["contractType"], _count: { _all: true } }).then(rows => chart("Contrats par type",rows.map(r => [r.contractType,r._count._all]))),
    prisma.legalRequest.groupBy({ by: ["priority"], _count: { _all: true } }).then(rows => chart("Demandes juridiques par priorité",rows.map(r => [r.priority,r._count._all]))),
    chart("Échéances juridiques à 30 jours",[["Dossiers",totals.duecases],["Contrats",totals.duecontracts],["Documents",totals.duedocs],["Demandes",totals.duerequests]]),
  ]);
  const ceoExecutiveGroups = !finance || !totals ? [] : [
    {
      title: "Vue financière synthétique",
      description: "Chiffres issus des transactions validées ou payées, hors brouillons.",
      metrics: [
        { label: "Encaissements d’abonnements", value: finance.receipts, detail: "Paiements identifiés par leur origine. Les autres entrées restent en trésorerie." },
        { label: "Entrées", value: finance.incoming, detail: "Transactions d'entrée impactantes." },
        { label: "Sorties", value: finance.outgoing, detail: "Transactions de sortie impactantes." },
        { label: "Solde comptes", value: finance.balances, detail: "Solde courant des comptes rapprochés par devise, hors filtre de période." },
        { label: "Comptes à vérifier", value: finance.unresolved, detail: "Devise manquante ou rapprochement requis." },
      ],
    },
    {
      title: "Vue RH synthétique",
      description: "Lecture capital humain, paie et postes officiels DTSC.",
      metrics: [
        { label: "Collaborateurs", value: totals.employees, detail: "Dossiers RH enregistrés sur la période." },
        { label: "Actifs", value: totals.active, detail: "Collaborateurs actifs sur la période." },
        { label: "Masse salariale", value: totals.salaries ? totals.salaries + " USD" : "—", detail: "Rémunération mensuelle théorique des dossiers filtrés." },
        { label: "Postes actifs", value: totals.positions, detail: "Référentiel officiel des postes." },
      ],
    },
    {
      title: "Vue opérationnelle COO",
      description: "Charge opérationnelle, retards, blocages et décisions terrain.",
      metrics: [
        { label: selectedCeoStart || selectedCeoEnd ? "Tâches filtrées" : "Tâches du jour", value: selectedCeoStart || selectedCeoEnd ? totals.tasks : totals.today, detail: "Tâches COO selon la période CEO." },
        { label: "Tâches bloquées", value: totals.blocked, detail: "À débloquer ou escalader." },
        { label: "Opérations critiques", value: totals.operations, detail: "Suivi exécutif recommandé." },
        { label: "Réunions prévues", value: totals.meetings, detail: "Réunions COO planifiées." },
      ],
    },
    {
      title: "Vue commerciale et SCO",
      description: "Suivi fournisseurs, achats, stocks, actifs et logistique.",
      metrics: [
        { label: "Fournisseurs", value: totals.vendors, detail: "Référentiel fournisseurs filtré." },
        { label: "Achats ouverts", value: totals.purchases, detail: "Demandes d'achat à suivre." },
        { label: "Stocks faibles", value: totals.stock, detail: "Risque opérationnel SCO." },
        { label: "Actifs suivis", value: totals.assets, detail: "Biens matériels affectés ou disponibles." },
      ],
    },
    {
      title: "Vue consolidée MPO",
      description: "Portefeuille projets, cadrage, livrables, risques et arbitrages CEO.",
      metrics: [
        { label: "Projets MPO", value: totals.projects, detail: "Projets filtrés sur la période CEO." },
        { label: "En cadrage", value: totals.scoping, detail: "Besoins et cahiers de charges en préparation." },
        { label: "Attente CTO / budget / SCO", value: totals.dependencies, detail: "Dépendances nécessitant suivi." },
        { label: "Bloqués ou en retard", value: totals.delayed, detail: "Arbitrage ou relance possible." },
        { label: "Livrables validés", value: totals.delivered, detail: "Livrables MPO validés." },
        { label: "Risques critiques", value: totals.critical, detail: "Projets stratégiques ou critiques." },
      ],
    },
    {
      title: "Vue consolidée CTO",
      description: "Delivery technique, incidents, sécurité, production, documentation et besoins techniques.",
      metrics: [
        { label: "Projets techniques", value: totals.technical, detail: "Projets CTO filtrés." },
        { label: "Analyse / développement / test", value: totals.pipeline, detail: "Pipeline technique actif." },
        { label: "Production", value: totals.production, detail: "Solutions en production." },
        { label: "Bloqués techniques", value: totals.blockedprojects + totals.blockedrecords, detail: "Blocages à arbitrer." },
        { label: "Bugs / incidents critiques", value: totals.incidents, detail: "Incidents techniques critiques." },
        { label: "Documentation", value: totals.documentation, detail: "Documents techniques disponibles." },
      ],
    },
    {
      title: "Vue consolidée LA",
      description: "Dossiers, contrats, risques, litiges, demandes internes et confidentialité juridique.",
      metrics: [
        { label: "Dossiers ouverts", value: totals.cases, detail: "Dossiers LA actifs." },
        { label: "Contrats en relecture", value: totals.contracts, detail: "Contrats à suivre." },
        { label: "Risques élevés / critiques", value: totals.elevated, detail: "Exposition juridique importante." },
        { label: "Litiges ouverts", value: totals.disputes, detail: "Litiges et réclamations actifs." },
        { label: "Demandes en retard", value: totals.overdue, detail: "Demandes juridiques dépassées." },
        { label: "Documents sensibles", value: totals.sensitive, detail: "Documents LA à confidentialité renforcée." },
      ],
    },
  ];

  return {
    registerTotals,
    ceoDatasets,
    ceoExecutiveGroups,
    cooDatasets,
    ctoDatasets,
    hrcfoDatasets,
    laDatasets,
    legalCharts,
    legalMetrics,
    mpoDatasets,
    scoDatasets,
  };
}
