import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { chatRequestSchema } from "@/lib/validators";
import { rateLimit } from "@/lib/rate-limit";
import {
  createOpenAIResponseStream,
  estimateCost,
  getOpenAIModel,
  type OpenAIInputMessage,
} from "@/lib/openai";
import { truncate } from "@/lib/format";
import { getAppSettings } from "@/lib/settings";
import { retrieveKnowledgeContext } from "@/lib/rag";
import { getCompanyContextForUser } from "@/lib/company-context";
import { performPrivateChatActionFromHistory } from "@/lib/private-chat-actions";
import { writeApiLog } from "@/lib/audit";
import { getActiveOrganizationId } from "@/lib/organizations";
import { getCanonicalAiUsageLimits } from "@/lib/billing/ai-usage-limits";
import { buildLanguageInstruction } from "@/lib/ai/prompts";
import { AI_PRODUCT_CONTEXT_VERSION } from "@/lib/ai/product-awareness";
import { getEnterpriseNavigationModules } from "@/lib/enterprise/enterprise-navigation";

export const maxDuration = 60;

function parseOpenAIEvent(block: string) {
  const data = block
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.replace(/^data:\s*/, ""))
    .join("");

  if (!data || data === "[DONE]") {
    return null;
  }

  return JSON.parse(data) as {
    type?: string;
    delta?: string;
    response?: {
      usage?: {
        input_tokens?: number;
        output_tokens?: number;
        total_tokens?: number;
      };
    };
  };
}

