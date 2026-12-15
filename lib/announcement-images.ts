import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { parseFragment } from "parse5";
import type { Prisma } from "@prisma/client";
import { env } from "@/lib/env";
import { sanitizeRichHtml } from "@/lib/rich-content";

export const ANNOUNCEMENT_IMAGE_PREFIX = "announcement-assets/";
const URL_PREFIX = "/api/announcements/images/";
const TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_BYTES = 1_600_000;
const ID = /^[A-Za-z0-9_-]{1,120}$/;
const FILE = /^[a-f0-9-]{36}\.(png|jpg|webp)$/;
type ImageAsset = { storagePath: string; uploaderId: string; mimeType: string; sizeBytes: number; altText?: string | null; sortOrder: number };
type RichNode = { tagName?: string; attrs?: Array<{ name: string; value: string }>; childNodes?: RichNode[] };

export function announcementImageContext(scope: string, organizationId: string | null) {
  if (scope === "ORGANIZATION_ONLY") {
    if (!organizationId || !ID.test(organizationId)) throw new Error("ANNOUNCEMENT_IMAGE_CONTEXT");
    return "org-" + organizationId;
  }
  if (["DTSC_OFFICIAL", "COMMUNITY", "GLOBAL_PUBLIC", "GLOBAL_PRIVATE"].includes(scope)) return "global";
  throw new Error("ANNOUNCEMENT_IMAGE_CONTEXT");
}
export function parseAnnouncementImagePath(path: string[]) {
  const [context, uploaderId, name] = path;
  if (path.length !== 3 || !context || !uploaderId || !name || !ID.test(uploaderId) || !FILE.test(name) ||
      !(context === "global" || context.startsWith("org-") && ID.test(context.slice(4)))) return null;
  return { context, uploaderId, storagePath: ANNOUNCEMENT_IMAGE_PREFIX + path.join("/") };
}
async function privateStorage() {
  if (!env.SUPABASE_STORAGE_URL || !env.SUPABASE_STORAGE_SERVICE_ROLE_KEY || !env.SUPABASE_STORAGE_BUCKET) throw new Error("ANNOUNCEMENT_IMAGE_STORAGE_UNAVAILABLE");
  const storage = createClient(env.SUPABASE_STORAGE_URL, env.SUPABASE_STORAGE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }).storage;
  const bucket = await storage.getBucket(env.SUPABASE_STORAGE_BUCKET);
  if (bucket.error || bucket.data?.public !== false) throw new Error("ANNOUNCEMENT_IMAGE_STORAGE_UNAVAILABLE");
  return storage.from(env.SUPABASE_STORAGE_BUCKET);
}
function signatureValid(bytes: Buffer, type: string) {
  if (type === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (type === "image/jpeg") return bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}
export async function uploadAnnouncementImage(input: { uploaderId: string; scope: string; organizationId: string | null; file: File }) {
  if (!ID.test(input.uploaderId) || !TYPES.has(input.file.type) || input.file.size < 1 || input.file.size > MAX_BYTES) throw new Error("ANNOUNCEMENT_IMAGE_INVALID");
  const bytes = Buffer.from(await input.file.arrayBuffer());
  if (!signatureValid(bytes, input.file.type)) throw new Error("ANNOUNCEMENT_IMAGE_INVALID");
  const extension = input.file.type === "image/png" ? "png" : input.file.type === "image/jpeg" ? "jpg" : "webp";
  const parts = [announcementImageContext(input.scope, input.organizationId), input.uploaderId, randomUUID() + "." + extension];
  const storagePath = ANNOUNCEMENT_IMAGE_PREFIX + parts.join("/");
  const storage = await privateStorage();
  const { error } = await storage.upload(storagePath, bytes, { contentType: input.file.type, upsert: false });
  if (error) throw new Error("ANNOUNCEMENT_IMAGE_STORAGE_UNAVAILABLE");
  return { path: storagePath, url: URL_PREFIX + parts.join("/") };
}
export async function downloadAnnouncementImage(storagePath: string) {
  const storage = await privateStorage();
  const { data, error } = await storage.download(storagePath);
  if (error || !data || !TYPES.has(data.type) || data.size > MAX_BYTES) throw new Error("ANNOUNCEMENT_IMAGE_UNAVAILABLE");
  return data;
}

/** Link only uploads owned by this author/context, or media already linked to this announcement. */
export async function prepareAnnouncementImages(input: { content: string; actorId: string; scope: string; organizationId: string | null; existing?: ImageAsset[] }): Promise<ImageAsset[]> {
  const refs = new Map<string, { context: string; uploaderId: string; storagePath: string; altText: string }>();
  function visit(node: RichNode) {
    if (node.tagName === "img") {
      const src = node.attrs?.find((attr) => attr.name === "src")?.value;
      if (src?.startsWith(URL_PREFIX)) {
        const parsed = parseAnnouncementImagePath(src.slice(URL_PREFIX.length).split("/"));
        if (!parsed) throw new Error("ANNOUNCEMENT_IMAGE_INVALID");
        refs.set(parsed.storagePath, { ...parsed, altText: node.attrs?.find((attr) => attr.name === "alt")?.value?.slice(0, 300) || "" });
      }
    }
    for (const child of node.childNodes || []) visit(child);
  }
  visit(parseFragment(sanitizeRichHtml(input.content)) as unknown as RichNode);
  if (!refs.size) return [];
  if (refs.size > 20) throw new Error("ANNOUNCEMENT_IMAGE_INVALID");
  const expected = announcementImageContext(input.scope, input.organizationId);
  let storage: Awaited<ReturnType<typeof privateStorage>> | null = null;
  const assets: ImageAsset[] = [];
  for (const ref of refs.values()) {
    const existing = input.existing?.find((item) => item.storagePath === ref.storagePath);
    if (existing) { assets.push({ ...existing, altText: ref.altText, sortOrder: assets.length }); continue; }
    if (ref.uploaderId !== input.actorId || ref.context !== expected) throw new Error("ANNOUNCEMENT_IMAGE_INVALID");
    storage ??= await privateStorage();
    const result = await storage.info(ref.storagePath);
    const mimeType = result.data?.contentType;
    const sizeBytes = result.data?.size;
    if (result.error || !mimeType || !TYPES.has(mimeType) || typeof sizeBytes !== "number" || sizeBytes < 1 || sizeBytes > MAX_BYTES) throw new Error("ANNOUNCEMENT_IMAGE_INVALID");
    assets.push({ storagePath: ref.storagePath, uploaderId: ref.uploaderId, mimeType, sizeBytes, altText: ref.altText, sortOrder: assets.length });
  }
  return assets;
}
export async function replaceAnnouncementImages(tx: Prisma.TransactionClient, announcementId: string, assets: ImageAsset[]) {
  const retained = assets.map((asset) => asset.storagePath);
  await tx.announcementMedia.updateMany({ where: { announcementId, storagePath: { startsWith: ANNOUNCEMENT_IMAGE_PREFIX, notIn: retained }, deletedAt: null }, data: { status: "REMOVED", deletedAt: new Date() } });
  for (const asset of assets) {
    const data = { uploaderId: asset.uploaderId, mimeType: asset.mimeType, sizeBytes: asset.sizeBytes, altText: asset.altText, sortOrder: asset.sortOrder, status: "ACTIVE", deletedAt: null };
    const prior = await tx.announcementMedia.findFirst({ where: { announcementId, storagePath: asset.storagePath }, orderBy: [{ deletedAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }], select: { id: true } });
    if (prior) {
      await tx.announcementMedia.update({ where: { id: prior.id }, data });
      await tx.announcementMedia.updateMany({ where: { announcementId, storagePath: asset.storagePath, id: { not: prior.id }, deletedAt: null }, data: { status: "REMOVED", deletedAt: new Date() } });
    } else await tx.announcementMedia.create({ data: { announcementId, storagePath: asset.storagePath, ...data } });
  }
}
