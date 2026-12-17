import { prisma } from "@/lib/prisma";
import type { EnterpriseAiAccess } from "@/lib/enterprise-ai/access";

export function currentEnterpriseAiPeriod(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

// Read-only canonical organization counters shared by the AI usage endpoint and billing.
export async function getEnterpriseAiOrganizationUsage(organizationId: string, periodStart = currentEnterpriseAiPeriod()) {
  const [organizationUsage, sourceCount, sourceStorage] = await Promise.all([
    prisma.enterpriseAiUsage.aggregate({
      where: { organizationId, periodStart },
      _sum: { messageCount: true, inputTokens: true, outputTokens: true, totalTokens: true },
    }),
    prisma.enterpriseAiKnowledgeSource.count({ where: { organizationId, archivedAt: null, status: { not: "ARCHIVED" } } }),
    prisma.enterpriseAiKnowledgeSource.aggregate({
      where: { organizationId, archivedAt: null, status: { not: "ARCHIVED" } },
      _sum: { sizeBytes: true },
    }),
  ]);
  return {
    messageCount: organizationUsage._sum.messageCount || 0,
    inputTokens: organizationUsage._sum.inputTokens || 0,
    outputTokens: organizationUsage._sum.outputTokens || 0,
    totalTokens: organizationUsage._sum.totalTokens || 0,
    knowledgeSources: sourceCount,
    storageMb: Math.ceil((sourceStorage._sum.sizeBytes || 0) / (1024 * 1024)),
  };
}

export async function getEnterpriseAiUsageSnapshot(organizationId: string, userId: string, access: EnterpriseAiAccess) {
  const periodStart = currentEnterpriseAiPeriod();
  const [userUsage, organization] = await Promise.all([
    prisma.enterpriseAiUsage.findUnique({
      where: { organizationId_userId_periodStart: { organizationId, userId, periodStart } },
      select: { messageCount: true, inputTokens: true, outputTokens: true, totalTokens: true },
    }),
    getEnterpriseAiOrganizationUsage(organizationId, periodStart),
  ]);
  return {
    periodStart: periodStart.toISOString(),
    user: {
      messageCount: userUsage?.messageCount || 0,
      inputTokens: userUsage?.inputTokens || 0,
      outputTokens: userUsage?.outputTokens || 0,
      totalTokens: userUsage?.totalTokens || 0,
    },
    organization,
    limits: {
      monthlyMessages: access.limits.maxEnterpriseAiMonthlyMessages,
      monthlyTokens: access.limits.maxEnterpriseAiMonthlyTokens,
      knowledgeSources: access.limits.maxEnterpriseAiKnowledgeSources,
      storageMb: access.limits.maxEnterpriseAiStorageMb,
      readToolsEnabled: access.canUseReadTools,
      actionDraftsEnabled: access.canUseActionDrafts,
    },
    remaining: {
      monthlyMessages: Math.max(access.limits.maxEnterpriseAiMonthlyMessages - organization.messageCount, 0),
      monthlyTokens: Math.max(access.limits.maxEnterpriseAiMonthlyTokens - organization.totalTokens, 0),
      knowledgeSources: Math.max(access.limits.maxEnterpriseAiKnowledgeSources - organization.knowledgeSources, 0),
      storageMb: Math.max(access.limits.maxEnterpriseAiStorageMb - organization.storageMb, 0),
    },
  };
}

export async function assertEnterpriseAiMessageQuota(organizationId: string, userId: string, access: EnterpriseAiAccess) {
  const snapshot = await getEnterpriseAiUsageSnapshot(organizationId, userId, access);
  if (snapshot.remaining.monthlyMessages <= 0 || snapshot.remaining.monthlyTokens <= 0) {
    return { ok: false as const, snapshot };
  }
  return { ok: true as const, snapshot };
}

export async function recordEnterpriseAiUsage({
  organizationId,
  assistantId,
  conversationId,
  userId,
  inputTokens,
  outputTokens,
  estimatedCost,
}: {
  organizationId: string;
  assistantId: string;
  conversationId: string;
  userId: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCost?: number | null;
}) {
  const periodStart = currentEnterpriseAiPeriod();
  const totalTokens = inputTokens + outputTokens;
  return prisma.enterpriseAiUsage.upsert({
    where: { organizationId_userId_periodStart: { organizationId, userId, periodStart } },
    create: {
      organizationId,
      assistantId,
      conversationId,
      userId,
      periodStart,
      messageCount: 1,
      inputTokens,
      outputTokens,
      totalTokens,
      estimatedCost: estimatedCost || 0,
    },
    update: {
      assistantId,
      conversationId,
      messageCount: { increment: 1 },
      inputTokens: { increment: inputTokens },
      outputTokens: { increment: outputTokens },
      totalTokens: { increment: totalTokens },
      estimatedCost: { increment: estimatedCost || 0 },
    },
  });
}
