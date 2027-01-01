import { AuditLog } from "@/components/admin/audit-log";
import { ConsoleActivePeriod } from "@/components/admin/console-active-period";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleMfaPolicyPanel } from "@/components/admin/console-mfa-policy-panel";
import { ConsoleMfaRecoveryPanel } from "@/components/admin/console-mfa-recovery-panel";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { ConsoleSessionsSecurityPanel } from "@/components/admin/console-sessions-security-panel";
import { ConsoleSubsection, ConsoleViews } from "@/components/admin/console-subsection";
import { IncidentBoard } from "@/components/admin/incident-board";
import { AUDIT_TOPICS, isAuditTopic } from "@/lib/console/audit-catalog";
import { getConsoleAuditDataset, getConsoleAuditDetail, type AuditSource } from "@/lib/console/console-audit";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { clientCompanyName } from "@/lib/console/console-client-record";
import { exportHref } from "@/lib/console/console-export";
import { normalizeConsoleSearch } from "@/lib/console/console-pagination";
import { prisma } from "@/lib/prisma";
import type { ConsoleSectionContext } from "./context";
import { companyFilter, enumOptions, listHref, listPage, userDates } from "./section-utils";

export default async function SecurityAuditSection(context: ConsoleSectionContext) {
  const { section, user, t, view, canManage } = context;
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
        <div className="min-w-0 space-y-8">
          <ConsoleMfaPolicyPanel canManage={canManage} staff={await staffTwoFactor()} />
          <ConsoleMfaRecoveryPanel preferences={userDates(user)} canManage={canManage} />
          <ConsoleSessionsSecurityPanel preferences={userDates(user)} canManage={canManage} />
        </div>
      </ConsoleSubsection>}
    </div>
  );
}

async function staffTwoFactor() {
  const staff = { role: { not: "CLIENT" as const }, status: "ACTIVE" as const };
  const people = await prisma.user.findMany({ where: staff, select: { id: true } });
  return { total: people.length, protected: await prisma.authTotpFactor.count({ where: { userId: { in: people.map(({ id }) => id) }, enabledAt: { not: null } } }) };
}

async function Log({ user, locale, t, params, pathname, pageSize, can }: ConsoleSectionContext) {
  const source = (["AUDIT", "API", "WEBHOOK"].includes(params.source || "") ? params.source : "AUDIT") as AuditSource;
  const topic = source === "AUDIT" && isAuditTopic(params.topic) ? params.topic : undefined;
  const kept = {
    source: source === "AUDIT" ? undefined : source, topic, from: params.from, until: params.until, search: params.search, result: params.result, organizationId: params.organizationId,
    userId: params.userId, statusCode: params.statusCode, provider: params.provider, requestId: params.requestId,
  };
  const [dataset, detail, company, canRetry, canExport] = await Promise.all([
    getConsoleAuditDataset({ ...kept, source, locale, page: params.page, pageSize, statusCode: params.statusCode ? Number(params.statusCode) : null }),
    params.open ? getConsoleAuditDetail(params.open, source, locale) : null,
    clientCompanyName(params.organizationId),
    can(CONSOLE_CAPABILITIES.WEBHOOK_RETRY),
    can(CONSOLE_CAPABILITIES.AUDIT_EXPORT),
  ]);
  const word = (fr: string, en: string) => locale === "en" ? en : fr;
  const results = source === "AUDIT"
    ? [{ value: "DENIED", label: word("Refusé", "Denied") }, { value: "FAILED", label: word("Échec", "Failed") }]
    : [{ value: source === "API" ? "ERROR" : "FAILED", label: word("Refus et échecs", "Refusals and failures") }];
  return (
    <AuditLog
      rows={dataset.rows} detail={detail} missing={Boolean(params.open) && !detail} preferences={userDates(user)} canRetry={canRetry}
      filtered={Boolean(params.search || params.result || topic || params.from || params.until || params.organizationId || params.userId)}
      backHref={listHref(pathname, { focus: "security-traces", ...kept, page: params.page, pageSize: params.pageSize })}
      tools={(
        <ConsoleListTools
          search={params.search} searchLabel={source === "AUDIT" ? word("Action, personne ou e-mail", "Action, person or e-mail") : word("Adresse, service ou erreur", "Address, service or error")} total={dataset.pagination.total} pageSize={pageSize} userId={user.id}
          filters={[
            ...(source === "AUDIT" ? [{ name: "topic", label: word("Sujet", "Topic"), value: topic, options: Object.entries(AUDIT_TOPICS).map(([value, label]) => ({ value, label: label[locale === "en" ? 1 : 0] })), quick: ["accounts", "signin", "clients", "platform"] }] : []),
            { name: "result", label: t("console.filters.result"), value: params.result, options: results },
            { name: "source", label: word("Contenu", "Content"), value: source, required: true, clears: ["result", "topic"], options: [
              { value: "AUDIT", label: word("Gestes de DTSC", "DTSC actions") }, { value: "API", label: word("Demandes techniques", "Technical requests") }, { value: "WEBHOOK", label: word("Notifications externes", "External notifications") },
            ] },
            ...companyFilter(t, params.organizationId, company),
          ]}
          exports={canExport ? [{ href: exportHref("audit", params), label: word("Exporter le journal", "Export the log") }] : []}
        >
          <ConsoleActivePeriod from={params.from} until={params.until} label={t("console.reliability.auditPeriod")} locale={locale} timezone={user.timezone} />
        </ConsoleListTools>
      )}
      pagination={<ConsoleServerPagination locale={locale} focus="security-traces" pagination={dataset.pagination} pathname={pathname} searchParams={kept} />}
    />
  );
}

