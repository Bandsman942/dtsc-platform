import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sweepAssistantAttachments } from "@/lib/ai/assistant-attachments";

/**
 * Erases the conversations of the enterprise assistant (#1361).
 * - A conversation that received no message for the number of days chosen by the company. Pinned and archived ones follow the same rule.
 * - A conversation or a message that its author deleted: gone within 30 days, the promise of the screen and of the privacy policy.
 * What the assistant created in the ERP stays, with its receipt. Usage counters stay without any content.
 */
/** One day less than the promise, because the run is nightly. */
export const DELETED_CONTENT_DAYS = 29;
export const DEFAULT_RETENTION_DAYS = 365;
export const RETENTION_AUDIT_ACTION = "ENTERPRISE_AI_RETENTION_APPLIED";
const BATCH = 200;
const TIME_BUDGET_MS = 40_000;

/** Off in Production until the owner turns it on: an erasure cannot be undone. */
export const enterpriseAiRetentionActive = () => process.env.VERCEL_ENV !== "production" || process.env.ENTERPRISE_AI_RETENTION_CRON_ENABLED === "true";

const silentSince = (days: Prisma.Sql, now: Date) => Prisma.sql`
  c."createdAt" < ${now}::timestamp - make_interval(days => ${days})
  AND (c."lastMessageAt" IS NULL OR c."lastMessageAt" < ${now}::timestamp - make_interval(days => ${days}))
  AND NOT EXISTS (
    SELECT 1 FROM "EnterpriseAiMessage" m
    WHERE m."organizationId" = c."organizationId" AND m."conversationId" = c."id"
      AND m."createdAt" >= ${now}::timestamp - make_interval(days => ${days})
  )`;

