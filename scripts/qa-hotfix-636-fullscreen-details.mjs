import fs from "node:fs";
import { accountingScreen } from "./lib/finance-accounting-screens.mjs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const failures = [];
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

function requireToken(relativePath, source, token, label) {
  if (!source.includes(token)) failures.push(`${relativePath}: ${label}`);
}

function forbidToken(relativePath, source, token, label) {
  if (source.includes(token)) failures.push(`${relativePath}: ${label}`);
}

const detailPath = "components/workspace/fullscreen-entity-detail.tsx";
const reportsPath = "components/enterprise/core-v2/enterprise-reports-workspace.tsx";
const identityPath = "components/enterprise/identity-links/enterprise-identity-user-panel.tsx";
const decisionRoutePath = "app/api/account/identity-links/decision/route.ts";
const accountDecisionPath = "lib/enterprise/identity-links/account-invitation-decision-service.ts";
const accountingPath = "components/enterprise/professional/enterprise-finance-accounting-workspace.tsx";
const accountingDetailPath = "components/enterprise/professional/accounting-record-detail.tsx";
const fiscalYearDetailRoutePath = "app/api/enterprise/[organizationId]/fiscal-years/[fiscalYearId]/route.ts";

for (const relativePath of [detailPath, reportsPath, identityPath, decisionRoutePath, accountDecisionPath, accountingPath, accountingDetailPath, fiscalYearDetailRoutePath]) {
  if (!fs.existsSync(path.join(root, relativePath))) failures.push(`Fichier requis absent: ${relativePath}`);
}

const detail = read(detailPath);
requireToken(detailPath, detail, 'presentation="editor"', "le détail transverse doit utiliser la présentation editor");
requireToken(detailPath, detail, 'data-dtsc-fullscreen-detail', "le détail transverse doit être identifiable par le contrat responsive");
requireToken(detailPath, detail, 'h-[100dvh] w-screen max-w-none rounded-none', "le détail doit être plein écran sur mobile");
requireToken(detailPath, detail, '<ContextActions', "le détail doit exposer le menu contextuel …");

const reports = read(reportsPath);
// #1532: a report opens in the record window shared by every module, and the catalogue is the first question of the form.
requireToken(reportsPath, reports, 'onOpen={() => void open(item.id, nameOf(item))}', "les rapports doivent être ouvrables");
requireToken(reportsPath, reports, '<FinanceRecordDialog', "les rapports doivent utiliser la fiche partagée");
for (const token of ["downloadProfessionalCsv", "downloadProfessionalXlsx", "downloadProfessionalPdfV2"]) {
  requireToken(reportsPath, reports, token, `l’action d’export ${token} doit rester accessible`);
}
const reportForm = read("components/enterprise/professional/report-forms.tsx");
requireToken("components/enterprise/professional/report-forms.tsx", reportForm, 'kinds.map((id)', "chaque rapport du catalogue doit pouvoir être demandé");
requireToken("components/enterprise/professional/report-forms.tsx", reportForm, '`${endpoint}/generate`', "le formulaire doit lancer la génération réelle");

const identity = read(identityPath);
requireToken(identityPath, identity, '<FullscreenEntityDetail', "les relations doivent s’ouvrir en détail plein écran");
requireToken(identityPath, identity, 'onOpen={() => setDetailTarget({ kind: "link", id: link.id })}', "les lignes de relation doivent ouvrir leur fiche par identifiant");
requireToken(identityPath, identity, 'initialLinks.find((link) => link.id === detailTarget.id)', "la fiche doit relire la relation depuis la projection courante");
requireToken(identityPath, identity, 'focusedLink?.id === detailTarget.id', "un lien profond doit être résolu depuis la projection serveur autorisée");
requireToken(identityPath, identity, 'open={detailAvailable}', "une relation disparue de la projection ne doit pas rester affichée");
forbidToken(identityPath, identity, 'setDetailTarget({ kind: "link", link })', "ne pas mémoriser une copie obsolète de la relation");
requireToken(identityPath, identity, 'linkId: selectedLink.id, revision: selectedLink.revision', "une invitation liée au compte doit être décidée depuis sa fiche");
requireToken(identityPath, identity, 'action: "REVOKE"', "la révocation d’une relation active doit rester disponible");
forbidToken(identityPath, identity, 'Ouvrez la notification privée reçue pour retrouver l’action sécurisée', "la liste ne doit plus imposer de retrouver le token URL pour agir");

const decisionRoute = read(decisionRoutePath);
requireToken(decisionRoutePath, decisionRoute, 'acceptAccountBoundEnterpriseIdentityInvitation', "la route doit supporter l’acceptation liée au compte");
requireToken(decisionRoutePath, decisionRoute, 'refuseAccountBoundEnterpriseIdentityInvitation', "la route doit supporter le refus lié au compte");
requireToken(decisionRoutePath, decisionRoute, 'parsed.data.linkId && parsed.data.revision', "la décision sans token doit rester versionnée");

