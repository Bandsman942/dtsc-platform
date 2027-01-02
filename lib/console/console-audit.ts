import type { Prisma } from "@prisma/client";
import { auditLabel, auditTopicActions, auditTopicOf, dtscAuditRows, isAuditTopic, searchAuditActions, type AuditTopic } from "@/lib/console/audit-catalog";
import { auditChanges, requestLabel, webhookLabel, type AuditChange } from "@/lib/console/audit-words";
import { consoleInterval } from "@/lib/console/console-filters";
import { buildConsolePagination, normalizeConsoleSearch, parseConsolePagination } from "@/lib/console/console-pagination";
import { redactConsoleText, redactConsoleValue, staffLogMetadata } from "@/lib/console/console-redaction";
import { prisma } from "@/lib/prisma";

export type AuditSource = "AUDIT" | "API" | "WEBHOOK";
export type AuditRow = { id: string; source: AuditSource; title: string; topic: AuditTopic | null; actor: string | null; target: string | null; status: string; createdAt: string };
export type AuditDetail = AuditRow & { reason: string | null; changes: AuditChange[]; technical: Array<[string, string]>; raw: unknown; retryable: boolean };
export type AuditInput = {
  locale?: string | null;
  exportRows?: boolean;
  page?: string | number | null;
  pageSize?: string | number | null;
  search?: string | null;
  source?: AuditSource | null;
  topic?: string | null;
  result?: string | null;
  from?: string; until?: string;
  organizationId?: string | null;
  userId?: string | null;
  statusCode?: number | null;
  provider?: string | null;
  requestId?: string | null;
};