/** Conversations still visible to their author that this duration would erase at the next run. */
export async function countExpiredConversations(organizationId: string, retentionDays: number, now = new Date()) {
  const [row] = await prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
    SELECT COUNT(*) AS "count" FROM "EnterpriseAiConversation" c
    WHERE c."organizationId" = ${organizationId} AND c."deletedAt" IS NULL AND ${silentSince(Prisma.sql`${retentionDays}::int`, now)}`);
  return Number(row?.count ?? 0);
}

type Counts = { expired: number; deleted: number; messages: number };
type Tally = Map<string, Counts>;
const add = (tally: Tally, organizationId: string, key: keyof Counts, value = 1) => {
  const counts = tally.get(organizationId) || { expired: 0, deleted: 0, messages: 0 };
  counts[key] += value;
  tally.set(organizationId, counts);
};

/** The proof is written with the erasure or not at all. It holds numbers, never a title or a text. */
async function writeProof(tx: Prisma.TransactionClient, tally: Tally) {
  await tx.auditLog.createMany({
    data: [...tally].map(([organizationId, counts]) => ({
      organizationId, action: RETENTION_AUDIT_ACTION, entity: "EnterpriseAiConversation", riskLevel: "HIGH",
      metadata: { expiredConversations: counts.expired, deletedConversations: counts.deleted, deletedMessages: counts.messages },
    })),
  });
}

async function eraseConversations(now: Date) {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string; organizationId: string; hidden: boolean }>>(Prisma.sql`
      SELECT c."id", c."organizationId", c."deletedAt" IS NOT NULL AS "hidden"
      FROM "EnterpriseAiConversation" c
      LEFT JOIN "EnterpriseAiSetting" s ON s."organizationId" = c."organizationId"
      WHERE c."deletedAt" < ${now}::timestamp - make_interval(days => ${DELETED_CONTENT_DAYS}::int)
        OR (${silentSince(Prisma.sql`COALESCE(s."retentionDays", ${DEFAULT_RETENTION_DAYS}::int)`, now)})
      ORDER BY c."organizationId", c."createdAt"
      LIMIT ${BATCH}
      FOR UPDATE OF c SKIP LOCKED`);
    if (!rows.length) return { rows: 0, tally: new Map() as Tally };
    const ids = rows.map((row) => row.id);
    const inConversations = { conversationId: { in: ids } };

    // Copies that no foreign key links to the conversation. The rows used for costs and evidence stay, without their content.
    const messages = await tx.enterpriseAiMessage.findMany({ where: inConversations, select: { id: true } });
    await tx.enterpriseAiMessageFeedback.deleteMany({ where: { messageId: { in: messages.map((message) => message.id) } } });
    await tx.enterpriseAiConversationPreference.deleteMany({ where: inConversations });
    await tx.enterpriseAiToolCall.updateMany({ where: inConversations, data: { inputJson: Prisma.DbNull, outputJson: Prisma.DbNull, errorMessage: null } });
    await tx.aiToolConfirmation.updateMany({ where: inConversations, data: { argumentsJson: Prisma.DbNull } });
    await tx.aiToolExecution.updateMany({ where: { ...inConversations, toolMode: { in: ["READ", "PREPARE"] } }, data: { resultJson: Prisma.DbNull } });
    await tx.aiAgentStep.updateMany({ where: { run: { enterpriseConversationId: { in: ids } } }, data: { metadataJson: Prisma.DbNull } });
    // Lot 9 3/5: what the person wrote to the agent while it worked leaves too.
    await tx.aiAgentRunNote.deleteMany({ where: { run: { enterpriseConversationId: { in: ids } } } });
    // Lot 9 4/5: documents and drafts produced by the agent leave too.
    await tx.aiAgentRunOutput.deleteMany({ where: { run: { enterpriseConversationId: { in: ids } } } });
    // Lot 9 2/5: the plan, the question and its answer are content too.
    await tx.aiAgentRun.updateMany({ where: { enterpriseConversationId: { in: ids } }, data: { metadataJson: Prisma.DbNull, planJson: Prisma.DbNull, pendingQuestionJson: Prisma.DbNull } });
    // Messages, Studio documents and research leave with the conversation.
    await tx.enterpriseAiConversation.deleteMany({ where: { id: { in: ids } } });

    const tally: Tally = new Map();
    for (const row of rows) add(tally, row.organizationId, row.hidden ? "deleted" : "expired");
    await writeProof(tx, tally);
    return { rows: rows.length, tally };
  }, { timeout: 20_000 });
}

async function eraseDeletedMessages(now: Date) {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.enterpriseAiMessage.findMany({
      where: { deletedAt: { lt: new Date(now.getTime() - DELETED_CONTENT_DAYS * 86_400_000) } },
      select: { id: true, organizationId: true }, orderBy: { id: "asc" }, take: BATCH,
    });
    if (!rows.length) return { rows: 0, tally: new Map() as Tally };
    const ids = rows.map((row) => row.id);
    await tx.enterpriseAiMessageFeedback.deleteMany({ where: { messageId: { in: ids } } });
    await tx.enterpriseAiMessage.deleteMany({ where: { id: { in: ids } } });
    const tally: Tally = new Map();
    for (const row of rows) add(tally, row.organizationId, "messages");
    await writeProof(tx, tally);
    return { rows: rows.length, tally };
  }, { timeout: 20_000 });
}

/** One nightly run. A large backlog continues the next night. */
export async function applyEnterpriseAiRetention(now = new Date()) {
  const deadline = Date.now() + TIME_BUDGET_MS;
  const total: Counts = { expired: 0, deleted: 0, messages: 0 };
  const companies = new Set<string>();
  let complete = true;
  for (const erase of [eraseConversations, eraseDeletedMessages]) {
    for (;;) {
      if (Date.now() >= deadline) { complete = false; break; }
      const { rows, tally } = await erase(now);
      for (const [organizationId, counts] of tally) {
        companies.add(organizationId);
        for (const key of ["expired", "deleted", "messages"] as const) total[key] += counts[key];
      }
      if (rows < BATCH) break;
    }
  }
  // Files of the assistants whose question was just erased, or never sent (lot 8 4/4).
  const attachments = Date.now() < deadline ? await sweepAssistantAttachments({ now, limit: 500 }).catch(() => ({ erased: 0 })) : { erased: 0 };
  return { companies: companies.size, expiredConversations: total.expired, deletedConversations: total.deleted, deletedMessages: total.messages, erasedAttachments: attachments.erased, complete };
}
