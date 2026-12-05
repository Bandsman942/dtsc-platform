import { z } from "zod";

export const ARTIFACT_CONTENT_LIMIT = 100_000;
export const ARTIFACT_VERSION_LIMIT = 30;
export const artifactScope = z.enum(["personal", "enterprise"]);
export type ArtifactScope = z.infer<typeof artifactScope>;
const sourceId = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
export const artifactReadSchema = z.strictObject({
  scope: artifactScope, messageId: sourceId,
  revision: z.coerce.number().int().min(1).max(ARTIFACT_VERSION_LIMIT).optional(),
});
export const artifactSaveSchema = z.strictObject({
  scope: artifactScope, messageId: sourceId,
  expectedRevision: z.number().int().min(0).max(ARTIFACT_VERSION_LIMIT - 1),
  title: z.string().trim().min(1).max(160),
  content: z.string().min(1).max(ARTIFACT_CONTENT_LIMIT).refine(value => Boolean(value.trim())),
});

export type ArtifactVersion = { id: string; revision: number; title: string; content: string; createdAt: string };
export const ASSISTANT_ARTIFACT_ENDPOINT = "/api/chat/v2?operation=artifact";
export type ArtifactEvidenceSource = { title: string; sourceVersion: number; pageNumber: number | null; section: string | null; indexedAt: string | null; status: "current" | "changed" };
export type ArtifactEvidence = { status: "recorded" | "not_recorded"; checkedAt: string; unavailableCount: number; sources: ArtifactEvidenceSource[] };
export type ArtifactSnapshot = {
  original: string; canEdit: boolean; latestRevision: number; evidence: ArtifactEvidence;
  selected: ArtifactVersion | null; versions: Array<Omit<ArtifactVersion, "content">>;
};

/** Export only a saved snapshot. Never execute/render the content. */
export function artifactExport(version: ArtifactVersion, format: "md" | "txt" | "json") {
  const basename = version.title.normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "document";
  return {
    filename: basename + "-v" + version.revision + "." + format,
    mime: format === "json" ? "application/json;charset=utf-8" : format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
    text: format === "json" ? JSON.stringify({ title: version.title, revision: version.revision, createdAt: version.createdAt, content: version.content }, null, 2) : version.content,
  };
}
