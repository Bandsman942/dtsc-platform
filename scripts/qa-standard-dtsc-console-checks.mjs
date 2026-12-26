import fs from "node:fs";
import { runAudit, iteration07Profiles } from "./standard-iteration-07-audit-utils.mjs";

for (const profile of iteration07Profiles) runAudit(profile, `Itération 07: ${profile}`);

function requireToken(file, token, label) {
  const content = fs.readFileSync(file, "utf8");
  if (!content.includes(token)) {
    console.error(`✗ Console abonnements: ${label} (${file}: ${token})`);
    process.exitCode = 1;
  }
}

// Contrat anti-ambiguïté Billing : la Console doit présenter l'offre commerciale,
// l'abonnement et le niveau de capacité comme trois notions distinctes.
requireToken("lib/console/console-billing.ts", "configuredName: plan.name", "le nom commercial configuré doit rester l'identité de l'offre");
requireToken("lib/console/console-billing.ts", "capabilityLabel: getSaasPlanLabel", "le niveau de capacité doit être exposé séparément");
requireToken("lib/console/console-billing.ts", "planName: offerText(subscription.plan, input.locale).name", "l'abonnement doit afficher l'offre réellement liée");
requireToken("components/admin/billing-plan-manager.tsx", "Offres et niveaux de capacité", "le catalogue doit distinguer offre et capacité");
requireToken("components/admin/billing-plan-manager.tsx", "Audience de l’offre", "l'audience doit être qualifiée comme propriété de l'offre");
requireToken("components/admin/admin-billing-subscriptions.tsx", "Offre commerciale", "la sélection d'abonnement doit nommer l'offre commerciale");
requireToken("components/admin/admin-billing-subscriptions.tsx", "Niveau de capacité", "les abonnements doivent afficher le niveau séparément");
requireToken("app/api/admin/billing-plans/[id]/route.ts", "PLAN_AUDIENCE_IMMUTABLE", "les audiences des offres canoniques doivent être protégées côté serveur");

// Contrat d'expérience module : Administration DTSC doit utiliser le même header moderne
// que les autres workspaces et garder des libellés compréhensibles par l'utilisateur.
requireToken("components/admin/console-section-header.tsx", "ModuleHeader", "Administration DTSC doit utiliser le header de module canonique");
requireToken("components/admin/console-section-header.tsx", "data-admin-modern-module-header", "le nouveau header Administration DTSC doit remplacer visuellement l'ancien");
requireToken("components/admin/console-section-header.tsx", "title={activeLabel}", "le titre du workspace doit refléter la section active");
requireToken("components/admin/console-section-header.tsx", 'translate(locale, "console.title")', "la marque Console doit rester visible dans la navigation");
requireToken("components/admin/console-workspace-shell.tsx", "ModuleWorkspace", "le shell Console doit utiliser le workspace canonique");
requireToken("components/admin/console-spaces-nav.tsx", 'translate(locale, "console.workspace.spaces")', "le menu des espaces doit avoir un libellé utilisateur traduit");
requireToken("components/layout/app-shell.tsx", "<ConsoleSpacesMenu navigation={consoleNavigation} />", "le menu des espaces doit rester visible sur desktop");
requireToken("components/layout/app-shell.tsx", "<ConsoleSpacesBar navigation={consoleNavigation} />", "le menu des espaces doit être la barre du bas sur téléphone");
requireToken("components/admin/console-section-header.tsx", "ContextualUserGuide", "le guide utilisateur doit rester accessible depuis le nouveau header");
requireToken("lib/console/console-routes.ts", "Messages et support", "les espaces Administration DTSC doivent utiliser un libellé métier plutôt qu'un intitulé technique");
requireToken("lib/console/console-routes.ts", "Comptes, droits d’accès, sécurité", "la gestion des accès doit être décrite avec des termes utilisateur");
const consoleRoutes = fs.readFileSync("lib/console/console-routes.ts", "utf8");
if (consoleRoutes.includes("feature flags") || consoleRoutes.includes("pilotage technique")) {
  console.error("✗ Administration DTSC: les descriptions de navigation ne doivent pas exposer de jargon d’implémentation");
  process.exitCode = 1;
}

// Contrat mobile (#1347) : le sélecteur d'espace occupe toute la largeur du menu du compte, sans défilement
// horizontal ; tests/e2e/issue-1264-mobile-navigation.spec.mjs mesure cette largeur. Le menu contient le chrome système :
// sélecteur d'espace → Déconnexion. Depuis #251, la navigation primaire des groupes appartient uniquement à la barre inférieure.
requireToken("components/layout/organization-context-switcher.tsx", 'menu ? "w-full min-w-0"', "le sélecteur mobile doit occuper toute la largeur du menu");
requireToken("components/layout/organization-context-switcher.tsx", 'menu ? "min-h-12"', "le sélecteur mobile doit garder une cible tactile confortable");
requireToken("components/dtsc/mobile-shell.tsx", 'variant="menu"', "le menu du compte doit utiliser le sélecteur en pleine largeur");
const mobileShell = fs.readFileSync("components/dtsc/mobile-shell.tsx", "utf8");
const systemMenuPosition = mobileShell.indexOf("data-mobile-system-menu");
const switcherPosition = mobileShell.indexOf("<OrganizationContextSwitcher");
const signOutPosition = mobileShell.indexOf("<SignOutButton");
const bottomNavPosition = mobileShell.indexOf("data-mobile-bottom-nav");
const primaryGroupMapPosition = mobileShell.indexOf("{groups.map((group) => {");
if (!(systemMenuPosition >= 0 && switcherPosition > systemMenuPosition && signOutPosition > switcherPosition)) {
  console.error("✗ Navigation mobile: le menu du compte doit conserver l’ordre sélecteur d’espace → Déconnexion");
  process.exitCode = 1;
}
if (!(bottomNavPosition >= 0 && primaryGroupMapPosition > bottomNavPosition)) {
  console.error("✗ Navigation mobile: les grands groupes doivent être rendus par la barre inférieure primaire");
  process.exitCode = 1;
}
if (mobileShell.includes("visibleGroups.map") || mobileShell.includes("QuickChip")) {
  console.error("✗ Navigation mobile: la barre supérieure ne doit pas dupliquer les grands groupes de navigation");
  process.exitCode = 1;
}
if (!mobileShell.includes('if (groupCode === "PILOTAGE") return 0')) {
  console.error("✗ Navigation mobile: le compteur global de notifications ne doit pas être dupliqué sur Pilotage");
  process.exitCode = 1;
}

if (!process.exitCode) console.log("✓ DTSC Console iteration 07 quality gate");
