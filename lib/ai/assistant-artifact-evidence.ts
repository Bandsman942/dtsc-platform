import type { Prisma } from "@prisma/client";
import { z } from "zod";
import type { ArtifactEvidence } from "@/lib/ai/assistant-artifact-contract";

const citationSchema = z.object({
  sourceId: z.string().min(1).max(128),
  sourceVersion: z.number().int().positive(),
  indexVersion: z.string().min(1).max(160),
  pageNumber: z.number().int().positive().nullable().optional(),
  section: z.string().max(250).nullable().optional(),
});
/** Only persisted retrieval metadata; never parse links from model output or expose
 * metadata of sources the caller can no longer read. No claim-level verification. */
export async function readArtifactEvidence(db: Prisma.TransactionClient, input: {
  organizationId: string; userId: string; messageId: string; canReadSensitive: boolean;
}): Promise<ArtifactEvidence> {
  const checkedAt = new Date().toISOString();
  const message = await db.enterpriseAiMessage.findFirst({
    where: { id: input.messageId, organizationId: input.organizationId, role: "assistant", deletedAt: null, conversation: { organizationId: input.organizationId, userId: input.userId, deletedAt: null } },
    select: { citationsJson: true },
  });
  const raw = Array.isArray(message?.citationsJson) ? message.citationsJson.slice(0, 24) : [];
  const references = raw.flatMap(value => { const parsed = citationSchema.safeParse(value); return parsed.success ? [parsed.data] : []; });
  const sources = references.length ? await db.enterpriseAiKnowledgeSource.findMany({
    where: { organizationId: input.organizationId, id: { in: [...new Set(references.map(item => item.sourceId))] }, status: "READY", archivedAt: null, confidentiality: { in: input.canReadSensitive ? ["PUBLIC","INTERNAL","CONFIDENTIAL","MANAGERS_ONLY"] : ["PUBLIC","INTERNAL"] } },
    select: { id: true, title: true, sourceVersion: true, indexVersion: true, indexedAt: true },
  }) : [];
  const byId = new Map(sources.map(item => [item.id,item]));
  const visible: ArtifactEvidence["sources"] = [];
  for (const reference of references) {
    const source = byId.get(reference.sourceId);
    if (!source) continue;
    const current = source.sourceVersion === reference.sourceVersion && source.indexVersion === reference.indexVersion;
    visible.push({ title: source.title.slice(0,250), sourceVersion: reference.sourceVersion, pageNumber: current ? reference.pageNumber ?? null : null, section: current ? reference.section ?? null : null, indexedAt: source.indexedAt?.toISOString() ?? null, status: current ? "current" : "changed" });
  }
  return { status: raw.length ? "recorded" : "not_recorded", checkedAt, unavailableCount: raw.length - visible.length, sources: visible };
}
