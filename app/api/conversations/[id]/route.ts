import { Prisma } from "@prisma/client";
import { isPersonalWorkspace, wantsPrivateProfile } from "@/lib/company-context";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { chatPreferenceView, getChatConversationPreference } from "@/lib/assistant-conversation-preferences";
import { getAiModelDefinition, isCatalogAiModelAllowed } from "@/lib/ai/catalog";
import { getAiPlatformPolicy, isPlatformAllowedAiModel } from "@/lib/ai/platform-runtime-policy";
import { getAiErrorMessage } from "@/lib/ai/i18n";
import { writeApiLog } from "@/lib/audit";
import { getCanonicalAiUsageLimits } from "@/lib/billing/ai-usage-limits";
import { chatConversationActionSchema } from "@/lib/chat-conversation-validators";
import { getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { describeMessageVersions, displayedMessage, selectMessageVersion, versionGroupId, versionMembersWhere } from "@/lib/ai/message-versions";
import { listAssistantAttachmentViews, sweepAssistantAttachments } from "@/lib/ai/assistant-attachments";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  void req;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const organizationId = getActiveOrganizationId(session);
  const conversation = await prisma.conversation.findFirst({
    where: { id, userId: session.userId, organizationId },
    include: { messages: { where: displayedMessage, orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
  });
  if (!conversation) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });

  // Only the displayed branch is returned, with « ‹ 2/3 › » for the messages that have versions.
  const membersWhere = versionMembersWhere(id, conversation.messages);
  const members = membersWhere ? await prisma.message.findMany({ where: membersWhere, select: { id: true, versionOfId: true, createdAt: true } }) : [];
  const versions = describeMessageVersions(conversation.messages, members);
  // Files joined to each question belong to its first version (lot 8 4/4).
  const attachments = await listAssistantAttachmentViews("CHAT", conversation.messages.filter((message) => message.role === "user").map((message) => versionGroupId(message)));
  const messages = conversation.messages.map((message) => ({ ...message, version: versions.get(message.id) ?? null, attachments: message.role === "user" ? attachments.get(versionGroupId(message)) ?? [] : [] }));
  const preference = await getChatConversationPreference({ conversationId: id, userId: session.userId, organizationId });
  return NextResponse.json({ conversation: { ...conversation, messages, preference: chatPreferenceView(preference) } });
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "conversation_update_origin_denied" } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `conversation-update:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const body = chatConversationActionSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid conversation update" }, { status: 400 });

  const { id } = await params;
  const organizationId = getActiveOrganizationId(session);
  const existing = await prisma.conversation.findFirst({
    where: { id, userId: session.userId, organizationId },
    select: { id: true },
  });
  if (!existing) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });

  const data = body.data;
  if (data.action === "select-version") {
    const messageId = data.messageId;
    if (!messageId) return NextResponse.json({ error: "Invalid conversation update" }, { status: 400 });
    const preference = await getChatConversationPreference({ conversationId: id, userId: session.userId, organizationId });
    if (preference?.archivedAt) return NextResponse.json({ error: "CONVERSATION_ARCHIVED", reasonCode: "CONVERSATION_ARCHIVED" }, { status: 409 });
    const selected = await prisma.$transaction(async (tx) => {
      // Serialize with new turns of the same conversation (see appendGlobalChatPrompt).
      await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${id} FOR UPDATE`;
      return selectMessageVersion(tx, "Message", { conversationId: id, messageId });
    });
    if (selected.status === "missing") return NextResponse.json({ error: "MESSAGE_NOT_FOUND", reasonCode: "MESSAGE_NOT_FOUND" }, { status: 404 });
    if (selected.status === "conflict") return NextResponse.json({ error: "VERSION_UNAVAILABLE", reasonCode: "VERSION_UNAVAILABLE" }, { status: 409 });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { action: "conversation_select_version", conversationId: id, messageId } });
    return NextResponse.json({ ok: true });
  }
  if (wantsPrivateProfile(data) && (data.action !== "configure" || !isPersonalWorkspace(session))) {
    return NextResponse.json({ error: "PERSONAL_WORKSPACE_REQUIRED" }, { status: 409 });
  }
  if (data.focusDocumentId) {
    const allowed = await prisma.knowledgeDocument.findFirst({
      where: { id: data.focusDocumentId, userId: session.userId, organizationId: null, status: "READY" },
      select: { id: true },
    });
    if (!allowed) return NextResponse.json({ error: "DOCUMENT_UNAVAILABLE" }, { status: 404 });
  }
  if (typeof data.modelOverride !== "undefined") {
    const modelOverride = data.modelOverride?.trim() || "";
    const userLocale = await prisma.user.findUnique({ where: { id: session.userId }, select: { locale: true } });
    const planCode = (await getCanonicalAiUsageLimits({ userId: session.userId, organizationId: null })).planCode;
    const definition = getAiModelDefinition(modelOverride);
    const runtimeAllowed = definition && modelOverride ? isPlatformAllowedAiModel(definition, await getAiPlatformPolicy()) : false;
    if (modelOverride && (!runtimeAllowed || !isCatalogAiModelAllowed({ modelCode: modelOverride, context: "PERSONAL", locale: userLocale?.locale || "fr", planCode }))) {
      return NextResponse.json({ reasonCode: "MODEL_UNAVAILABLE", message: getAiErrorMessage("MODEL_UNAVAILABLE", userLocale?.locale) }, { status: 400 });
    }
  }

  if (data.action === "update") {
    let projectName = data.projectName || null;
    const projectId = data.projectId || null;
    if (projectId) {
      const project = await prisma.conversationProject.findFirst({
        where: { id: projectId, userId: session.userId, organizationId },
        select: { id: true, name: true },
      });
      if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
      projectName = project.name;
    }
    await prisma.conversation.update({
      where: { id },
      data: {
        ...(data.title ? { title: data.title } : {}),
        ...(typeof data.projectName !== "undefined" || typeof data.projectId !== "undefined" ? { projectName, projectId } : {}),
      },
    });
  }

  const now = new Date();
  const shouldTouchPreference = data.action !== "update" ||
    typeof data.modelOverride !== "undefined" || typeof data.responseStyle !== "undefined" ||
    typeof data.responseLength !== "undefined" || typeof data.useCompanyContext !== "undefined" ||
    typeof data.useKnowledge !== "undefined" || typeof data.reasoningEffort !== "undefined" || typeof data.customInstructions !== "undefined";

  if (shouldTouchPreference) {
    const preferenceData = {
      ...(data.action === "configure" ? {
        useAccountProfile: data.useAccountProfile,
        useProfessionalProfile: data.useProfessionalProfile,
        usePersonalActivities: data.usePersonalActivities,
        usePersonalMemory: data.usePersonalMemory,
        usePersonalAgenda: data.usePersonalAgenda,
        focusDocumentId: data.useKnowledge === false ? null : data.focusDocumentId,
        useHistory: data.useHistory,
        useConnectedApps: data.useConnectedApps,
      } : {}),
      ...(data.action === "pin" ? { pinnedAt: now } : {}),
      ...(data.action === "unpin" ? { pinnedAt: null } : {}),
      ...(data.action === "archive" ? { archivedAt: now, pinnedAt: null } : {}),
      ...(data.action === "restore" ? { archivedAt: null } : {}),
      ...(typeof data.modelOverride !== "undefined" ? { modelOverride: data.modelOverride?.trim() || null } : {}),
      ...(typeof data.responseStyle !== "undefined" ? { responseStyle: data.responseStyle || null } : {}),
      ...(typeof data.responseLength !== "undefined" ? { responseLength: data.responseLength || null } : {}),
      ...(typeof data.reasoningEffort !== "undefined" ? { reasoningEffort: data.reasoningEffort } : {}),
      ...(typeof data.useCompanyContext !== "undefined" ? { useCompanyContext: data.useCompanyContext } : {}),
      ...(typeof data.useKnowledge !== "undefined" ? { useKnowledge: data.useKnowledge } : {}),
      ...(typeof data.customInstructions !== "undefined" ? { customInstructions: data.customInstructions?.trim() || null } : {}),
    };
    await prisma.chatConversationPreference.upsert({
      where: { conversationId: id },
      update: preferenceData,
      create: { conversationId: id, userId: session.userId, organizationId, ...preferenceData },
    });
  }

  const preference = await getChatConversationPreference({ conversationId: id, userId: session.userId, organizationId });
  await writeApiLog({
    request: req,
    statusCode: 200,
    userId: session.userId,
    startedAt,
    metadata: { action: `conversation_${data.action}`, conversationId: id },
  });
  return NextResponse.json({ ok: true, preference: chatPreferenceView(preference) });
}

