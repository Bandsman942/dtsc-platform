import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { chatPreferenceView, getChatConversationPreferences } from "@/lib/assistant-conversation-preferences";
import { writeApiLog } from "@/lib/audit";
import { getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const organizationId = getActiveOrganizationId(session);
  const params = new URL(req.url).searchParams;
  const paged = params.get("history") === "1";
  const filter = params.get("filter") || "ALL";
  const query = (params.get("q") || "").trim();
  const offset = Number(params.get("offset") || 0);
  const pageSize = 40;
  if (paged && (!["ALL", "PINNED", "ARCHIVED"].includes(filter) || query.length > 160 || !Number.isSafeInteger(offset) || offset < 0 || offset > 100_000)) return NextResponse.json({ error: "INVALID_HISTORY_FILTER" }, { status: 400 });
  const historyIds = paged ? await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT c.id FROM "Conversation" c
    LEFT JOIN "ChatConversationPreference" cp ON cp."conversationId" = c.id AND cp."userId" = c."userId" AND cp."organizationId" IS NOT DISTINCT FROM c."organizationId"
    LEFT JOIN "ConversationProject" p ON p.id = c."projectId" AND p."userId" = c."userId" AND p."organizationId" IS NOT DISTINCT FROM c."organizationId"
    WHERE c."userId" = ${session.userId} AND c."organizationId" IS NOT DISTINCT FROM ${organizationId}::text
      AND ((${filter} = 'ARCHIVED' AND cp."archivedAt" IS NOT NULL) OR (${filter} <> 'ARCHIVED' AND cp."archivedAt" IS NULL AND (${filter} <> 'PINNED' OR cp."pinnedAt" IS NOT NULL)))
      AND (${query} = '' OR strpos(lower(c.title), lower(${query})) > 0 OR strpos(lower(COALESCE(p.name, c."projectName", '')), lower(${query})) > 0 OR EXISTS (SELECT 1 FROM "Message" m WHERE m."conversationId" = c.id AND m."organizationId" IS NOT DISTINCT FROM c."organizationId" AND m.role IN ('user', 'assistant') AND strpos(lower(m.content), lower(${query})) > 0))
    ORDER BY (cp."pinnedAt" IS NOT NULL) DESC, c."updatedAt" DESC, c.id DESC
    LIMIT ${pageSize + 1} OFFSET ${offset}` : null;
  const orderedIds = historyIds?.slice(0, pageSize).map(item => item.id);
  const conversations = await prisma.conversation.findMany({
    where: { userId: session.userId, organizationId, ...(orderedIds ? { id: { in: orderedIds } } : {}) },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    include: {
      project: { select: { id: true, name: true } },
      _count: { select: { messages: true } },
    },
    take: paged ? pageSize : 200,
  });
  const preferences = await getChatConversationPreferences({
    conversationIds: conversations.map((conversation) => conversation.id),
    userId: session.userId,
    organizationId,
  });
  const preferenceByConversationId = new Map(preferences.map((preference) => [preference.conversationId, preference]));

  const byId = new Map(conversations.map(item => [item.id, item]));
  const ordered = orderedIds ? orderedIds.flatMap(id => { const item = byId.get(id); return item ? [item] : []; }) : conversations;
  return NextResponse.json({
    ...(historyIds ? { hasMore: historyIds.length > pageSize, nextOffset: offset + pageSize } : {}),
    conversations: ordered.map((conversation) => ({
      ...conversation,
      preference: chatPreferenceView(preferenceByConversationId.get(conversation.id) || null),
    })),
  });
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "conversation_create_origin_denied" } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(getRateLimitKey(req, `conversation-create:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const organizationId = getActiveOrganizationId(session);
  const conversation = await prisma.conversation.create({
    data: {
      userId: session.userId,
      organizationId,
      title: "Nouvelle conversation",
    },
  });

  await writeApiLog({
    request: req,
    statusCode: 200,
    userId: session.userId,
    startedAt,
    metadata: { action: "conversation_create", conversationId: conversation.id },
  });

  return NextResponse.json({ conversation: { ...conversation, preference: chatPreferenceView(null) } });
}
