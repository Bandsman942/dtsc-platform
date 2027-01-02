import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseWorkflowAccess } from "@/lib/enterprise/workflows/access";
import { requireWorkflowDefinitionSourceAccess, requireWorkflowSourceAccess } from "@/lib/enterprise/workflows/source-access";
import { archiveWorkflowDefinition, getWorkflowDefinition, getWorkflowVersionReadiness, updateWorkflowDefinition, workflowVersionEditToken } from "@/lib/enterprise/workflows/definitions";
import { peopleNames } from "@/lib/enterprise/core-v2/work-record";
import { workflowChoices } from "@/lib/enterprise/workflows/editor-choices";
import { readableRuns } from "@/lib/enterprise/workflows/run-record";
import { definitionActions } from "@/lib/enterprise/workflows/run-rules";
import { prisma } from "@/lib/prisma";
import { normalizeWorkflowError } from "@/lib/enterprise/workflows/errors";
import { workflowDefinitionUpdateSchema } from "@/lib/enterprise/workflows/validators";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; id: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now(); const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, id } = await params; const access = await getEnterpriseWorkflowAccess(session, organizationId); if (!access?.canRead) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const definition = await getWorkflowDefinition(organizationId, id);
    await requireWorkflowDefinitionSourceAccess({ userId: session.userId, organizationId, definitionId: id });
    const readinessEntries = await Promise.all(definition.versions.filter((version) => version.status === "DRAFT").map(async (version) => [version.id, await getWorkflowVersionReadiness(organizationId, id, version.id)] as const));
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "workflow-definition", definitionId: id } });
    const draft = definition.versions.find((version) => version.status === "DRAFT");
    const readable = await readableRuns(organizationId, session.userId, access);
    const [person, lately, ever] = await Promise.all([
      peopleNames([definition.createdByUserId, ...definition.versions.map((version) => version.publishedByUserId)]),
      readable ? prisma.enterpriseWorkflowRun.count({ where: { AND: [readable, { workflowDefinitionId: id, startedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }] } }) : 0,
      prisma.enterpriseWorkflowRun.count({ where: { organizationId, workflowDefinitionId: id } }),
    ]);
    return NextResponse.json({
      definition: { ...definition, createdByName: person(definition.createdByUserId), versions: definition.versions.map((version) => ({ ...version, publishedByName: person(version.publishedByUserId) })) },
      runs: lately, everRan: ever > 0, actions: definitionActions({ status: definition.status, allowManualStart: definition.allowManualStart, draft: Boolean(draft), everRan: ever > 0 }, access), choices: workflowChoices(definition.triggerEntityType), readiness: Object.fromEntries(readinessEntries), editTokens: access.canEditDraft ? Object.fromEntries(definition.versions.filter((v) => v.status === "DRAFT").map((v) => [v.id, workflowVersionEditToken(v)])) : {}, permissions: access,
    });
  } catch (error) { const normalized = normalizeWorkflowError(error); return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status }); }
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now(); if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-workflow-update:${session.userId}`), 80, 60 * 60 * 1000); if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, id } = await params; const access = await getEnterpriseWorkflowAccess(session, organizationId); if (!access?.canEditDraft) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = workflowDefinitionUpdateSchema.safeParse(await req.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: "INVALID_WORKFLOW_PAYLOAD", message: parsed.error.issues[0]?.message || "Workflow invalide." }, { status: 400 });
  try {
    await requireWorkflowDefinitionSourceAccess({ userId: session.userId, organizationId, definitionId: id });
    if (parsed.data.triggerEntityType) await requireWorkflowSourceAccess({ userId: session.userId, organizationId, sourceEntityType: parsed.data.triggerEntityType });
    const definition = await updateWorkflowDefinition(organizationId, id, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_WORKFLOW_UPDATED", entity: "EnterpriseWorkflowDefinition", entityId: id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "workflow-definition", definitionId: id } });
    return NextResponse.json({ ok: true, definition });
  } catch (error) { const normalized = normalizeWorkflowError(error); return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status }); }
}

export async function DELETE(req: Request, { params }: Params) {
  const startedAt = Date.now(); if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-workflow-archive:${session.userId}`), 30, 60 * 60 * 1000); if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, id } = await params; const access = await getEnterpriseWorkflowAccess(session, organizationId); if (!access?.canRetire) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    await requireWorkflowDefinitionSourceAccess({ userId: session.userId, organizationId, definitionId: id });
    await archiveWorkflowDefinition(organizationId, id, session.userId);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_WORKFLOW_ARCHIVED", entity: "EnterpriseWorkflowDefinition", entityId: id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "workflow-definition", definitionId: id } });
    return NextResponse.json({ ok: true });
  } catch (error) { const normalized = normalizeWorkflowError(error); return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status }); }
}
