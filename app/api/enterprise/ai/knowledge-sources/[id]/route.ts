import { after, NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { isKnowledgePreparationRefused, KNOWLEDGE_SENSITIVE_REFUSED } from "@/lib/enterprise-ai/knowledge-classification";
import { reindexEnterpriseAiKnowledgeSource } from "@/lib/enterprise-ai/knowledge-reindex";
import { enterpriseAiKnowledgeActionSchema } from "@/lib/enterprise-ai/validators";
import { prisma } from "@/lib/prisma";
import { rateLimit, getRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({
      request: req,
      statusCode: 403,
      startedAt,
      metadata: { action: "enterprise_ai_source_action_origin_denied" },
    });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(
    getRateLimitKey(req, `enterprise-ai-source-action:${session.userId}`),
    40,
    60 * 60 * 1000
  );
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const parsed = enterpriseAiKnowledgeActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return enterpriseValidationErrorResponse(parsed.error, "AI_KNOWLEDGE_SOURCE_ACTION_INPUT_INVALID", req);
  }
  const access = await getEnterpriseAiAccess(session, parsed.data.organizationId, "source_manage");
  if (!access || !access.canManageSources) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await params;
  const source = await prisma.enterpriseAiKnowledgeSource.findFirst({
    where: { id, organizationId: parsed.data.organizationId },
    select: { id: true, title: true, status: true, archivedAt: true, extractedText: true, confidentiality: true, sectorCode: true, moduleCode: true, _count: { select: { chunks: true } } },
  });
  if (!source) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (parsed.data.action === "reindex") {
    if (!source.extractedText) {
      await writeApiLog({
        request: req,
        statusCode: 409,
        userId: session.userId,
        startedAt,
        metadata: { organizationId: parsed.data.organizationId, sourceId: id, reason: "SOURCE_NOT_PREPARED" },
      });
      return NextResponse.json({ error: "Source not prepared" }, { status: 409 });
    }
    if (source.archivedAt) {
      await writeApiLog({
        request: req,
        statusCode: 409,
        userId: session.userId,
        startedAt,
        metadata: { organizationId: parsed.data.organizationId, sourceId: id, reason: "SOURCE_ARCHIVED" },
      });
      return NextResponse.json({ error: "Archived source cannot be reindexed" }, { status: 409 });
    }
    if (isKnowledgePreparationRefused(source)) {
      await writeApiLog({ request: req, statusCode: 422, userId: session.userId, startedAt, metadata: { organizationId: parsed.data.organizationId, sourceId: id, reasonCode: KNOWLEDGE_SENSITIVE_REFUSED } });
      return NextResponse.json({ error: KNOWLEDGE_SENSITIVE_REFUSED, reasonCode: KNOWLEDGE_SENSITIVE_REFUSED }, { status: 422 });
    }
    await prisma.enterpriseAiKnowledgeSource.update({
      where: { id },
      data: { status: "PROCESSING", errorMessage: null },
    });
    const organizationId = parsed.data.organizationId;
    const userId = session.userId;
    after(async () => {
      try {
        const indexed = await reindexEnterpriseAiKnowledgeSource({ sourceId: id, organizationId });
        await writeAuditLog({
          userId,
          action: "ENTERPRISE_AI_SOURCE_REINDEXED",
          entity: "EnterpriseAiKnowledgeSource",
          entityId: id,
          metadata: { organizationId, chunkCount: indexed._count.chunks },
        });
      } catch (error) {
        console.error("Enterprise AI source reindex failed", id, error);
      }
    });
    await writeAuditLog({
      userId: session.userId,
      action: "ENTERPRISE_AI_SOURCE_REINDEX_REQUESTED",
      entity: "EnterpriseAiKnowledgeSource",
      entityId: id,
      request: req,
      metadata: { organizationId },
    });
    await writeApiLog({
      request: req,
      statusCode: 202,
      userId: session.userId,
      startedAt,
      metadata: { organizationId, sourceId: id, action: "reindex" },
    });
    return NextResponse.json(
      { ok: true, source: { id, title: source.title, status: "PROCESSING", archivedAt: null } },
      { status: 202 }
    );
  }

  const saved = await prisma.enterpriseAiKnowledgeSource.update({
    where: { id },
    data:
      parsed.data.action === "archive"
        ? { status: "ARCHIVED", archivedAt: new Date() }
        // Ready only when its content is prepared: otherwise it can be prepared again.
        : { status: source._count.chunks ? "READY" : "FAILED", archivedAt: null },
    select: { id: true, title: true, status: true, archivedAt: true },
  });
  await writeAuditLog({
    userId: session.userId,
    action:
      parsed.data.action === "archive"
        ? "ENTERPRISE_AI_SOURCE_ARCHIVED"
        : "ENTERPRISE_AI_SOURCE_RESTORED",
    entity: "EnterpriseAiKnowledgeSource",
    entityId: id,
    request: req,
    metadata: { organizationId: parsed.data.organizationId },
  });
  await writeApiLog({
    request: req,
    statusCode: 200,
    userId: session.userId,
    startedAt,
    metadata: { organizationId: parsed.data.organizationId, sourceId: id },
  });
  return NextResponse.json({
    ok: true,
    source: { ...saved, archivedAt: saved.archivedAt?.toISOString() || null },
  });
}
