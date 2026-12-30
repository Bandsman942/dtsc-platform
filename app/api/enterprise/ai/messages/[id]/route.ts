import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { enterpriseAiMessageUpdateSchema } from "@/lib/enterprise-ai/validators";
import { prisma } from "@/lib/prisma";
import { rateLimit, getRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { selectMessageVersion } from "@/lib/ai/message-versions";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-ai-message:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests", message: "Trop d'actions sur les messages IA." }, { status: 429 });
  const parsed = enterpriseAiMessageUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "ENTERPRISE_AI_MESSAGE_INPUT_INVALID", req);
  const data = parsed.data;
  const access = await getEnterpriseAiAccess(session, data.organizationId, "chat");
  if (!access) return NextResponse.json({ error: "Forbidden", message: "Accès IA Entreprise refusé." }, { status: 403 });
  const { id } = await params;
  const message = await prisma.enterpriseAiMessage.findFirst({
    where: { id, organizationId: data.organizationId, deletedAt: null, conversation: { userId: session.userId, deletedAt: null } },
    select: { id: true, role: true, userId: true, conversationId: true, conversation: { select: { status: true } } },
  });
  if (!message) return NextResponse.json({ error: "Not found", message: "Message IA introuvable." }, { status: 404 });

  if (data.action === "select-version") {
    if (message.conversation.status !== "ACTIVE") return NextResponse.json({ error: "CONVERSATION_ARCHIVED", reasonCode: "CONVERSATION_ARCHIVED", message: "Cette conversation est archivée." }, { status: 409 });
    const selected = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "EnterpriseAiConversation" WHERE id = ${message.conversationId} FOR UPDATE`;
      return selectMessageVersion(tx, "EnterpriseAiMessage", { conversationId: message.conversationId, messageId: id });
    });
    if (selected.status === "missing") return NextResponse.json({ error: "Not found", message: "Message IA introuvable." }, { status: 404 });
    if (selected.status === "conflict") return NextResponse.json({ error: "VERSION_UNAVAILABLE", reasonCode: "VERSION_UNAVAILABLE", message: "Cette version n’est plus disponible." }, { status: 409 });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_AI_MESSAGE_VERSION_SELECTED", entity: "EnterpriseAiMessage", entityId: id, request: req, metadata: { organizationId: data.organizationId, conversationId: message.conversationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId: data.organizationId, messageId: id, action: "select-version" } });
    return NextResponse.json({ ok: true });
  }

  // A sent question is no longer rewritten in place: editing creates a version and a new answer
  // through the chat route (lot 8 1/4, #1479). The former action is refused explicitly.
  if (data.action === "edit") {
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_AI_MESSAGE_EDIT_RETIRED", entity: "EnterpriseAiMessage", entityId: id, request: req, metadata: { organizationId: data.organizationId, conversationId: message.conversationId } });
    await writeApiLog({ request: req, statusCode: 410, userId: session.userId, startedAt, metadata: { organizationId: data.organizationId, messageId: id, action: "edit" } });
    return NextResponse.json({ error: "Gone", reasonCode: "MESSAGE_EDIT_CREATES_VERSION", message: "Modifier un message crée désormais une nouvelle version et une nouvelle réponse." }, { status: 410 });
  }

  if (data.action === "feedback") {
    if (message.role !== "assistant") return NextResponse.json({ error: "Forbidden", message: "Le feedback s'applique uniquement aux réponses de l'assistant." }, { status: 403 });
    if (data.feedbackValue === null) {
      await prisma.enterpriseAiMessageFeedback.deleteMany({ where: { messageId: id, organizationId: data.organizationId, userId: session.userId } });
    } else if (data.feedbackValue === 1 || data.feedbackValue === -1) {
      await prisma.enterpriseAiMessageFeedback.upsert({
        where: { messageId: id },
        update: { value: data.feedbackValue, organizationId: data.organizationId, userId: session.userId },
        create: { messageId: id, organizationId: data.organizationId, userId: session.userId, value: data.feedbackValue },
      });
    } else {
      return NextResponse.json({ error: "Invalid feedback" }, { status: 400 });
    }
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_AI_MESSAGE_FEEDBACK", entity: "EnterpriseAiMessage", entityId: id, request: req, metadata: { organizationId: data.organizationId, value: data.feedbackValue ?? null } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId: data.organizationId, messageId: id, action: "feedback" } });
    return NextResponse.json({ ok: true, feedbackValue: data.feedbackValue ?? null });
  }

  const now = new Date();
  const updated = await prisma.enterpriseAiMessage.update({
    where: { id },
    data: { deletedAt: now },
    select: { id: true, role: true, content: true, createdAt: true, updatedAt: true, editedAt: true, deletedAt: true },
  });
  await prisma.enterpriseAiConversation.update({ where: { id: message.conversationId }, data: { updatedAt: now } });
  await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_AI_MESSAGE_DELETED", entity: "EnterpriseAiMessage", entityId: id, request: req, metadata: { organizationId: data.organizationId, conversationId: message.conversationId } });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId: data.organizationId, messageId: id } });
  return NextResponse.json({ ok: true, message: updated });
}

export async function DELETE(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const organizationId = url.searchParams.get("organizationId") || "";
  const access = organizationId ? await getEnterpriseAiAccess(session, organizationId, "chat") : null;
  if (!access) return NextResponse.json({ error: "Forbidden", message: "Accès IA Entreprise refusé." }, { status: 403 });
  const { id } = await params;
  const message = await prisma.enterpriseAiMessage.findFirst({
    where: { id, organizationId, deletedAt: null, conversation: { userId: session.userId, deletedAt: null } },
    select: { id: true, conversationId: true },
  });
  if (!message) return NextResponse.json({ error: "Not found", message: "Message IA introuvable." }, { status: 404 });
  const now = new Date();
  await prisma.enterpriseAiMessage.update({ where: { id }, data: { deletedAt: now } });
  await prisma.enterpriseAiConversation.update({ where: { id: message.conversationId }, data: { updatedAt: now } });
  await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_AI_MESSAGE_DELETED", entity: "EnterpriseAiMessage", entityId: id, request: req, metadata: { organizationId, conversationId: message.conversationId } });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, messageId: id } });
  return NextResponse.json({ ok: true });
}
