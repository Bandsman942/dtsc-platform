import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const failures = [];
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const standardPages = [
  "app/dashboard/page.tsx",
  "app/notifications/page.tsx",
  "app/announcements/page.tsx",
  "app/company/page.tsx",
  "app/billing/page.tsx",
  "app/support/page.tsx",
  "app/settings/page.tsx",
  "app/profile/page.tsx",
];

for (const page of standardPages) {
  const content = read(page);
  const dashboardBody = page === "app/dashboard/page.tsx" && content.includes("<AdaptiveDashboard")
    ? read("components/dashboard/adaptive-dashboard.tsx") : "";
  expect(content.includes("ModuleWorkspace"), `${page}: ModuleWorkspace absent`);
  expect(content.includes("ModuleHeader"), `${page}: ModuleHeader absent`);
  expect(content.includes("ModuleContent") || dashboardBody.includes("<ModuleContent"), `${page}: ModuleContent absent`);
  expect(content.includes("ModuleSection"), `${page}: ModuleSection absent`);
}

const metrics = read("components/workspace/module-metrics.tsx");
for (const token of ["touch-pan-x", "snap-mandatory", "flex-nowrap", "overflow-x-auto", "lg:grid"]) {
  expect(metrics.includes(token), `ModuleMetrics: contrat mobile manquant ${token}`);
}
expect(!metrics.includes("sm:grid"), "ModuleMetrics: le rail mobile ne doit pas devenir une grille dès sm");

const notificationList = read("components/notifications/notification-list.tsx");
const notificationTargets = read("lib/notification-targets.ts");
const notificationService = read("lib/notifications.ts");
expect(notificationList.includes("activateNotification") && notificationList.includes("router.push(targetFor(notification))"), "Notifications: le clic principal doit ouvrir la cible");
const notificationPage = read("app/notifications/page.tsx");
const notificationCopyFr = JSON.parse(read("locales/experience.fr.json")).notificationCenter;
const notificationCopyEn = JSON.parse(read("locales/experience.en.json")).notificationCenter;
expect(notificationList.includes("copy.open") && Boolean(notificationCopyFr?.open) && Boolean(notificationCopyEn?.open), "Notifications: libellé d’ouverture précise FR/EN absent");
expect(notificationPage.includes('presentation="inline"') && notificationPage.includes("notificationFilterWhere(filter)") && notificationPage.includes("count({where})") && !notificationList.includes("useSmartList"), "Notifications: filtre serveur et pagination unique obligatoires");
expect(notificationTargets.includes("announcementNotificationTarget") && notificationTargets.includes("supportNotificationTarget") && notificationTargets.includes("publicationNotificationTarget"), "Notifications: builders de cibles précises absents");
expect(notificationService.includes("normalizeNotificationTarget") && notificationService.includes("resolvedTargetUrl"), "Notifications: normalisation centrale des cibles absente");

const announcementRoute = read("app/api/announcements/route.ts");
const announcementComments = read("app/api/announcements/[id]/comments/route.ts");
const supportRoute = read("app/api/support/tickets/route.ts");
const supportMessages = read("app/api/support/tickets/[id]/messages/route.ts");
const publicationComments = read("app/api/publications/[id]/comments/route.ts");
const announcementNotifications = read("lib/announcement-notifications.ts");
expect(announcementRoute.includes("enqueueAnnouncementPublication(tx, created)") && announcementNotifications.includes("announcementNotificationTarget(announcement.id)") && announcementNotifications.includes("tx.notification.createMany") && announcementNotifications.includes("tx.enterpriseDomainEvent.createMany"), "Annonce: notification de création non ciblée");
expect(announcementComments.includes("announcementNotificationTarget(announcement.id, comment.id)"), "Annonce: notification de commentaire non ciblée");
expect(supportRoute.includes("supportNotificationTarget(ticket.id)"), "Support: notification de ticket non ciblée");
expect(supportMessages.includes("supportNotificationTarget(ticket.id, message.id)"), "Support: notification de message non ciblée");
expect(publicationComments.includes("publicationNotificationTarget(publication.slug, comment.id)"), "Publication: notification de commentaire non ciblée");

const collapsibleThread = read("components/workspace/collapsible-thread.tsx");
const activityDetail = read("components/activities/activity-detail.tsx");
const enterpriseCore = read("components/enterprise/enterprise-core-workspace.tsx");
const announcementWall = read("components/announcements/announcement-wall.tsx");
const publicationEngagement = read("components/public/publication-engagement.tsx");
expect(collapsibleThread.includes("data-collapsible-thread") && collapsibleThread.includes("aria-expanded"), "Commentaires: primitive repliable accessible absente");
expect(activityDetail.includes("<CollapsibleThread"), "Commentaires Activités: repli absent");
expect(enterpriseCore.includes("<CollapsibleThread"), "Commentaires Enterprise Core: repli absent");
expect(announcementWall.includes("openCommentIds"), "Commentaires Annonces: repli existant perdu");
expect(publicationEngagement.includes("commentsOpen"), "Commentaires Publications: repli existant perdu");

