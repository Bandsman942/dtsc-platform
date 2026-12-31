import { prisma } from "@/lib/prisma";

const PAUSE_MS = 60 * 60 * 1000;
const REFUSALS = 2;

/**
 * Models the provider keeps refusing to us (#1496). The refusal is about the account, not about one person or one
 * company, so two in a row pause the model everywhere. After an hour without a call it is tried again.
 * A failed read pauses nothing: this is a way to answer faster, never a permission.
 */
export async function getPausedAiModelCodes(now = new Date()): Promise<ReadonlySet<string>> {
  const since = new Date(now.getTime() - PAUSE_MS);
  const refused = await prisma.aiProviderAttempt.groupBy({
    by: ["modelCode"],
    where: { status: "FAILED", reasonCode: "MODEL_ACCESS_DENIED", createdAt: { gte: since } },
    _count: { _all: true },
    _max: { createdAt: true },
  }).catch(() => []);
  const candidates = refused.filter((row) => row._count._all >= REFUSALS);
  if (!candidates.length) return new Set();
  const answered = await prisma.aiProviderAttempt.groupBy({
    by: ["modelCode"],
    where: { status: "SUCCESS", createdAt: { gte: since }, modelCode: { in: candidates.map((row) => row.modelCode) } },
    _max: { createdAt: true },
  }).catch(() => []);
  const lastAnswer = new Map(answered.map((row) => [row.modelCode, row._max.createdAt?.getTime() ?? 0]));
  return new Set(candidates.filter((row) => (row._max.createdAt?.getTime() ?? 0) > (lastAnswer.get(row.modelCode) ?? 0)).map((row) => row.modelCode));
}