export async function DELETE(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "conversation_delete_origin_denied" } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const organizationId = getActiveOrganizationId(session);
  const existing = await prisma.conversation.findFirst({ where: { id, userId: session.userId, organizationId }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });

  await prisma.$transaction([
    prisma.chatConversationPreference.deleteMany({ where: { conversationId: id, userId: session.userId, organizationId } }),
    // Lot 9: what the agent kept for this conversation leaves with it (messages written during a run,
    // documents and drafts, the plan and the question).
    prisma.aiAgentRunNote.deleteMany({ where: { run: { conversationId: id, userId: session.userId } } }),
    prisma.aiAgentRunOutput.deleteMany({ where: { run: { conversationId: id, userId: session.userId } } }),
    prisma.aiAgentRun.updateMany({ where: { conversationId: id, userId: session.userId }, data: { planJson: Prisma.DbNull, pendingQuestionJson: Prisma.DbNull } }),
    prisma.conversation.deleteMany({ where: { id, userId: session.userId, organizationId } }),
  ]);
  // The files joined to its questions go with the conversation (lot 8 4/4).
  await sweepAssistantAttachments({ userId: session.userId, limit: 200 }).catch((error) => console.error("Assistant attachment sweep failed", error));

  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { action: "conversation_delete", conversationId: id } });
  return NextResponse.json({ ok: true });
}