/** Only the actions named in the catalogue: what a client company does in its own space stays in its own log. */
export function consoleAuditWhere(input: AuditInput): Prisma.AuditLogWhereInput {
  const search = normalizeConsoleSearch(input.search);
  const term = { contains: search, mode: "insensitive" as const };
  return {
    ...dtscAuditRows(isAuditTopic(input.topic) ? auditTopicActions(input.topic) : undefined),
    createdAt: consoleInterval(input.from, input.until),
    ...(input.userId ? { userId: input.userId } : {}),
    ...(input.organizationId ? { organizationId: input.organizationId } : {}),
    ...(input.result ? { result: input.result === "FAILED" ? { in: ["FAILED", "ERROR", "PARTIAL"] } : input.result } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(search ? { OR: [
      { action: { in: searchAuditActions(search, input.locale === "en" ? "en" : "fr") } },
      { user: { OR: [{ name: term }, { email: term }] } },
      { entityId: search }, { requestId: search },
    ] } : {}),
  };
}

const requestWhere = (input: AuditInput): Prisma.ApiLogWhereInput => {
  const search = normalizeConsoleSearch(input.search);
  return {
    createdAt: consoleInterval(input.from, input.until),
    ...(input.userId ? { userId: input.userId } : {}),
    ...(input.statusCode ? { statusCode: input.statusCode } : input.result === "ERROR" ? { statusCode: { gte: 400 } } : {}),
    ...(input.requestId ? { metadata: { path: ["requestId"], equals: input.requestId } } : {}),
    ...(search ? { OR: [{ path: { contains: search, mode: "insensitive" } }, { method: { equals: search, mode: "insensitive" } }] } : {}),
  };
};

const FAILED_WEBHOOK = ["FAILED", "ERROR", "RETRY_REQUIRED"];
const webhookWhere = (input: AuditInput): Prisma.WebhookEventWhereInput => {
  const search = normalizeConsoleSearch(input.search);
  const term = { contains: search, mode: "insensitive" as const };
  return {
    createdAt: consoleInterval(input.from, input.until),
    ...(input.provider ? { provider: input.provider } : {}),
    ...(input.result ? { status: input.result === "FAILED" ? { in: FAILED_WEBHOOK } : input.result } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(search ? { OR: [{ provider: term }, { eventType: term }, { status: term }, { lastError: term }] } : {}),
  };
};

const latest = [{ createdAt: "desc" as const }, { id: "desc" as const }];
const text = (value: unknown, key: string) => {
  const found = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : null;
  return typeof found === "string" && found.trim() ? found.trim() : null;
};

const auditSelect = { id: true, action: true, entity: true, entityId: true, organizationId: true, result: true, createdAt: true, user: { select: { name: true } } } satisfies Prisma.AuditLogSelect;
type AuditRecord = Prisma.AuditLogGetPayload<{ select: typeof auditSelect }>;

/** The person or the company an action was about, by name. */
async function auditTargets(rows: AuditRecord[]) {
  const ids = (entity: string, pick: (row: AuditRecord) => string | null) => [...new Set(rows.filter((row) => !entity || row.entity === entity).map(pick).filter((id): id is string => Boolean(id)))];
  const users = ids("User", (row) => row.entityId);
  const organizations = ids("", (row) => row.entity === "Organization" ? row.entityId : row.organizationId);
  const [people, companies] = await Promise.all([
    users.length ? prisma.user.findMany({ where: { id: { in: users } }, select: { id: true, name: true } }) : [],
    organizations.length ? prisma.organization.findMany({ where: { id: { in: organizations }, organizationType: "CLIENT" }, select: { id: true, name: true } }) : [],
  ]);
  const names = new Map([...people, ...companies].map(({ id, name }) => [id, name]));
  return (row: AuditRecord) => (row.entityId && names.get(row.entityId)) || (row.organizationId && names.get(row.organizationId)) || null;
}

const auditRow = (row: AuditRecord, target: string | null, locale: "fr" | "en"): AuditRow => ({
  id: row.id, source: "AUDIT", title: auditLabel(row.action, locale) ?? "—", topic: auditTopicOf(row.action), actor: row.user?.name ?? null,
  target: target === row.user?.name ? null : target, status: row.result, createdAt: row.createdAt.toISOString(),
});

export async function getConsoleAuditDataset(input: AuditInput = {}) {
  const locale = input.locale === "en" ? "en" : "fr";
  const paging = parseConsolePagination({ page: input.page, pageSize: input.exportRows ? 5001 : input.pageSize, defaultPageSize: 25, maxPageSize: input.exportRows ? 5001 : 100 });
  const source = input.source || "AUDIT";
  const count = source === "API" ? prisma.apiLog.count({ where: requestWhere(input) }) : source === "WEBHOOK" ? prisma.webhookEvent.count({ where: webhookWhere(input) }) : prisma.auditLog.count({ where: consoleAuditWhere(input) });
  const pagination = buildConsolePagination(await count, paging.page, paging.pageSize);
  const window = { orderBy: latest, skip: (pagination.page - 1) * pagination.pageSize, take: paging.take };

  let rows: AuditRow[];
  if (source === "API") {
    rows = (await prisma.apiLog.findMany({ where: requestWhere(input), ...window, select: { id: true, path: true, statusCode: true, createdAt: true } }))
      .map((row) => ({ id: row.id, source, title: requestLabel(row.path, row.statusCode, locale), topic: null, actor: null, target: null, status: row.statusCode >= 500 ? "FAILED" : row.statusCode >= 400 ? "DENIED" : "SUCCESS", createdAt: row.createdAt.toISOString() }));
  } else if (source === "WEBHOOK") {
    rows = (await prisma.webhookEvent.findMany({ where: webhookWhere(input), ...window, select: { id: true, provider: true, eventType: true, status: true, createdAt: true } }))
      .map((row) => ({ id: row.id, source, title: webhookLabel(row.provider, row.eventType, locale), topic: null, actor: null, target: null, status: row.status, createdAt: row.createdAt.toISOString() }));
  } else {
    const found = await prisma.auditLog.findMany({ where: consoleAuditWhere(input), ...window, select: auditSelect });
    const target = await auditTargets(found);
    rows = found.map((row) => auditRow(row, target(row), locale));
  }
  return { rows, pagination, source };
}

/** One line opened: what changed in words, then what a developer needs. */
export async function getConsoleAuditDetail(id: string, source: AuditSource, locale: "fr" | "en"): Promise<AuditDetail | null> {
  const facts = (items: Array<[string, unknown]>) => items.flatMap(([label, value]): Array<[string, string]> => value === null || value === undefined || value === "" ? [] : [[label, String(value)]]);
  const en = locale === "en";
  if (source === "API") {
    const row = await prisma.apiLog.findUnique({ where: { id }, select: { id: true, method: true, path: true, statusCode: true, durationMs: true, userId: true, metadata: true, createdAt: true } });
    return row && {
      id: row.id, source, title: requestLabel(row.path, row.statusCode, locale), topic: null, actor: null, target: null, status: row.statusCode >= 500 ? "FAILED" : row.statusCode >= 400 ? "DENIED" : "SUCCESS", createdAt: row.createdAt.toISOString(),
      reason: null, changes: [], raw: null, retryable: false,
      technical: facts([[en ? "Address" : "Adresse", `${row.method} ${row.path}`], [en ? "HTTP code" : "Code HTTP", row.statusCode], [en ? "Duration" : "Durée", row.durationMs === null ? null : `${row.durationMs} ms`], [en ? "Reason code" : "Code du motif", text(row.metadata, "reasonCode")], [en ? "Request" : "Requête", text(row.metadata, "requestId")], [en ? "Account" : "Compte", row.userId]]),
    };
  }
  if (source === "WEBHOOK") {
    const row = await prisma.webhookEvent.findUnique({ where: { id } });
    return row && {
      id: row.id, source, title: webhookLabel(row.provider, row.eventType, locale), topic: null, actor: null, target: null, status: row.status, createdAt: row.createdAt.toISOString(),
      reason: null, changes: [], raw: redactConsoleValue(row.payload), retryable: [...FAILED_WEBHOOK, "UNMATCHED"].includes(row.status.toUpperCase()),
      technical: facts([[en ? "Event" : "Événement", `${row.provider} · ${row.eventType}`], [en ? "Last error" : "Dernière erreur", redactConsoleText(row.lastError)], [en ? "Attempts" : "Essais", row.attempts], [en ? "Request" : "Requête", row.requestId]]),
    };
  }
  const row = await prisma.auditLog.findFirst({ where: { id, ...dtscAuditRows() }, select: { ...auditSelect, beforeJson: true, afterJson: true, metadata: true, reasonCode: true, requestId: true } });
  if (!row) return null;
  const metadata = staffLogMetadata(row.entity, row.metadata);
  return {
    ...auditRow(row, (await auditTargets([row]))(row), locale),
    reason: text(metadata, "reason") ?? text(metadata, "note") ?? text(metadata, "validationComment"),
    changes: auditChanges(redactConsoleValue(row.beforeJson), redactConsoleValue(row.afterJson), locale),
    raw: redactConsoleValue({ ...(row.beforeJson ? { before: row.beforeJson } : {}), ...(row.afterJson ? { after: row.afterJson } : {}), ...(metadata ? { metadata } : {}) }), retryable: false,
    technical: facts([["Code", row.action], [en ? "Object" : "Objet", [row.entity, row.entityId].filter(Boolean).join(" · ")], [en ? "Reason code" : "Code du motif", row.reasonCode], [en ? "Request" : "Requête", row.requestId]]),
  };
}
