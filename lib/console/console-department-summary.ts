import { decisionTotals, financialOverview } from "@/lib/console/console-decision-totals";
import type { ConsoleSectionId } from "@/lib/console/console-routes";
import { prisma } from "@/lib/prisma";

/** `link`: the list that holds exactly the records counted. */
export type DepartmentMetric = { label: string; value: string | number; detail: string; link?: { section: ConsoleSectionId; params: Record<string, string> } };
type SummaryGroup = { title: string; description: string; metrics: DepartmentMetric[] };

/** What the CEO and the legal adviser read first. Every figure is counted by the server over all the rows. */
export async function getDepartmentSummary(section: "ceo" | "legal", start?: Date, end?: Date) {
  const executive = section === "ceo";
  const [totals, finance] = await Promise.all([decisionTotals(executive, start, end), executive ? financialOverview(start, end) : null]);
  const legalMetrics: DepartmentMetric[] = [
    { label: "Dossiers ouverts", value: totals.cases, detail: "Dossiers juridiques encore actifs." },
    { label: "Contrats à relire", value: totals.contracts, detail: "Contrats en relecture LA ou à corriger." },
    { label: "Risques critiques", value: totals.risks, detail: "Risques juridiques à escalader." },
    { label: "Arbitrage CEO", value: totals.escalated + totals.escalatedcontracts + totals.escalatedrisks, detail: "Dossiers sensibles nécessitant une décision." },
    { label: "Documents bientôt expirés", value: totals.duedocs, detail: "Échéances documentaires à anticiper." },
    { label: "Demandes en retard", value: totals.overdue, detail: "Demandes internes dépassant l'échéance.", link: { section: "legal", params: { focus: "requests", shown: "late" } } },
    { label: "Litiges ouverts", value: totals.disputes, detail: "Réclamations et litiges en suivi." },
    { label: "Documents archivés", value: totals.archived, detail: "Archives juridiques sécurisées.", link: { section: "legal", params: { focus: "documents", shown: "away" } } },
  ];
  const chart = (title: string, rows: Array<[string | null, number]>) => ({ title,
    items: rows.map(([label, value]) => ({ label: label || "Non renseigné", value })).sort((a,b) => b.value - a.value) });
  const legalCharts = executive ? [] : await Promise.all([
    prisma.legalCase.groupBy({ by: ["status"], _count: { _all: true } }).then(rows => chart("Dossiers juridiques par statut",rows.map(r => [r.status,r._count._all]))),
    prisma.legalCase.groupBy({ by: ["requesterDepartmentName"], _count: { _all: true } }).then(rows => chart("Dossiers par département demandeur",rows.map(r => [r.requesterDepartmentName,r._count._all]))),
    prisma.legalRisk.groupBy({ by: ["riskLevel"], _count: { _all: true } }).then(rows => chart("Risques juridiques par niveau",rows.map(r => [r.riskLevel,r._count._all]))),
    prisma.legalContract.groupBy({ by: ["contractType"], _count: { _all: true } }).then(rows => chart("Contrats par type",rows.map(r => [r.contractType,r._count._all]))),
    prisma.legalRequest.groupBy({ by: ["priority"], _count: { _all: true } }).then(rows => chart("Demandes juridiques par priorité",rows.map(r => [r.priority,r._count._all]))),
    chart("Échéances juridiques à 30 jours",[["Dossiers",totals.duecases],["Contrats",totals.duecontracts],["Documents",totals.duedocs],["Demandes",totals.duerequests]]),
  ]);
  const ceoExecutiveGroups: SummaryGroup[] = !finance ? [] : [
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
        { label: "Collaborateurs", value: totals.employees, detail: "Dossiers RH enregistrés sur la période.", link: { section: "hr-cfo", params: { focus: "employees" } } },
        { label: "Actifs", value: totals.active, detail: "Collaborateurs actifs sur la période." },
        { label: "Masse salariale", value: totals.salaries ? totals.salaries + " USD" : "—", detail: "Rémunération mensuelle théorique des dossiers filtrés." },
        { label: "Postes actifs", value: totals.positions, detail: "Référentiel officiel des postes.", link: { section: "hr-cfo", params: { focus: "positions", status: "ACTIVE" } } },
      ],
    },
    {
      title: "Vue opérationnelle COO",
      description: "Charge opérationnelle, retards, blocages et décisions terrain.",
      metrics: [
        { label: start || end ? "Tâches filtrées" : "Tâches du jour", value: start || end ? totals.tasks : totals.today, detail: "Tâches COO selon la période CEO." },
        { label: "Tâches bloquées", value: totals.blocked, detail: "À débloquer ou escalader.", link: { section: "coo", params: { focus: "tasks", status: "BLOCKED" } } },
        { label: "Opérations critiques", value: totals.operations, detail: "Suivi exécutif recommandé." },
        { label: "Réunions prévues", value: totals.meetings, detail: "Réunions COO planifiées.", link: { section: "coo", params: { focus: "meetings", status: "PLANNED" } } },
      ],
    },
    {
      title: "Vue commerciale et SCO",
      description: "Suivi fournisseurs, achats, stocks, actifs et logistique.",
      metrics: [
        { label: "Fournisseurs", value: totals.vendors, detail: "Référentiel fournisseurs filtré.", link: { section: "sco", params: { focus: "vendors" } } },
        { label: "Achats ouverts", value: totals.purchases, detail: "Demandes d'achat à suivre." },
        { label: "Stocks faibles", value: totals.stock, detail: "Risque opérationnel SCO." },
        { label: "Actifs suivis", value: totals.assets, detail: "Biens matériels affectés ou disponibles.", link: { section: "sco", params: { focus: "assets" } } },
      ],
    },
    {
      title: "Vue consolidée MPO",
      description: "Portefeuille projets, cadrage, livrables, risques et arbitrages CEO.",
      metrics: [
        { label: "Projets MPO", value: totals.projects, detail: "Projets filtrés sur la période CEO.", link: { section: "mpo", params: { focus: "projects" } } },
        { label: "En cadrage", value: totals.scoping, detail: "Besoins et cahiers de charges en préparation.", link: { section: "mpo", params: { focus: "projects", status: "SCOPING" } } },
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
        { label: "Projets techniques", value: totals.technical, detail: "Projets CTO filtrés.", link: { section: "cto", params: { focus: "projects" } } },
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

  return { ceoExecutiveGroups, legalMetrics, legalCharts };
}