async function Incidents({ user, locale, t, params, pathname, pageSize, canManage }: ConsoleSectionContext) {
  const search = normalizeConsoleSearch(params.search);
  const term = { contains: search, mode: "insensitive" as const };
  const severity = ["CRITICAL", "HIGH", "MEDIUM", "LOW"].find((code) => code === params.severity);
  const open = params.incidents === "open" ? "open" : undefined;
  const where = {
    ...(open ? { status: { notIn: ["RESOLVED", "CLOSED"] } } : {}), ...(severity ? { severity } : {}),
    ...(search ? { OR: [{ title: term }, { service: term }, { reference: term }] } : {}),
  };
  const { pagination, skip, take } = listPage(await prisma.platformIncident.count({ where }), params.incidentPage, pageSize);
  const [rows, record] = await Promise.all([
    prisma.platformIncident.findMany({ where, orderBy: [{ startedAt: "desc" }, { id: "desc" }], skip, take, select: { id: true, reference: true, title: true, service: true, severity: true, status: true, startedAt: true } }),
    params.open ? prisma.platformIncident.findUnique({ where: { id: params.open } }) : null,
  ]);
  const steps = record && Array.isArray(record.updatesJson) ? record.updatesJson.flatMap((item) => item && typeof item === "object" && !Array.isArray(item) ? [item as Record<string, unknown>] : []) : [];
  const word = (value: unknown) => typeof value === "string" ? value : "";
  const people = record ? await prisma.user.findMany({ where: { id: { in: [...new Set([record.ownerUserId, ...steps.map((step) => word(step.actorUserId))].filter((id): id is string => Boolean(id)))] } }, select: { id: true, name: true } }) : [];
  const nameOf = (id: string | null) => people.find((person) => person.id === id)?.name ?? null;
  const kept = { incidents: open, severity, search: params.search };
  return (
    <IncidentBoard
      canManage={canManage} preferences={userDates(user)} missing={Boolean(params.open) && !record} filtered={Boolean(open || severity || search)}
      backHref={listHref(pathname, { focus: "security-incidents", ...kept, incidentPage: params.incidentPage, pageSize: params.pageSize })}
      rows={rows.map((row) => ({ ...row, startedAt: row.startedAt.toISOString() }))}
      detail={record && {
        id: record.id, reference: record.reference, title: record.title, service: record.service, severity: record.severity, status: record.status, startedAt: record.startedAt.toISOString(), resolvedAt: record.resolvedAt?.toISOString() ?? null,
        description: record.description, impact: record.impact, cause: record.cause, correctiveActions: record.correctiveActions, owner: nameOf(record.ownerUserId),
        // « Incident created » was written by the first step itself: its state already says it.
        updates: steps.map((step) => ({ at: word(step.at), by: nameOf(word(step.actorUserId)), status: word(step.status), note: step.note === "Incident created" ? "" : word(step.note) })).filter((step) => step.at).reverse(),
      }}
      tools={(
        <ConsoleListTools search={params.search} searchLabel={locale === "en" ? "Title, service or reference" : "Titre, service ou référence"} total={pagination.total} pageSize={pageSize} userId={user.id} filters={[
          { name: "incidents", label: t("console.filters.status"), value: open, options: [{ value: "open", label: locale === "en" ? "In progress" : "En cours" }], quick: ["open"] },
          { name: "severity", label: locale === "en" ? "Severity" : "Gravité", value: severity, options: enumOptions(["CRITICAL", "HIGH", "MEDIUM", "LOW"], locale) },
        ]} />
      )}
      pagination={<ConsoleServerPagination pageKey="incidentPage" locale={locale} focus="security-incidents" pagination={pagination} pathname={pathname} searchParams={kept} />}
    />
  );
}
