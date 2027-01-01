import { requireConsoleCapability } from "@/lib/admin-api";
import { writeAuditLog } from "@/lib/audit";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { CONSOLE_EXPORT_MAX_ROWS, createCsvResponse, parseExportPeriod } from "@/lib/console/console-export";
import { AUDIT_TOPICS } from "@/lib/console/audit-catalog";
import { getConsoleAuditDataset } from "@/lib/console/console-audit";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const access = await requireConsoleCapability(CONSOLE_CAPABILITIES.AUDIT_EXPORT);
  if (access.response) return access.response;
  const readAccess = await requireConsoleCapability(CONSOLE_CAPABILITIES.SECURITY_READ);
  if (readAccess.response) return readAccess.response;
  const url = new URL(req.url);
  const filters = Object.fromEntries(url.searchParams);
  const period = url.searchParams.has("start") || url.searchParams.has("end") ? parseExportPeriod(url) : undefined;
  if (period === null) return Response.json({ error: "Invalid period", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
  const action = url.searchParams.get("action") || undefined;
  const result = url.searchParams.get("result") || undefined;
  const source = filters.source === "API" || filters.source === "WEBHOOK" ? filters.source : "AUDIT";
  const locale = (await prisma.user.findUnique({ where: { id: access.session.userId }, select: { locale: true } }))?.locale === "en" ? "en" : "fr";
  const { rows } = await getConsoleAuditDataset({
    locale, exportRows: true, source, topic: filters.topic, result, search: filters.search || action, requestId: filters.requestId,
    userId: filters.userId, organizationId: filters.organizationId, provider: filters.provider,
    statusCode: filters.statusCode ? Number(filters.statusCode) : undefined,
    from: period?.start.toISOString() || filters.from, until: period?.end.toISOString() || filters.until,
  });
  await writeAuditLog({ userId: access.session.userId, action: "CONSOLE_AUDIT_EXPORTED", entity: "AuditLog", reasonCode: access.reasonCode, riskLevel: "CRITICAL", request: req, metadata: { source, start: period?.start.toISOString() || filters.from, end: period?.end.toISOString() || filters.until, action: action || null, result: result || null, rows: rows.length, truncated: rows.length > CONSOLE_EXPORT_MAX_ROWS } });
  return createCsvResponse({ filename: `dtsc-audit-${source}.csv`,
    headers: locale === "en" ? ["Date", "Event", "Topic", "Author", "Subject", "Result", "Number"] : ["Date", "Événement", "Sujet", "Auteur", "Concerne", "Résultat", "Numéro"],
    rows: rows.map((row) => [row.createdAt, row.title, row.topic ? AUDIT_TOPICS[row.topic][locale === "en" ? 1 : 0] : "", row.actor ?? "", row.target ?? "", formatEnumLabelForLocale(row.status, locale), row.id]) });
}
