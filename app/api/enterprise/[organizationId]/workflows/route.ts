import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseWorkflowAccess } from "@/lib/enterprise/workflows/access";
import { listReadableWorkflowEntityTypes, requireWorkflowSourceAccess } from "@/lib/enterprise/workflows/source-access";
import { createWorkflowDefinition, createWorkflowFromTemplate, listWorkflowDefinitions } from "@/lib/enterprise/workflows/definitions";
import { companyClock, dayRange, pagination } from "@/lib/enterprise/core-v2/work-record";
import { isCivilDate } from "@/lib/enterprise/retail/civil-date";
import { getWorkflowEntityAdapter } from "@/lib/enterprise/workflows/adapters";
import { WORKFLOW_DOMAIN_EVENTS } from "@/lib/enterprise/workflows/constants";
import { readableRuns, stoppedRunIds } from "@/lib/enterprise/workflows/run-record";
import { definitionActions } from "@/lib/enterprise/workflows/run-rules";
import { normalizeWorkflowError } from "@/lib/enterprise/workflows/errors";
import { getWorkflowTemplateCompatibility } from "@/lib/enterprise/workflows/capabilities";
import { ENTERPRISE_WORKFLOW_TEMPLATES } from "@/lib/enterprise/workflows/templates";
import { workflowDefinitionCreateSchema } from "@/lib/enterprise/workflows/validators";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };
const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const HEARD = new Set<string>(WORKFLOW_DOMAIN_EVENTS);
const templateRequestSchema = z.object({ templateCode: z.string().trim().min(1).max(80), locale: z.enum(["fr", "en"]).default("fr") });

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseWorkflowAccess(session, organizationId); if (!access?.canRead) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [definitions, legacyCount, readableTypes, readable, clock] = await Promise.all([
    listWorkflowDefinitions(organizationId),
    access.canViewAllRuns ? prisma.enterpriseWorkflow.count({ where: { organizationId } }) : Promise.resolve(0),
    listReadableWorkflowEntityTypes(session.userId, organizationId,true),
    readableRuns(organizationId, session.userId, access),
    companyClock(organizationId),
  ]);
  const allowed = new Set(readableTypes);
  const visibleDefinitions = definitions.filter((item) => item.triggerEntityType ? allowed.has(item.triggerEntityType as typeof readableTypes[number]) : access.canCreateDraft);
  const url = new URL(req.url);
  const page = pagination(url, 25);
  const read = (name: string) => url.searchParams.get(name)?.trim() || "";
  const from = read("dateFrom"), to = read("dateTo"), search = plain(read("search")), status = read("status");
  if ((from && !isCivilDate(from)) || (to && !isCivilDate(to)) || (from && to && from > to)) return NextResponse.json({ error: "WORKFLOW_DATE_RANGE_INVALID", message: "Vérifiez la date de début et la date de fin." }, { status: 400 });
  const changed = dayRange(url.searchParams, clock.timezone);
  // A company has a few dozen workflows at most: they are narrowed here, so that their name is found whatever its accents.
  const kept = visibleDefinitions.filter((item) => (!search || plain(`${item.name} ${item.description || ""}`).includes(search)) && (!changed || ((!("gte" in changed) || !changed.gte || item.updatedAt >= changed.gte) && (!("lt" in changed) || !changed.lt || item.updatedAt < changed.lt))));
  const shown = kept.filter((item) => !status || item.status === status);
  const rows = shown.slice((page.page - 1) * page.pageSize, page.page * page.pageSize);
  const stopped = readable ? await stoppedRunIds(readable) : [];
  const [lately, toFix] = readable && rows.length ? await Promise.all([
    prisma.enterpriseWorkflowRun.groupBy({ by: ["workflowDefinitionId"], where: { AND: [readable, { workflowDefinitionId: { in: rows.map((row) => row.id) }, startedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }] }, _count: { _all: true } }),
    prisma.enterpriseWorkflowRun.groupBy({ by: ["workflowDefinitionId"], where: { id: { in: stopped } }, _count: { _all: true } }),
  ]) : [[], []];
  const items = rows.map(({ versions, _count, ...item }) => ({
    ...item, versions, runs: lately.find((entry) => entry.workflowDefinitionId === item.id)?._count._all ?? 0, toFix: toFix.find((entry) => entry.workflowDefinitionId === item.id)?._count._all ?? 0, everRan: _count.runs > 0,
    draft: versions.find((version) => version.status === "DRAFT")?.versionNumber ?? null, actions: definitionActions({ status: item.status, allowManualStart: item.allowManualStart, draft: versions.some((version) => version.status === "DRAFT"), everRan: _count.runs > 0 }, access),
  }));
  const templates = ENTERPRISE_WORKFLOW_TEMPLATES.map((template) => ({
    compatibility: getWorkflowTemplateCompatibility(template),
    code: template.code,
    nameFr: template.nameFr,
    nameEn: template.nameEn,
    descriptionFr: template.descriptionFr,
    descriptionEn: template.descriptionEn,
    triggerEntityType: template.triggerEntityType,
    triggerEventType: template.triggerEventType,
  }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "workflow-definitions" } });
  const statusTotals: Record<string, number> = {};
  for (const item of kept) statusTotals[item.status] = (statusTotals[item.status] || 0) + 1;
  return NextResponse.json({
    items, definitions: items, statusTotals, stopped: stopped.length, pagination: { ...page, total: shown.length, pageCount: Math.max(1, Math.ceil(shown.length / page.pageSize)) }, canWrite: access.canCreateDraft, canManage: access.canPublish,
    // What a new workflow can start from: the events that the engine hears, on the records this person may change.
    starts: access.canCreateDraft ? readableTypes.filter((type) => type !== "EnterpriseMeetingMinutesVersion").map((entityType) => ({ entityType, events: [...getWorkflowEntityAdapter(entityType).triggerEvents].filter((event) => HEARD.has(event)) })).filter((entry) => entry.events.length) : [],
    templates, legacy: { count: legacyCount, strategy: "CATALOG_READ_ONLY" }, permissions: access,
  });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now(); if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-workflows:${session.userId}`), 40, 60 * 60 * 1000); if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params; const access = await getEnterpriseWorkflowAccess(session, organizationId); if (!access?.canCreateDraft) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const templateParsed = templateRequestSchema.safeParse(body);
  const definitionParsed = workflowDefinitionCreateSchema.safeParse(body);
  if (!templateParsed.success && !definitionParsed.success) return NextResponse.json({ error: "INVALID_WORKFLOW_PAYLOAD", message: definitionParsed.error?.issues[0]?.message || templateParsed.error?.issues[0]?.message || "Workflow invalide." }, { status: 400 });
  try {
    const sourceEntityType = templateParsed.success
      ? ENTERPRISE_WORKFLOW_TEMPLATES.find((template) => template.code === templateParsed.data.templateCode)?.triggerEntityType
      : definitionParsed.success ? definitionParsed.data.triggerEntityType : undefined;
    if (sourceEntityType) await requireWorkflowSourceAccess({ userId: session.userId, organizationId, sourceEntityType });
    const definition = templateParsed.success ? await createWorkflowFromTemplate(organizationId, session.userId, templateParsed.data.templateCode, templateParsed.data.locale) : await createWorkflowDefinition(organizationId, session.userId, definitionParsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_WORKFLOW_CREATED", entity: "EnterpriseWorkflowDefinition", entityId: definition.id, request: req, metadata: { organizationId, code: definition.code, source: templateParsed.success ? "TEMPLATE" : "MANUAL" } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "workflow-definitions" } });
    return NextResponse.json({ ok: true, definition }, { status: 201 });
  } catch (error) {
    const normalized = normalizeWorkflowError(error); await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "workflow-definitions", error: normalized.code } });
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}