const mediaEnhancer = read("components/announcements/announcement-media-enhancer.tsx");
const announcementsPage = read("app/announcements/page.tsx");
const announcementDetail = read("app/announcements/[id]/page.tsx");
expect(mediaEnhancer.includes("createPortal") && mediaEnhancer.includes("MAX_ZOOM") && mediaEnhancer.includes("object-contain"), "Annonces: visionneuse haute résolution absente");
expect(announcementsPage.includes("AnnouncementMediaEnhancer") && announcementsPage.includes("data-announcement-media-root"), "Annonces: visionneuse non montée dans le fil");
expect(announcementDetail.includes("AnnouncementDeepLinkActivator") && announcementDetail.includes("AnnouncementMediaEnhancer"), "Annonce ciblée: focus commentaire ou visionneuse absent");

const packageJson = read("package.json");
expect(packageJson.includes("qa:standard-experience"), "package.json: script qa:standard-experience absent");
expect(packageJson.includes("qa-standard-experience-checks.mjs"), "package.json: quality gate standard experience absent de qa:regression");

// #1264: guard the always-visible launcher and shared section return contract.
const launcher = read("app/modules/page.tsx");
const launcherGrid = read("components/workspace/module-navigation-grid.tsx");
const workspace = read("components/workspace/module-workspace.tsx");
const mobileStability = read("app/mobile-stability.css");
expect(launcher.includes("data-module-launcher-group") && launcher.includes('variant="launcher"') && !launcher.includes("<Accordion"), "Module hub: authorized subgroups must be directly visible");
expect(launcher.includes("standardCodeAllowed") && launcher.includes("resolveEnterpriseModuleAccess") && launcher.includes("enterpriseModules.find"), "Module hub: access resolution must stay server-side");
expect(launcherGrid.includes("data-module-launcher-icon") && launcherGrid.includes("LAUNCHER_TONES") && launcherGrid.includes("flex flex-wrap items-start") && launcherGrid.includes("data-module-launcher-word") && mobileStability.includes("min-width: min-content") && mobileStability.includes("container-type: inline-size"), "Module hub: compact responsive color-coded launcher missing");
expect(workspace.includes("data-workspace-section-return-dock") && workspace.includes("sticky bottom-0") && workspace.includes("safe-area-inset-bottom") && workspace.includes("data-workspace-section-back"), "Workspace: safe area return dock missing");
// #1347: the return sits in the header, which clears the notch on three sides. While typing, only the section dock steps aside.
expect(/\[data-mobile-top-nav\],\s*\[data-app-desktop-header\],\s*\[data-support-header\] \{\s*padding-top: env\(safe-area-inset-top/.test(mobileStability) && /\[data-mobile-top-nav\] \{\s*padding-right: max\([^;]*safe-area-inset-right[^;]*;\s*padding-left: max\([^;]*safe-area-inset-left/.test(mobileStability), "Mobile contextual return: header safe areas missing");
expect(mobileStability.includes('html[data-dtsc-mobile-input="active"] [data-workspace-section-return-dock]') && !/data-dtsc-mobile-input="active"\][^{]*data-(?:app-header-back|contextual-module-back|mobile-top-nav)/.test(mobileStability), "Mobile contextual return: it must stay reachable while typing");

// #1266: preserve the authorized ERP catalogue and its Finance subsections without disclosure.
const erpLauncher = read("app/enterprise-modules/page.tsx");
expect(erpLauncher.includes("data-erp-module-launcher") && erpLauncher.includes('variant="launcher"') && !erpLauncher.includes("<ModuleSection"), "ERP catalog must be directly visible");
expect(erpLauncher.includes("getEnterpriseNavigationModules(organizationId, user.id, user.locale)") && erpLauncher.includes("hasEnterpriseSelfHrModule") && erpLauncher.includes("FINANCE_NAVIGATION_SECTIONS.map") && erpLauncher.includes("<EnterpriseQuickAccess"), "ERP catalog must preserve canonical authorization, HR, Finance and quick access");
expect(mobileStability.includes("[data-module-launcher-word]") && mobileStability.includes("white-space: nowrap") && mobileStability.includes("hyphens: none"), "Launcher must not split words");

const relationsPage = read("app/enterprise-links/page.tsx");
const relationsPanel = read("components/enterprise/identity-links/enterprise-identity-user-panel.tsx");
expect(!relationsPage.includes("<h1") && !relationsPage.includes("<ModuleHeader") && relationsPage.includes("<EnterpriseIdentityUserPanel"), "Company relationships: route must not duplicate the panel header");
expect((relationsPanel.match(/<ModuleHeader\b/g) || []).length === 1 && relationsPanel.includes('href="/help/standard?guide=company-relationships"') && relationsPanel.includes("primaryAction={("), "Company relationships: one shared header with guide action");

if (failures.length) {
  console.error(`Standard experience QA failed:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}

console.log("Standard experience QA passed: standard workspaces, horizontal KPI rail, exact notification targets, collapsible comments and announcement media viewer are guarded.");