const accountDecision = read(accountDecisionPath);
for (const token of [
  'where: { id: linkId, userId, origin: "ENTERPRISE" }',
  'invitationEmailDigest',
  'digest(normalizeEmail(user.email))',
  'status !== "INVITATION_PENDING"',
  'await expireIdentityInvitationForDecision(link, userId)',
  'revision: link.revision',
]) {
  requireToken(accountDecisionPath, accountDecision, token, `garde de sécurité absente: ${token}`);
}

const identityServicePath = "lib/enterprise/identity-links/service.ts";
const identityService = read(identityServicePath);
const expiry = identityService.slice(identityService.indexOf("export async function expireIdentityInvitationForDecision("), identityService.indexOf("export async function acceptEnterpriseIdentityInvitation("));
for (const token of ['link.status !== "INVITATION_PENDING"', '!link.expiresAt', 'link.expiresAt > new Date()', 'prisma.$transaction(async (tx)', 'updateLinkWithRevision(tx, link', 'invitationTokenDigest: null', 'recordEvent(tx,', 'eventType: "INVITATION_EXPIRED"', '410,']) {
  requireToken(identityServicePath, expiry, token, "garde d’expiration atomique absente: " + token);
}
for (const [start, end] of [["acceptEnterpriseIdentityInvitation", "refuseEnterpriseIdentityInvitation"], ["refuseEnterpriseIdentityInvitation", "approveUserInitiatedIdentityRequest"]]) {
  const decision = identityService.slice(identityService.indexOf("export async function " + start + "("), identityService.indexOf("export async function " + end + "("));
  requireToken(identityServicePath, decision, "await expireIdentityInvitationForDecision(link, userId)", "expiration obligatoire avant " + start);
}

// #1392: the screen reads as tabs, registers and one full-screen form shared with the rest of Finance.
const accounting = accountingScreen();
const accountingRails = read("components/enterprise/professional/professional-erp-ui.tsx");
requireToken(accountingPath, accounting, '<ProfessionalTabs', "les vues Comptabilité doivent passer par le rail partagé");
requireToken(accountingPath, accountingRails, 'data-horizontal-rail', "les rails Comptabilité doivent déclarer leur scroll horizontal local");
requireToken(accountingPath, accounting, '<FilterRail', "les boutons Configurer doivent conserver une largeur mobile lisible");
requireToken(accountingPath, accounting, 'rowKey={(row) => row.id} onRowClick={onOpen}', "les écritures compactes doivent ouvrir leur détail");
requireToken(accountingPath, accounting, 'setRecordDetail({ kind: ', "les objets de configuration doivent ouvrir leur détail");
requireToken(accountingPath, accounting, '<AccountingRecordDetail', "les fiches de configuration doivent utiliser le détail plein écran");
requireToken(accountingPath, accounting, 'presentation={editor ? "editor" : undefined}', "les formulaires comptables doivent utiliser le contrat plein écran mobile");
requireToken(accountingPath, accounting, '<Field label=', "les formulaires comptables doivent utiliser le champ guidé DTSC");
forbidToken(accountingPath, accounting, 'key: "actions"', "les actions d’écriture ne doivent plus être empilées dans une cellule compacte");

const accountingDetail = read(accountingDetailPath);
requireToken(accountingDetailPath, accountingDetail, '/fiscal-years/${currentRecord.id}/open', "la fiche exercice doit utiliser la route canonique d’ouverture");
requireToken(accountingDetailPath, accountingDetail, 'status !== "DRAFT"', "l’action d’ouverture doit rester bornée aux exercices brouillon");
requireToken(accountingDetailPath, accountingDetail, 'capabilities.canOpen !== true', "l’ouverture d’exercice doit dépendre de la capability serveur");
requireToken(accountingDetailPath, accountingDetail, '<FullscreenEntityDetail', "les objets comptables doivent être plein écran");

const fiscalYearDetailRoute = read(fiscalYearDetailRoutePath);
requireToken(fiscalYearDetailRoutePath, fiscalYearDetailRoute, 'const canManage = Boolean(auth.access.capabilities.canManage)', "la capability d’ouverture doit être dérivée de la permission manage côté serveur");
requireToken(fiscalYearDetailRoutePath, fiscalYearDetailRoute, 'canOpen: canManage && item.status === "DRAFT"', "la capability d’ouverture doit combiner permission manage et état DRAFT");

if (failures.length) {
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}
console.log("✅ Hotfix #636: détails plein écran, actions contextuelles, consentement lié au compte et rail Comptabilité vérifiés.");