function buildChatPreferenceContext(style?: string | null, length?: string | null) {
  const styleInstruction = {
    PROFESSIONAL: "Réponds avec un ton professionnel, clair et orienté conseil.",
    DIRECT: "Réponds de façon directe, concise et actionnable.",
    DETAILED: "Réponds de façon pédagogique, structurée et explicative.",
    EXECUTIVE: "Réponds comme une note de synthèse pour direction: enjeux, impacts, décisions et prochaines étapes.",
  }[style || "PROFESSIONAL"] || "Réponds avec un ton professionnel, clair et orienté conseil.";

  const lengthInstruction = {
    SHORT: "Privilégie des réponses courtes, sauf si l'utilisateur demande une analyse complète.",
    BALANCED: "Privilégie une réponse équilibrée avec assez de contexte pour agir.",
    DETAILED: "Développe les points importants avec titres, listes et exemples utiles.",
  }[length || "BALANCED"] || "Privilégie une réponse équilibrée avec assez de contexte pour agir.";

  return [
    styleInstruction,
    lengthInstruction,
    "Utilise le format enrichi DTSC lorsque cela aide réellement : titres courts, listes numérotées pour les étapes, puces pour les points secondaires, **gras** pour les décisions ou éléments critiques, *italique* pour les nuances, citations et tableaux Markdown compacts pour comparer plusieurs options ou critères.",
    "N'utilise pas un tableau s'il rend la réponse moins claire; privilégie alors une structure en sections courtes lisibles sur mobile.",
  ].join("\n");
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const organizationId = getActiveOrganizationId(session);

  const limiter = await rateLimit(`chat:${session.userId}`, 30, 60 * 60 * 1000);
  if (!limiter.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json(
      { error: "Usage limit reached. Please try again later." },
      { status: 429 }
    );
  }

  const body = chatRequestSchema.safeParse(await req.json());
  if (!body.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid chat request" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      status: true,
      locale: true,
      preferredModel: true,
      chatResponseStyle: true,
      chatResponseLength: true,
    },
  });

  if (!user || user.status !== "ACTIVE") {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Account unavailable" }, { status: 403 });
  }

  const settings = await getAppSettings();
  if (!settings.chatbotEnabled || settings.maintenanceMode) {
    await writeApiLog({ request: req, statusCode: 503, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Chatbot temporarily disabled" }, { status: 503 });
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const resetAt = new Date(today);
  resetAt.setDate(resetAt.getDate() + 1);
  const [messagesToday, tokensToday, usageLimits] = await Promise.all([
    prisma.message.count({
      where: { userId: session.userId, organizationId, role: "user", createdAt: { gte: today } },
    }),
    prisma.usageLog.aggregate({
      where: { userId: session.userId, organizationId, createdAt: { gte: today } },
      _sum: { totalTokens: true },
    }),
    getCanonicalAiUsageLimits({ userId: session.userId, organizationId }),
  ]);

  const totalTokensToday = tokensToday._sum.totalTokens ?? 0;
  if (messagesToday >= usageLimits.dailyMessageLimit || totalTokensToday >= usageLimits.dailyTokenLimit) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt, metadata: { code: "DAILY_LIMIT_REACHED" } });
    return NextResponse.json(
      {
        error: "Daily usage limit reached",
        code: "DAILY_LIMIT_REACHED",
        usage: {
          messagesToday,
          dailyMessageLimit: usageLimits.dailyMessageLimit,
          tokensToday: totalTokensToday,
          dailyTokenLimit: usageLimits.dailyTokenLimit,
          resetAt: resetAt.toISOString(),
        },
      },
      { status: 429 }
    );
  }

  const model = getOpenAIModel(body.data.model || user.preferredModel || undefined);
  const conversation = body.data.conversationId
    ? await prisma.conversation.findFirst({
        where: { id: body.data.conversationId, userId: session.userId, organizationId },
      })
    : await prisma.conversation.create({
        data: {
          userId: session.userId,
          organizationId,
          title: truncate(body.data.content.replace(/\s+/g, " "), 72),
        },
      });

  if (!conversation) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  await prisma.message.create({
    data: {
      conversationId: conversation.id,
      userId: session.userId,
      organizationId,
      role: "user",
      content: body.data.content,
      model,
    },
  });

  const history = await prisma.message.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: "asc" },
    take: 24,
  });

  const privateAction = await performPrivateChatActionFromHistory({
    history,
    userId: session.userId,
    organizationId,
    request: req,
  }).catch((error) => {
    console.error("Private chat action failed", error);
    return { handled: false as const };
  });
  if (privateAction.handled) {
    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        organizationId,
        role: "assistant",
        content: privateAction.reply,
        model,
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });
    await writeApiLog({
      request: req,
      statusCode: 200,
      userId: session.userId,
      startedAt,
      metadata: { model, conversationId: conversation.id, ...privateAction.metadata },
    });
    return new Response(privateAction.reply, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Conversation-Id": conversation.id,
      },
    });
  }

  const [companyContext, ragContext, accessibleModules] = await Promise.all([
    getCompanyContextForUser(session.userId, organizationId).catch((error) => {
      console.error("Company context retrieval failed", error);
      return "";
    }),
    retrieveKnowledgeContext(session.userId, body.data.content, organizationId).catch((error) => {
      console.error("RAG retrieval failed", error);
      return "";
    }),
    organizationId
      ? getEnterpriseNavigationModules(organizationId, session.userId, user.locale).catch((error) => {
          console.error("AI capability context retrieval failed", error);
          return [];
        })
      : Promise.resolve([]),
  ]);

  const permissionContext = accessibleModules.length
    ? [
        `Version du contexte de capacités : ${AI_PRODUCT_CONTEXT_VERSION}.`,
        "Modules entreprise actuellement accessibles à cet utilisateur dans son contexte actif :",
        ...accessibleModules.map((module) => `- ${module.label}: ${module.description}`),
        "Cette liste provient du résolveur canonique DTSC (permissions, plan, secteur et dépendances). Ne présente comme accessible aucun module entreprise absent de cette liste.",
      ].join("\n")
    : `Version du contexte de capacités : ${AI_PRODUCT_CONTEXT_VERSION}. Aucun module entreprise accessible n'est exposé dans le contexte actif.`;

  const messages: OpenAIInputMessage[] = [
    {
      role: "user" as const,
      content: [
        "Politique commune de langue, présentation et actualité produit DTSC.",
        await buildLanguageInstruction(user.locale || "fr"),
        "",
        "Capacités réellement accessibles dans le contexte actif de l'utilisateur.",
        permissionContext,
        "",
        "Préférences de réponse configurées par l'utilisateur dans DTSC Platform.",
        buildChatPreferenceContext(user.chatResponseStyle, user.chatResponseLength),
      ].join("\n"),
    },
    ...(companyContext
      ? [
          {
            role: "user" as const,
            content: [
              "Contexte entreprise privé fourni par l'utilisateur.",
              "Utilise ce contexte pour adapter tes réponses à son entreprise, son poste, ses activités, ses objectifs et ses contraintes.",
              "Ne divulgue pas ce contexte à des tiers et ne l'utilise que pour aider l'utilisateur dans cette conversation.",
              "",
              companyContext,
            ].join("\n"),
          },
        ]
      : []),
    ...(ragContext
      ? [
          {
            role: "user" as const,
            content: [
              "Contexte documentaire privé DTSC à utiliser seulement s'il est pertinent pour répondre.",
              "Ne cite pas une source documentaire si elle ne répond pas directement à la question.",
              "",
              ragContext,
            ].join("\n"),
          },
        ]
      : []),
    ...history.map((message) => ({
      role: message.role,
      content: message.content,
    })),
  ];

  let openAIStream: ReadableStream<Uint8Array>;
  try {
    openAIStream = await createOpenAIResponseStream({ model, messages });
  } catch (error) {
    console.error("OpenAI response failed", error);
    await writeApiLog({ request: req, statusCode: 502, userId: session.userId, startedAt, metadata: { model } });
    return NextResponse.json(
      { error: "Unable to generate the assistant response." },
      { status: 502 }
    );
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = openAIStream.getReader();
      let buffer = "";
      let assistantContent = "";
      let usage = {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";

          for (const block of blocks) {
            const event = parseOpenAIEvent(block);
            if (!event) {
              continue;
            }

            if (event.type === "response.output_text.delta" && event.delta) {
              assistantContent += event.delta;
              controller.enqueue(encoder.encode(event.delta));
            }

            if (event.type === "response.completed" && event.response?.usage) {
              usage = {
                inputTokens: event.response.usage.input_tokens ?? 0,
                outputTokens: event.response.usage.output_tokens ?? 0,
                totalTokens: event.response.usage.total_tokens ?? 0,
              };
            }
          }
        }

        if (assistantContent.trim()) {
          await prisma.message.create({
            data: {
              conversationId: conversation.id,
              organizationId,
              role: "assistant",
              content: assistantContent,
              model,
              tokensUsed: usage.totalTokens || null,
            },
          });

          await prisma.usageLog.create({
            data: {
              userId: session.userId,
              organizationId,
              conversationId: conversation.id,
              model,
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
              totalTokens: usage.totalTokens,
              estimatedCost: estimateCost({ model, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens }) ?? undefined,
            },
          });

          await prisma.conversation.update({
            where: { id: conversation.id },
            data: { updatedAt: new Date() },
          });

          await writeApiLog({
            request: req,
            statusCode: 200,
            userId: session.userId,
            startedAt,
            metadata: { model, conversationId: conversation.id, totalTokens: usage.totalTokens },
          });
        }
      } catch (error) {
        console.error("Streaming failed", error);
        controller.enqueue(
          encoder.encode(
            "\n\nUne erreur est survenue pendant la génération. Veuillez réessayer."
          )
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Conversation-Id": conversation.id,
    },
  });
}
