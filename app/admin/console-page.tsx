import { exportHref } from "@/lib/console/console-export";
import { resolveConsoleFocus } from "@/lib/console/console-depth-registry";
import { decisionPage } from "@/lib/console/decision-page";
import { getEmployeePositionCode } from "@/lib/work-prestations";
import { getVisits } from "@/lib/console/console-overview";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { PaymentStatus, TicketPriority, TicketStatus, UserRole, UserStatus } from "@prisma/client";
import { AdminAccessPanel } from "@/components/admin/admin-access-panel";
import { ConsoleAiOverview } from "@/components/admin/console-ai-overview";
import { ConsoleAiMcpPanel } from "@/components/admin/console-ai-mcp-panel";
import { ConsoleAiKnowledgeSecurityPanel } from "@/components/admin/console-ai-knowledge-security-panel";
import { ConsoleAiAlertPanel } from "@/components/admin/console-ai-alert-panel";
import { ConsoleAiConfigurationPanel } from "@/components/admin/console-ai-configuration-panel";
import { ConsoleAiPolicyManager } from "@/components/admin/console-ai-policy-manager";
import { AdminAuditTables } from "@/components/admin/admin-audit-tables";
import { ConsoleSessionsSecurityPanel } from "@/components/admin/console-sessions-security-panel";
import { ConsoleIdentityDialog } from "@/components/admin/console-identity-dialog";
import { ConsoleMfaRecoveryPanel } from "@/components/admin/console-mfa-recovery-panel";
import { ConsoleMfaPolicyPanel } from "@/components/admin/console-mfa-policy-panel";
import { AdminBillingSubscriptions } from "@/components/admin/admin-billing-subscriptions";
import { ManualSubscriptionPaymentsAdmin } from "@/components/admin/manual-subscription-payments-admin";
import { AdminDataTables } from "@/components/admin/admin-data-tables";
import { ConsoleWorkspaceShell } from "@/components/admin/console-workspace-shell";
import { InternalDepartmentWorkspace } from "@/components/admin/internal-department-workspace";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { ConsoleJumpLinks, ConsoleSubsection } from "@/components/admin/console-subsection";
import { AdminOverviewMetrics } from "@/components/admin/admin-overview-metrics";
import { AdminSettingsPanel } from "@/components/admin/admin-settings-panel";
import { listRecentBroadcasts } from "@/lib/mail/broadcast-summary";
import { getNotificationRetentionState } from "@/lib/notification-retention";
import { DtscIdentityPanel } from "@/components/admin/dtsc-identity-panel";
import { resolveDtscIdentity } from "@/lib/identity/dtsc-identity";
import { getDtscIdentityRecord } from "@/lib/identity/get-dtsc-identity";
import { BillingPlanManager } from "@/components/admin/billing-plan-manager";
import { BillingReconciliationControl } from "@/components/admin/billing-reconciliation-control";
import { CeoExecutiveSummary } from "@/components/admin/ceo-executive-summary";
import { ClientOrganizationsPanel } from "@/components/admin/client-organizations-panel";
import { ConsoleFilterBar, ConsoleSelectFilter } from "@/components/admin/console-filter-bar";
import { ConsoleExportLinks } from "@/components/admin/console-export-links";
import { ConsoleSaasOverview } from "@/components/admin/console-saas-overview";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { CreateUserForm } from "@/components/admin/create-user-form";
import { FeatureFlagManager } from "@/components/admin/feature-flag-manager";
import { HrcfoInvoiceList } from "@/components/admin/hrcfo-invoice-list";
import { LegalDashboardSummary } from "@/components/admin/legal-dashboard-summary";
import { NewsletterSubscribersManager } from "@/components/admin/newsletter-subscribers-manager";
import { OperationsAdminPanel } from "@/components/admin/operations-admin-panel";
import { InternalFinanceControls } from "@/components/admin/internal-finance-controls";
import { PayrollApprovalPanel } from "@/components/admin/payroll-approval-panel";
import { PayrollWorkflowPanel } from "@/components/admin/payroll-workflow-panel";
import { PlatformIncidentManager } from "@/components/admin/platform-incident-manager";
import { PromotionalBannerManager } from "@/components/admin/promotional-banner-manager";
import { PublicPublicationsManager } from "@/components/admin/public-publications-manager";
import { SiteMessagesWorkspace } from "@/components/admin/site-messages/site-messages-workspace";
import { SiteContentWorkspace } from "@/components/admin/site-content/site-content-workspace";
import { SiteVisitsChart } from "@/components/admin/site-visits-chart";
import { WorkSubmissionReviewPanel } from "@/components/admin/work-submission-review-panel";
import { AppShell } from "@/components/layout/app-shell";
import { TicketBoard } from "@/components/support/ticket-board";
import { canAccessAdministration, parseAdminRoleAccess, type AdminBlockId } from "@/lib/admin-access";
import { getSession, requireUser } from "@/lib/auth";
import { canAccessAdminSection, canManageAdminSection } from "@/lib/business-roles";
import { getConsoleAuditDataset } from "@/lib/console/console-audit";
import { getConsoleAiDataset } from "@/lib/console/console-ai";
import { getConsoleMcpGovernance } from "@/lib/console/console-ai-mcp";
import { getConsoleAiKnowledgeSecurity } from "@/lib/console/console-ai-knowledge-security";
import { getConsoleAiAlertSnapshot } from "@/lib/ai/governance-alerts";
import { getConsoleAiConfiguration } from "@/lib/console/console-ai-configuration";
import { getConsoleBillingDataset } from "@/lib/console/console-billing";
import { getConsoleAccessDecision, CONSOLE_CAPABILITIES, type ConsoleCapability } from "@/lib/console/console-capabilities";
import { getConsoleInternalModulesDataset } from "@/lib/console/console-internal-modules";
import { getConsoleClientOrganizationsDataset } from "@/lib/console/console-organizations";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { getConsoleOverviewMetrics } from "@/lib/console/console-overview";
import { getConsolePublicationsDataset } from "@/lib/console/console-publications";
import { CONSOLE_SECTION_ADMIN_BLOCK, getConsoleSectionHref, resolveConsoleSection, type ConsoleSectionId } from "@/lib/console/console-routes";
import { getConsoleSupportDataset } from "@/lib/console/console-support";
import { toJsonSafe } from "@/lib/console/console-utils";
import { getConsoleUsersDataset } from "@/lib/console/console-users";
import { getDashboardUrl, getPublicUrl } from "@/lib/domains";
import { env } from "@/lib/env";
import { publicHref } from "@/lib/public-urls";
import { formatUserDateTime } from "@/lib/user-format";
import { translate, translateInternalAdminSystemCopy } from "@/lib/i18n";
import { isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";

type ConsoleSearchParams = Record<string, string | string[] | undefined>;

const sectionIds: ConsoleSectionId[] = [
  "overview", "module-maturity", "access", "platform-settings", "ai-control-center", "promotions", "content", "public-site", "users", "organizations", "subscriptions", "site-messages", "support", "visits", "security-audit", "hr-cfo", "sco", "coo", "ceo", "mpo", "cto", "legal"
];

const readCapability: Partial<Record<ConsoleSectionId, ConsoleCapability>> = {
  overview: CONSOLE_CAPABILITIES.OVERVIEW_READ,
  "module-maturity": CONSOLE_CAPABILITIES.MODULE_MATURITY_READ,
  "platform-settings": CONSOLE_CAPABILITIES.SETTINGS_READ,
  "ai-control-center": CONSOLE_CAPABILITIES.AI_READ,
  promotions: CONSOLE_CAPABILITIES.CONTENT_READ,
  content: CONSOLE_CAPABILITIES.CONTENT_READ,
  "public-site": CONSOLE_CAPABILITIES.CONTENT_READ,
  users: CONSOLE_CAPABILITIES.USERS_READ,
  organizations: CONSOLE_CAPABILITIES.ORGANIZATIONS_READ,
  subscriptions: CONSOLE_CAPABILITIES.SUBSCRIPTIONS_READ,
  support: CONSOLE_CAPABILITIES.SUPPORT_READ,

  "security-audit": CONSOLE_CAPABILITIES.SECURITY_READ,
};
const manageCapability: Partial<Record<ConsoleSectionId, ConsoleCapability>> = {
  "module-maturity": CONSOLE_CAPABILITIES.MODULE_MATURITY_MANAGE,
  "platform-settings": CONSOLE_CAPABILITIES.SETTINGS_MANAGE,
  "ai-control-center": CONSOLE_CAPABILITIES.AI_MANAGE,
  promotions: CONSOLE_CAPABILITIES.CONTENT_MANAGE,
  content: CONSOLE_CAPABILITIES.CONTENT_MANAGE,
  "public-site": CONSOLE_CAPABILITIES.CONTENT_MANAGE,
  users: CONSOLE_CAPABILITIES.USERS_MANAGE,
  organizations: CONSOLE_CAPABILITIES.ORGANIZATIONS_MANAGE,
  subscriptions: CONSOLE_CAPABILITIES.SUBSCRIPTIONS_MANAGE,
  "site-messages": CONSOLE_CAPABILITIES.USERS_MANAGE,
  support: CONSOLE_CAPABILITIES.SUPPORT_MANAGE,
  "security-audit": CONSOLE_CAPABILITIES.SECURITY_MANAGE,
};

export async function DtscConsolePage({ forcedSection, searchParams }: { forcedSection?: string; searchParams: Promise<ConsoleSearchParams> }) {
  const user = await requireUser();
  const session = await getSession();
  if (!isDtscInternalSession(session) || !canAccessAdministration(user.role)) redirect(getDashboardUrl());
  const raw = await searchParams;
  const stringParams = normalizeSearchParams(raw);
  const requested = resolveConsoleSection(forcedSection || stringParams.section || "overview");
  if (!requested.known) redirect(getConsoleSectionHref("overview"));
  if (!forcedSection && stringParams.section && requested.section !== "overview") redirect(getConsoleSectionHref(requested.section, retainedParams(stringParams)));
  if (forcedSection && requested.aliasUsed) redirect(getConsoleSectionHref(requested.section, retainedParams(stringParams)));

  const settings = await getAppSettings();
  const adminRoleAccess = parseAdminRoleAccess(settings.adminRoleAccess);
  const allowedMap = new Map<ConsoleSectionId, boolean>();
  await Promise.all(sectionIds.map(async (id) => {
    if (id === "access" || id === "site-messages") { allowedMap.set(id, user.role === UserRole.ADMIN); return; }
    if (id === "promotions" && user.role !== UserRole.ADMIN && !await canAccessAdminSection(user, "promotions", adminRoleAccess)) {
      allowedMap.set(id, false);
      return;
    }
    const capability = readCapability[id];
    if (capability) { allowedMap.set(id, (await getConsoleAccessDecision({ user, capability, adminRoleAccess })).allowed); return; }
    const block = CONSOLE_SECTION_ADMIN_BLOCK[id];
    allowedMap.set(id, block ? await canAccessAdminSection(user, block, adminRoleAccess) : false);
  }));
  const visibleSections = sectionIds.filter((id) => allowedMap.get(id));
  const activeSection = requested.section;
  if (!visibleSections.length) redirect(getDashboardUrl());
  if (!allowedMap.get(activeSection)) redirect(getConsoleSectionHref(visibleSections[0] || "overview"));

  const activeManageCapability = manageCapability[activeSection];
  const canManage = activeManageCapability
    ? (await getConsoleAccessDecision({ user, capability: activeManageCapability, adminRoleAccess })).allowed
    : Boolean(CONSOLE_SECTION_ADMIN_BLOCK[activeSection] && await canManageAdminSection(user, CONSOLE_SECTION_ADMIN_BLOCK[activeSection] as AdminBlockId, adminRoleAccess));
  const t = (key: string) => translate(user.locale, key);
  const locale = user.locale === "en" ? "en" : "fr";
  // A read-only Console user may open /admin/users but must not be routed into
  // a management-only sub-workspace via an arbitrary ?focus= URL.
  const effectiveFocus = activeSection === "users" && !canManage
    && ["users-create", "users-newsletter"].includes(stringParams.focus || "")
    ? "users-list" : activeSection === "users" && stringParams.focus === "users-newsletter" && user.role !== UserRole.ADMIN ? "users-list" : stringParams.focus || (activeSection === "subscriptions" ? "billing-subscriptions" : activeSection === "users" ? "users-list" : undefined);
  const focus = resolveConsoleFocus(activeSection, effectiveFocus);
  const show = (id: string) => !focus || focus === id;
  const pathname = activeSection === "overview" ? "/admin" : `/admin/${activeSection}`;
  const page = stringParams.page;
  const pageSize = ["10","20","25","50","100"].includes(stringParams.pageSize || "") ? stringParams.pageSize : "25";
  const search = stringParams.search;

  const canExport = ["users","organizations","subscriptions","security-audit"].includes(activeSection)
    && (await getConsoleAccessDecision({ user, capability: CONSOLE_CAPABILITIES.AUDIT_EXPORT, adminRoleAccess })).allowed;
  const interval = { from: stringParams.from, until: stringParams.until };
  const period = parsePeriod(stringParams.period, stringParams.date);

  let content: ReactNode = null;
  if (activeSection === "overview" && !stringParams.group) {
    const overview = await getConsoleOverviewMetrics({ selectedDate: period.selectedDate, selectedPeriod: period.days, visitStart: period.start, visitEnd: period.end, locale });
    const employee = await prisma.hrcfoEmployee.findFirst({ where: { userId: user.id, status: { not: "EXITED" } },
      select: { id: true, position: { select: { code: true } }, positionCode: true, jobTitle: true } });
    const post = employee && getEmployeePositionCode(employee).toLowerCase();
    const position = (post === "ceo" || post === "coo") && allowedMap.get(post) ? post : null;
    const role = position === "ceo" ? "CEO" : "COO";
    const [payroll, work] = employee && position ? await Promise.all([
      decisionPage("payroll", employee.id, role, new URLSearchParams({ status: "PENDING_APPROVAL" })),
      decisionPage("work", employee.id, role, new URLSearchParams({ status: "SUBMITTED" })),
    ]) : [];
    const selectable = (href: string) => allowedMap.get((href.split("?")[0].split("/")[2] || "overview") as ConsoleSectionId);
    const summary = overview.consoleSaasOverview;
    const decisions = await Promise.all(summary.actionQueue.map(async action =>
      selectable(action.href) && Object.values(CONSOLE_CAPABILITIES).some(code => action.capability === code) &&
      (await getConsoleAccessDecision({ user, capability: action.capability as ConsoleCapability, adminRoleAccess })).allowed ? action : null));
    content = <div className="min-w-0">
      <ConsoleSaasOverview {...summary} locale={locale} timezone={user.timezone} security={Boolean(allowedMap.get("security-audit"))} position={position}
        pendingPayroll={payroll?.pagination.total ?? 0} pendingWork={work?.pagination.total ?? 0}
        metrics={summary.metrics.filter(metric => selectable(metric.href))}
        actionQueue={decisions.filter((a): a is NonNullable<typeof a> => Boolean(a)).sort((a,b) => Number(b.priority === "CRITICAL") - Number(a.priority === "CRITICAL"))} />
      <details open={Boolean(focus || stringParams.period || stringParams.date)}><summary className="min-h-11 cursor-pointer border-t border-dtsc-border py-3 text-sm font-bold text-dtsc-ink">{t("console.detailSections.platformIndicators")}</summary>
        <ConsoleSubsection id="platform-indicators" title={t("console.detailSections.platformIndicators")}><AdminOverviewMetrics locale={locale} selectedPeriod={period.days} selectedDate={period.selectedDate} {...overview.overviewMetrics} /></ConsoleSubsection>
      </details>
    </div>;
  } else if (activeSection === "access") {
    content = <AdminAccessPanel access={adminRoleAccess} />;
  } else if (activeSection === "ai-control-center") {
    // The section is already guarded by CONSOLE_AI_READ and DTSC_INTERNAL.
    // This service contains only global, aggregated operational metadata.
    const snapshot = await getConsoleAiDataset({ from: period.start, to: new Date(period.end.getTime() + 1) });
    const configuration = await getConsoleAiConfiguration();
    const knowledgeSecurity = await getConsoleAiKnowledgeSecurity({ from: period.start, to: new Date(period.end.getTime() + 1) });
    const aiAlerts = await getConsoleAiAlertSnapshot({ from: period.start, to: new Date(period.end.getTime() + 1) });
    const [mcp, mcpCapability] = await Promise.all([
      getConsoleMcpGovernance(),
      getConsoleAccessDecision({ user, capability: CONSOLE_CAPABILITIES.MCP_MANAGE, adminRoleAccess }),
    ]);
    content = <div className="min-w-0 space-y-5"><ConsoleAiOverview data={snapshot} locale={locale} days={period.days} /><ConsoleJumpLinks label={t("console.detailSections.jumpNav")} items={[{ id: "ai-models", label: t("console.detailSections.aiModels") }, { id: "ai-connectors", label: t("console.detailSections.aiConnectors") }, { id: "ai-safety", label: t("console.detailSections.aiSafety") }]} />{show("ai-models") && <ConsoleSubsection id="ai-models" title={t("console.detailSections.aiModels")}><div className="space-y-4"><ConsoleAiConfigurationPanel data={configuration} locale={locale} /><ConsoleAiPolicyManager initialPolicy={configuration.policy} providerCodes={configuration.providers.map((provider) => provider.code)} modelCodes={configuration.models.map((model) => model.code)} publicModelCodes={configuration.models.filter((model) => (model.providerCode === "OPENAI" || model.providerCode === "OPENROUTER") && model.credentialConfigured && model.status === "ACTIVE" && (!model.minimumPlan || model.minimumPlan === "STARTER")).map((model) => model.code)} canManage={canManage} locale={locale} /></div></ConsoleSubsection>}{show("ai-connectors") && <ConsoleSubsection id="ai-connectors" title={t("console.detailSections.aiConnectors")}><ConsoleAiMcpPanel initial={mcp} locale={locale} canManage={mcpCapability.allowed} /></ConsoleSubsection>}{show("ai-safety") && <ConsoleSubsection id="ai-safety" title={t("console.detailSections.aiSafety")}><div className="min-w-0 space-y-4"><ConsoleAiKnowledgeSecurityPanel data={knowledgeSecurity} locale={locale} /><ConsoleAiAlertPanel initial={aiAlerts} locale={locale} canManage={canManage} /></div></ConsoleSubsection>}</div>;
  } else if (activeSection === "platform-settings") {
    const flagTerm = { contains: search || "", mode: "insensitive" as const };
    const flagWhere = { OR: [{ code: flagTerm }, { descriptionFr: flagTerm }, { descriptionEn: flagTerm }] };
    const flagPage = simplePagination(show("platform-flags") ? await prisma.featureFlag.count({ where: flagWhere }) : 0, Math.max(1, Math.floor(Number(page) || 1)), Number(pageSize));
    const flags = show("platform-flags") ? await prisma.featureFlag.findMany({
      where: flagWhere, orderBy: [{ environment: "asc" }, { code: "asc" }, { id: "asc" }], skip: (flagPage.page - 1) * flagPage.pageSize, take: flagPage.pageSize,
    }) : [];
    const identityRecord = show("platform-identity") ? await getDtscIdentityRecord() : null;
    const identityAuthor = identityRecord ? await prisma.user.findUnique({ where: { id: identityRecord.updatedById }, select: { name: true } }) : null;
    const publicPage = (path: string) => getPublicUrl(publicHref(path, locale === "en" ? "en" : "fr"));
    content = <div className="space-y-5"><ConsoleJumpLinks label={t("console.detailSections.jumpNav")} items={[{ id: "platform-identity", label: t("console.detailSections.platformIdentity") }, { id: "platform-preferences", label: t("console.detailSections.platformPreferences") }, { id: "platform-flags", label: t("console.detailSections.platformFlags") }]} />{show("platform-identity") && <ConsoleSubsection id="platform-identity" title={t("console.detailSections.platformIdentity")} description={t("console.detailSections.platformIdentityText")}><DtscIdentityPanel key={identityRecord?.revision ?? 0} canEdit={canManage} identity={resolveDtscIdentity(identityRecord?.valuesJson)} revision={identityRecord?.revision ?? 0} lastChange={identityRecord ? { date: formatUserDateTime(identityRecord.updatedAt, user), author: identityAuthor?.name ?? "—" } : null} mailbox={env.DTSC_CONTACT_EMAIL} links={{ contact: publicPage("/contact"), legal: `${publicPage("/conditions-utilisation")}#contact-legal`, about: publicPage("/a-propos") }} /></ConsoleSubsection>}{show("platform-preferences") && <ConsoleSubsection id="platform-preferences" title={t("console.detailSections.platformPreferences")}><AdminSettingsPanel canEdit={canManage} notificationRetention={await getNotificationRetentionState(settings.notificationRetentionDays)} broadcasts={await listRecentBroadcasts()} settings={{ defaultDailyMessageLimit: settings.defaultDailyMessageLimit, defaultDailyTokenLimit: settings.defaultDailyTokenLimit, chatbotEnabled: settings.chatbotEnabled, publicAgentEnabled: settings.publicAgentEnabled, allowNonClientPublicationDrafts: settings.allowNonClientPublicationDrafts, maintenanceMode: settings.maintenanceMode, supportAutoCloseDays: settings.supportAutoCloseDays, allowClientAnnouncements: settings.allowClientAnnouncements, commentEditWindowMinutes: settings.commentEditWindowMinutes, notificationRetentionDays: settings.notificationRetentionDays, signUpOtpEnabled: settings.signUpOtpEnabled, signUpOtpExpirationMinutes: settings.signUpOtpExpirationMinutes }} /></ConsoleSubsection>}{show("platform-flags") && <ConsoleSubsection id="platform-flags" title={t("console.detailSections.platformFlags")}><ConsoleFilterBar locale={locale} userId={user.id} action={pathname} search={search} hidden={{ pageSize, focus: "platform-flags" }} />
      <FeatureFlagManager flags={toJsonSafe(flags)} canManage={canManage} locale={locale} />
      <ConsoleServerPagination locale={locale} focus="platform-flags" pagination={flagPage} pathname={pathname} searchParams={{ search, pageSize }} /></ConsoleSubsection>}</div>;
  } else if (activeSection === "promotions") {
    const paging = parseSimplePaging(page, pageSize, 25);
    const [banners, total] = await Promise.all([prisma.promotionalBanner.findMany({ orderBy: [{ archivedAt: "asc" }, { priority: "desc" }, { createdAt: "desc" }], include: { _count: { select: { dismissals: true } } }, skip: paging.skip, take: paging.take }), prisma.promotionalBanner.count()]);
    const pagination = simplePagination(total, paging.page, paging.take);
    content = <><PromotionalBannerManager banners={toJsonSafe(banners)} canManage={canManage} /><ConsoleServerPagination locale={locale} focus={effectiveFocus} pagination={pagination} pathname={pathname} searchParams={{ pageSize: String(paging.take) }} /></>;
  } else if (activeSection === "public-site") {
    content = <SiteContentWorkspace focus={focus} user={user} canManage={canManage} />;
  } else if (activeSection === "content") {
    const published = stringParams.published === "true" ? true : stringParams.published === "false" ? false : null;
    const dataset = await getConsolePublicationsDataset({ archived: stringParams.published === "archived", page, pageSize, search, published, category: stringParams.category });
    content = <div className="space-y-4"><ConsoleFilterBar locale={locale} userId={user.id} action={pathname} search={search} hidden={{ ...interval, pageSize, focus: effectiveFocus }}><ConsoleSelectFilter locale={locale} name="published" label={t("console.filters.status")} value={stringParams.published} options={[{ value: "true", label: locale === "en" ? "Published" : "Publié" }, { value: "false", label: locale === "en" ? "Draft" : "Brouillon" }, { value: "archived", label: locale === "en" ? "Archived" : "Archivé" }]} /></ConsoleFilterBar><PublicPublicationsManager key={dataset.publicPublications.map(item => item.id + item.updatedAt.toISOString()).join(",")} publications={toJsonSafe(dataset.publicPublications)} currentUserId={user.id} canCreateDrafts={canManage || settings.allowNonClientPublicationDrafts} canPublish={canManage} canDelete={canManage} /><ConsoleServerPagination locale={locale} focus={effectiveFocus} pagination={dataset.pagination} pathname={pathname} searchParams={{ ...interval, open: stringParams.open, search, published: stringParams.published, category: stringParams.category, pageSize }} /></div>;
  } else if (activeSection === "users") {
    const role = isEnumValue(UserRole, stringParams.role) ? stringParams.role as UserRole : undefined;
    const status = isEnumValue(UserStatus, stringParams.status) ? stringParams.status as UserStatus : undefined;
    const dataset = await getConsoleUsersDataset({ page, pageSize, search, role, status, organizationId: stringParams.organizationId });
    content = <div className="space-y-4"><ConsoleFilterBar locale={locale} userId={user.id} action={pathname} search={search} hidden={{ ...interval, pageSize, focus: effectiveFocus }}><ConsoleSelectFilter locale={locale} name="role" label={t("console.filters.role")} value={role} options={Object.values(UserRole).map((value) => ({ value, label: formatEnumLabelForLocale(value, locale) }))} /><ConsoleSelectFilter locale={locale} name="status" label={t("console.filters.status")} value={status} options={Object.values(UserStatus).map((value) => ({ value, label: formatEnumLabelForLocale(value, locale) }))} /></ConsoleFilterBar>{canExport && <ConsoleExportLinks locale={locale} links={[{ href: exportHref("users", stringParams), label: locale === "en" ? "Export users" : "Exporter les utilisateurs" }]} />}{canManage ? <><ConsoleJumpLinks label={t("console.detailSections.jumpNav")} items={[{ id: "users-create", label: t("console.detailSections.createUser") }, ...(user.role === UserRole.ADMIN ? [{ id: "users-newsletter", label: t("console.detailSections.newsletter") }] : []), { id: "users-list", label: t("console.detailSections.userList") }]} />{show("users-create") && <ConsoleSubsection id="users-create" title={t("console.detailSections.createUser")}><CreateUserForm canAssignAdmin={user.role === UserRole.ADMIN} /></ConsoleSubsection>}{user.role === UserRole.ADMIN && show("users-newsletter") && <ConsoleSubsection id="users-newsletter" title={t("console.detailSections.newsletter")}><NewsletterSubscribersManager canManage={canManage} /></ConsoleSubsection>}</> : null}{show("users-list") && <ConsoleSubsection id="users-list" title={t("console.detailSections.userList")}><AdminDataTables users={toJsonSafe(dataset.users)} conversations={[]} tickets={[]} showUsers showActivity={false} canManageUsers={canManage} canManageAdmins={user.role === UserRole.ADMIN} /></ConsoleSubsection>}<ConsoleServerPagination locale={locale} focus={effectiveFocus} pagination={dataset.pagination} pathname={pathname} searchParams={{ ...interval, open: stringParams.open, search, role, status, organizationId: stringParams.organizationId, pageSize }} /></div>;
  } else if (activeSection === "organizations") {
    const dataset = await getConsoleClientOrganizationsDataset({ modules: stringParams.modules, page, pageSize, search, status: stringParams.status, sectorId: stringParams.sectorId, planId: stringParams.planId });
    content = <div className="space-y-4"><ConsoleFilterBar locale={locale} userId={user.id} action={pathname} search={search} hidden={{ ...interval, pageSize, focus: effectiveFocus }}><ConsoleSelectFilter locale={locale} name="status" label={t("console.filters.status")} value={stringParams.status} options={["DRAFT", "PENDING", "ACTIVE", "SUSPENDED", "ARCHIVED"].map((value) => ({ value, label: formatEnumLabelForLocale(value, locale) }))} /></ConsoleFilterBar>{canExport && <ConsoleExportLinks locale={locale} links={[{ href: exportHref("organizations", stringParams), label: locale === "en" ? "Export organizations" : "Exporter les entreprises" }]} />}<ClientOrganizationsPanel canManage={canManage} canBill={canManage && (await getConsoleAccessDecision({ user, capability: CONSOLE_CAPABILITIES.SUBSCRIPTIONS_MANAGE, adminRoleAccess })).allowed} organizations={toJsonSafe(dataset.clientOrganizations)} plans={dataset.billingPlans} sectors={dataset.businessSectors} /><ConsoleServerPagination locale={locale} focus={effectiveFocus} pagination={dataset.pagination} pathname={pathname} searchParams={{ ...interval, open: stringParams.open, search, status: stringParams.status, sectorId: stringParams.sectorId, planId: stringParams.planId, pageSize }} /></div>;
  } else if (activeSection === "subscriptions") {
    const paymentStatus = isEnumValue(PaymentStatus, stringParams.paymentStatus) ? stringParams.paymentStatus as PaymentStatus : undefined;
    const [dataset, reconcileDecision] = await Promise.all([
      getConsoleBillingDataset({ locale, from: stringParams.from, until: stringParams.until, page, paymentPage: stringParams.paymentPage, pageSize, search, status: stringParams.status, planId: stringParams.planId, paymentStatus }),
      getConsoleAccessDecision({ user, capability: CONSOLE_CAPABILITIES.RECONCILE_BILLING, adminRoleAccess }),
    ]);
    content = <div className="space-y-4"><ConsoleFilterBar locale={locale} userId={user.id} action={pathname} search={search} hidden={{ ...interval, pageSize, focus: effectiveFocus }} periodLabel={t("console.reliability.paymentPeriod")} timezone={user.timezone}><ConsoleSelectFilter locale={locale} name="status" label={t("console.filters.status")} value={stringParams.status} options={["ACTIVE", "ATTENTION", "EXPIRING", "NONE", "TRIAL", "PAST_DUE", "PENDING_PAYMENT", "SUSPENDED", "CANCELED", "EXPIRED"].map((value) => ({ value, label: formatEnumLabelForLocale(value, locale) }))} /><ConsoleSelectFilter locale={locale} name="paymentStatus" label={locale === "en" ? "Payment" : "Paiement"} value={paymentStatus} options={Object.values(PaymentStatus).map((value) => ({ value, label: formatEnumLabelForLocale(value, locale) }))} /></ConsoleFilterBar>{canExport && <ConsoleExportLinks locale={locale} links={[{ href: exportHref("payments", { ...stringParams, status: paymentStatus }), label: locale === "en" ? "Export payments" : "Exporter les paiements" }]} />}<BillingReconciliationControl canReconcile={reconcileDecision.allowed} locale={locale} /><div className="space-y-6"><ConsoleJumpLinks label={t("console.detailSections.jumpNav")} items={[{ id: "billing-plans", label: t("console.detailSections.billingPlans") }, { id: "billing-manual", label: t("console.detailSections.billingManual") }, { id: "billing-subscriptions", label: t("console.detailSections.billingSubscriptions") }]} />{show("billing-plans") && <ConsoleSubsection id="billing-plans" title={t("console.detailSections.billingPlans")}><BillingPlanManager plans={dataset.billingPlans} canManage={canManage} locale={user.locale} /></ConsoleSubsection>}{show("billing-manual") && <ConsoleSubsection id="billing-manual" title={t("console.detailSections.billingManual")}><ManualSubscriptionPaymentsAdmin canManage={canManage} currentUserId={user.id} /></ConsoleSubsection>}<ConsoleSubsection id="billing-subscriptions" title={t("console.detailSections.billingSubscriptions")}><AdminBillingSubscriptions canManage={canManage} subscriptions={dataset.organizationSubscriptionItems} plans={dataset.billingPlanOptions} summary={dataset.billingSummary} payments={dataset.paymentAuditItems} />
    <ConsoleServerPagination locale={locale} focus={effectiveFocus} pagination={dataset.paymentPagination} pageKey="paymentPage" pathname={pathname} searchParams={{ ...interval, open: stringParams.open, search, page, status: stringParams.status, planId: stringParams.planId, paymentStatus, pageSize }} /></ConsoleSubsection></div><ConsoleServerPagination locale={locale} focus={effectiveFocus} pagination={dataset.organizationPagination} pathname={pathname} searchParams={{ ...interval, open: stringParams.open, search, status: stringParams.status, planId: stringParams.planId, paymentStatus, pageSize, paymentPage: stringParams.paymentPage }} /></div>;
  } else if (activeSection === "site-messages") {
    content = <SiteMessagesWorkspace user={user} params={{ view: stringParams.view, search, page, message: stringParams.message || stringParams.focusId }} />;
  } else if (activeSection === "support") {
    const status = isEnumValue(TicketStatus, stringParams.status) ? stringParams.status as TicketStatus : undefined;
    const priority = isEnumValue(TicketPriority, stringParams.priority) ? stringParams.priority as TicketPriority : undefined;
    const filters = {page,pageSize,search,status,priority,open:stringParams.open === "1",organizationId:stringParams.organizationId,assignedToDtscUserId:stringParams.assignedTo,overdueOnly:stringParams.overdue==="true",ticketId:stringParams.ticketId||stringParams.focusId,messageId:stringParams.messageId,from:stringParams.from,until:stringParams.until,queue:stringParams.queue,category:stringParams.category,eventPage:stringParams.eventPage};
    const dataset = await getConsoleSupportDataset(filters,{visibility:{},userId:user.id,canManage,staff:true});
    content = <div id="tickets" className="min-w-0 space-y-4"><SupportSummary summary={dataset.summary} locale={locale} /><TicketBoard consoleView dataset={dataset} filters={filters} canManage={canManage} currentUserId={user.id} timezone={user.timezone} locale={locale}/></div>;
  } else if (activeSection === "visits") {
    const overview = await getVisits(period);
    content = <SiteVisitsChart locale={locale} points={overview.visitPoints} selectedPeriod={period.days} selectedDate={period.selectedDate} totalVisits={overview.visitTotal} />;
  } else if (activeSection === "security-audit") {
    const source = ["AUDIT", "API", "WEBHOOK"].includes(stringParams.source || "") ? stringParams.source as "AUDIT" | "API" | "WEBHOOK" : "AUDIT";
    const dataset = await getConsoleAuditDataset({ locale, from: stringParams.from, until: stringParams.until, page, pageSize, search, source, result: stringParams.result, organizationId: stringParams.organizationId, userId: stringParams.userId, statusCode: stringParams.statusCode ? Number(stringParams.statusCode) : null, provider: stringParams.provider, requestId: stringParams.requestId });
    const incidentWhere = stringParams.incidents === "open" ? { status: { notIn: ["RESOLVED","CLOSED"] } } : {};
    const incidentCount = show("security-incidents") ? await prisma.platformIncident.count({ where: incidentWhere }) : 0;
    const incidentPage = simplePagination(incidentCount, Math.max(1, Math.floor(Number(stringParams.incidentPage) || 1)), 25);
    const [incidents, webhookRetryDecision] = await Promise.all([
      incidentCount ? prisma.platformIncident.findMany({ where: incidentWhere, orderBy: [{ status: "asc" }, { startedAt: "desc" }, { id: "desc" }], skip: (incidentPage.page - 1) * 25, take: 25 }) : [],
      getConsoleAccessDecision({ user, capability: CONSOLE_CAPABILITIES.WEBHOOK_RETRY, adminRoleAccess }),
    ]);
    content = <div className="space-y-4"><ConsoleMfaRecoveryPanel locale={locale} canManage={canManage} /><ConsoleMfaPolicyPanel locale={locale} canManage={canManage} /><ConsoleSessionsSecurityPanel locale={locale} canManage={canManage} /><ConsoleFilterBar locale={locale} userId={user.id} action={pathname} search={search} hidden={{ ...interval, pageSize, focus: effectiveFocus }} periodLabel={t("console.reliability.auditPeriod")} timezone={user.timezone}><ConsoleSelectFilter locale={locale} name="source" label={t("console.filters.source")} value={source} options={[{ value: "AUDIT", label: "Audit" }, { value: "API", label: "API" }, { value: "WEBHOOK", label: "Webhook" }]} /></ConsoleFilterBar>{canExport && <ConsoleExportLinks locale={locale} links={[{ href: exportHref("audit", stringParams), label: locale === "en" ? "Export audit" : "Exporter l’audit" }]} />}<ConsoleJumpLinks label={t("console.detailSections.jumpNav")} items={[{ id: "security-incidents", label: t("console.detailSections.incidents") }, { id: "security-traces", label: t("console.detailSections.auditLogs") }]} />{show("security-incidents") && <ConsoleSubsection id="security-incidents" title={t("console.detailSections.incidents")}><PlatformIncidentManager incidents={toJsonSafe(incidents)} canManage={canManage} locale={locale} /><ConsoleServerPagination pageKey="incidentPage" locale={locale} focus="security-incidents" pagination={incidentPage} pathname={pathname} searchParams={{ incidents: stringParams.incidents }} /></ConsoleSubsection>}{show("security-traces") && <ConsoleSubsection id="security-traces" title={t("console.detailSections.auditLogs")}><AdminAuditTables mode="logs" payments={[]} logs={toJsonSafe(dataset.logAuditItems)} canRetryWebhooks={webhookRetryDecision.allowed} /></ConsoleSubsection>}<ConsoleServerPagination locale={locale} focus={effectiveFocus} pagination={dataset.pagination} pathname={pathname} searchParams={{ ...interval, open: stringParams.open, search, source, result: stringParams.result, organizationId: stringParams.organizationId, userId: stringParams.userId, provider: stringParams.provider, requestId: stringParams.requestId, pageSize }} /></div>;
  } else if (isInternalSection(activeSection)) {
    const ceoStart = validDate(stringParams.ceoStart) ? stringParams.ceoStart : undefined;
    const ceoEnd = validDate(stringParams.ceoEnd) ? stringParams.ceoEnd : undefined;
    const invoiceReadDecision = activeSection === "hr-cfo"
      ? await getConsoleAccessDecision({ user, capability: CONSOLE_CAPABILITIES.HR_CFO_INVOICES_READ, adminRoleAccess })
      : null;
    const internal = await getConsoleInternalModulesDataset({ section: activeSection, references: visibleSections, pageSize: Number(stringParams.pageSize) || 60, selectedCeoStart: ceoStart, selectedCeoEnd: ceoEnd, ceoStartDate: ceoStart ? new Date(`${ceoStart}T00:00:00+01:00`) : undefined, ceoEndDate: ceoEnd ? new Date(`${ceoEnd}T23:59:59.999+01:00`) : undefined });
    content = renderInternalSection(
      activeSection,
      internal,
      canManage,
      user.locale,
      ceoStart,
      ceoEnd,
      Boolean(invoiceReadDecision?.allowed),
    );
  }

  return (
    <AppShell user={user}>
      <ConsoleWorkspaceShell
        activeSection={activeSection}
        locale={locale}
        selectedGroup={stringParams.group}
        focus={effectiveFocus}
        searchParams={stringParams}
        sections={visibleSections.map((id) => ({
          id,
          label: t(`console.sections.${id}.label`),
          description: t(`console.sections.${id}.description`),
          href: getConsoleSectionHref(id),
        }))}
      >
        {content}
        <ConsoleIdentityDialog />
      </ConsoleWorkspaceShell>
    </AppShell>
  );
}

function normalizeSearchParams(raw: ConsoleSearchParams) { return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value])) as Record<string, string | undefined>; }
function retainedParams(params: Record<string, string | undefined>) { const next = { ...params }; delete next.section; delete next.page; return next; }
function validDate(value?: string) {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value));
}
function parsePeriod(period?: string, date?: string) {
  const days = [1, 7, 30, 90, 200, 365].includes(Number(period)) ? Number(period) : 30;
  const selectedDate = validDate(date) ? date : undefined;
  const end = selectedDate ? new Date(selectedDate + "T23:59:59.999+01:00") : new Date();
  const day = new Date(end.getTime() + 3600000).toISOString().slice(0, 10);
  const start = new Date(day + "T00:00:00+01:00");
  if (!selectedDate) start.setUTCDate(start.getUTCDate() - days + 1);
  return { days, selectedDate, start, end };
}
function isEnumValue<T extends Record<string, string>>(enumObject: T, value?: string): value is T[keyof T] { return Boolean(value && Object.values(enumObject).includes(value)); }
function isInternalSection(value: ConsoleSectionId): value is Extract<ConsoleSectionId, "hr-cfo" | "sco" | "coo" | "ceo" | "mpo" | "cto" | "legal"> { return ["hr-cfo", "sco", "coo", "ceo", "mpo", "cto", "legal"].includes(value); }
function parseSimplePaging(page?: string, pageSize?: string, defaultSize = 25) { const normalizedPage = Math.max(1, Number(page) || 1); const take = Math.min(100, Math.max(1, Number(pageSize) || defaultSize)); return { page: normalizedPage, take, skip: (normalizedPage - 1) * take }; }
function simplePagination(total: number, page: number, pageSize: number) { const totalPages = Math.max(1, Math.ceil(total / pageSize)); return { page: Math.min(page, totalPages), pageSize, total, totalPages, hasPreviousPage: page > 1, hasNextPage: page < totalPages }; }

function SupportSummary({ summary, locale }: { summary: { open: number; urgent: number; overdue: number; averageResolutionHours: number | null }; locale: "fr" | "en" }) {
  return (
    <ModuleMetrics label={translate(locale, "console.detailSections.supportIndicators")}>
      <ModuleMetric label={translate(locale, "console.detailSections.supportOpen")} value={summary.open} />
      <ModuleMetric label={translate(locale, "console.detailSections.supportUrgent")} value={summary.urgent} />
      <ModuleMetric label={translate(locale, "console.detailSections.supportOverdue")} value={summary.overdue} />
      <ModuleMetric label={translate(locale, "console.detailSections.supportResolution")} value={summary.averageResolutionHours === null ? "—" : `${summary.averageResolutionHours} h`} />
    </ModuleMetrics>
  );
}

function renderInternalSection(
  section: Extract<ConsoleSectionId, "hr-cfo" | "sco" | "coo" | "ceo" | "mpo" | "cto" | "legal">,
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
