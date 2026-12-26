import { AdminAuditTables } from "@/components/admin/admin-audit-tables";
import { ConsoleActivePeriod } from "@/components/admin/console-active-period";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleMfaPolicyPanel } from "@/components/admin/console-mfa-policy-panel";
import { ConsoleMfaRecoveryPanel } from "@/components/admin/console-mfa-recovery-panel";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { ConsoleSessionsSecurityPanel } from "@/components/admin/console-sessions-security-panel";
import { ConsoleSubsection, ConsoleViews } from "@/components/admin/console-subsection";
import { PlatformIncidentManager } from "@/components/admin/platform-incident-manager";
import { getConsoleAuditDataset } from "@/lib/console/console-audit";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { exportHref } from "@/lib/console/console-export";
import { toJsonSafe } from "@/lib/console/console-utils";
import { prisma } from "@/lib/prisma";
import type { ConsoleSectionContext } from "./context";
import { listPage } from "./section-utils";

export default async function SecurityAuditSection(context: ConsoleSectionContext) {
  const { section, locale, t, view, canManage } = context;
  return (
    <div className="min-w-0 space-y-3">
      <ConsoleViews section={section} active={view} label={t("console.detailSections.jumpNav")} items={[
        { id: "security-traces", label: t("console.detailSections.auditLogs") },
        { id: "security-incidents", label: t("console.detailSections.incidents") },
        { id: "security-access", label: t("console.detailSections.securityAccess") },
      ]} />
      {view === "security-traces" && <ConsoleSubsection id="security-traces" quiet title={t("console.detailSections.auditLogs")}><Log {...context} /></ConsoleSubsection>}
      {view === "security-incidents" && <ConsoleSubsection id="security-incidents" quiet title={t("console.detailSections.incidents")}><Incidents {...context} /></ConsoleSubsection>}
      {view === "security-access" && <ConsoleSubsection id="security-access" quiet title={t("console.detailSections.securityAccess")}>
        <div className="min-w-0 space-y-4">
          <ConsoleMfaRecoveryPanel locale={locale} canManage={canManage} />
          <ConsoleMfaPolicyPanel locale={locale} canManage={canManage} />
          <ConsoleSessionsSecurityPanel locale={locale} canManage={canManage} />
        </div>
      </ConsoleSubsection>}
    </div>
  );
}

async function Log({ user, locale, t, params, pathname, pageSize, can }: ConsoleSectionContext) {
  const source = ["AUDIT", "API", "WEBHOOK"].includes(params.source || "") ? params.source as "AUDIT" | "API" | "WEBHOOK" : "AUDIT";
  const [dataset, canRetry, canExport] = await Promise.all([
    getConsoleAuditDataset({ locale, from: params.from, until: params.until, page: params.page, pageSize, search: params.search, source, result: params.result, organizationId: params.organizationId, userId: params.userId, statusCode: params.statusCode ? Number(params.statusCode) : null, provider: params.provider, requestId: params.requestId }),
    can(CONSOLE_CAPABILITIES.WEBHOOK_RETRY),
    can(CONSOLE_CAPABILITIES.AUDIT_EXPORT),
  ]);
  return (
    <div className="min-w-0 space-y-3">
      <ConsoleListTools
        search={params.search} searchLabel={t("console.filters.searchLog")} total={dataset.pagination.total} pageSize={pageSize} userId={user.id}
        filters={[
          { name: "source", label: t("console.filters.source"), value: source, required: true, clears: ["result"], options: [{ value: "AUDIT", label: "Audit" }, { value: "API", label: "API" }, { value: "WEBHOOK", label: "Webhook" }] },
          { name: "result", label: t("console.filters.result"), value: params.result, options: source === "AUDIT" ? [{ value: "SECURITY", label: t("console.filters.resultSecurity") }] : [{ value: source === "API" ? "ERROR" : "FAILED", label: t("console.filters.resultFailed") }] },
        ]}
        exports={canExport ? [{ href: exportHref("audit", params), label: locale === "en" ? "Export audit" : "Exporter l’audit" }] : []}
      >
        <ConsoleActivePeriod from={params.from} until={params.until} label={t("console.reliability.auditPeriod")} locale={locale} timezone={user.timezone} />
      </ConsoleListTools>
      <AdminAuditTables mode="logs" payments={[]} logs={toJsonSafe(dataset.logAuditItems)} canRetryWebhooks={canRetry} />
      <ConsoleServerPagination locale={locale} pagination={dataset.pagination} pathname={pathname} searchParams={{ from: params.from, until: params.until, search: params.search, source, result: params.result, organizationId: params.organizationId, userId: params.userId, statusCode: params.statusCode, provider: params.provider, requestId: params.requestId }} />
    </div>
  );
}

async function Incidents({ locale, params, pathname, canManage }: ConsoleSectionContext) {
  const where = params.incidents === "open" ? { status: { notIn: ["RESOLVED", "CLOSED"] } } : {};
  const { pagination, skip, take } = listPage(await prisma.platformIncident.count({ where }), params.incidentPage, "25");
  const incidents = await prisma.platformIncident.findMany({ where, orderBy: [{ status: "asc" }, { startedAt: "desc" }, { id: "desc" }], skip, take });
  return (
    <>
      <PlatformIncidentManager incidents={toJsonSafe(incidents)} canManage={canManage} locale={locale} />
      <ConsoleServerPagination pageKey="incidentPage" locale={locale} focus="security-incidents" pagination={pagination} pathname={pathname} searchParams={{ incidents: params.incidents }} />
    </>
  );
}
