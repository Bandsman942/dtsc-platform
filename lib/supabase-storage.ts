import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";
import { env } from "@/lib/env";
import { isSafeOperationFilePath } from "@/lib/operation-file-policy";
import { resolveStorageContentType } from "@/lib/storage-content-type";

function createSupabaseStorageClient() {
  return createClient(env.SUPABASE_STORAGE_URL!, env.SUPABASE_STORAGE_SERVICE_ROLE_KEY!, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function isSupabaseStorageConfigured() {
  return Boolean(env.SUPABASE_STORAGE_URL && env.SUPABASE_STORAGE_SERVICE_ROLE_KEY);
}

export async function uploadKnowledgeFileToSupabase({
  userId,
  documentId,
  file,
}: {
  userId: string;
  documentId: string;
  file: File;
}) {
  if (!isSupabaseStorageConfigured()) {
    return null;
  }

  const client = createSupabaseStorageClient();
  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
  const storagePath = `${userId}/${documentId}/${safeFileName}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).upload(storagePath, buffer, {
    contentType: resolveStorageContentType(file.name, file.type),
    upsert: false,
  });

  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }

  return {
    bucket: env.SUPABASE_STORAGE_BUCKET,
    path: data.path,
  };
}

export async function uploadProfileAvatarToSupabase({
  userId,
  file,
  kind = "avatar",
}: {
  userId: string;
  file: File;
  kind?: "avatar" | "cover";
}) {
  if (!isSupabaseStorageConfigured()) {
    throw new Error("Supabase Storage is not configured");
  }

  const client = createSupabaseStorageClient();
  const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const bucket = await client.storage.getBucket(env.SUPABASE_STORAGE_BUCKET);
  if (bucket.error || bucket.data?.public !== false) throw new Error("AVATAR_STORAGE_UNAVAILABLE");
  const storagePath = `${kind === "cover" ? "profile-covers" : "avatars"}/${userId}/${randomUUID()}.${extension}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).upload(storagePath, buffer, {
    contentType: file.type || "image/jpeg",
    upsert: false,
  });

  if (error) {
    throw new Error(`Supabase Storage avatar upload failed: ${error.message}`);
  }

  return { path: data.path };
}

export async function downloadProfileAvatarFromSupabase(path: string) {
  if (!isSupabaseStorageConfigured()) {
    throw new Error("Supabase Storage is not configured");
  }

  const client = createSupabaseStorageClient();
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).download(path);

  if (error) {
    throw new Error(`Supabase Storage avatar download failed: ${error.message}`);
  }

  return data;
}

export async function uploadPublicPublicationImageToSupabase({
  userId,
  file,
}: {
  userId: string;
  file: File;
}) {
  if (!isSupabaseStorageConfigured()) {
    throw new Error("Supabase Storage is not configured");
  }

  const client = createSupabaseStorageClient();
  const extension = file.type === "image/png" ? "png" : file.type === "image/jpeg" ? "jpg" : "webp";
  const storagePath = `publications/${userId}/${randomUUID()}.${extension}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).upload(storagePath, buffer, {
    contentType: file.type || "image/webp",
    upsert: false,
  });

  if (error) {
    throw new Error(`Supabase Storage publication image upload failed: ${error.message}`);
  }

  return {
    path: data.path,
  };
}

export async function uploadOperationFileToSupabase({
  userId,
  file,
  contentType,
}: {
  userId: string;
  file: File;
  contentType?: string;
}) {
  if (!isSupabaseStorageConfigured()) {
    throw new Error("Supabase Storage is not configured");
  }

  const client = createSupabaseStorageClient();
  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
  const storagePath = `operations/${userId}/${randomUUID()}-${safeFileName}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).upload(storagePath, buffer, {
    contentType: contentType || file.type || "application/octet-stream",
    upsert: false,
  });

  if (error) {
    throw new Error(`Supabase Storage operation file upload failed: ${error.message}`);
  }

  return {
    path: data.path,
    url: `/api/admin/operation-files/${data.path.split("/").map(encodeURIComponent).join("/")}?v=${Date.now()}`,
  };
}

export async function downloadOperationFileFromSupabase(path: string) {
  if (!isSupabaseStorageConfigured()) {
    throw new Error("Supabase Storage is not configured");
  }
  if (!isSafeOperationFilePath(path)) {
    throw new Error("Invalid operation file path");
  }

  const client = createSupabaseStorageClient();
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).download(path);

  if (error) {
    throw new Error(`Supabase Storage operation file download failed: ${error.message}`);
  }

  return data;
}

export async function uploadPharmacyDocumentToSupabase({
  organizationId,
  documentId,
  file,
}: {
  organizationId: string;
  documentId: string;
  file: File;
}) {
  if (!isSupabaseStorageConfigured()) {
    throw new Error("SUPABASE_STORAGE_NOT_CONFIGURED");
  }
  const client = createSupabaseStorageClient();
  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
  const storagePath = `pharmacy/${organizationId}/${documentId}/${randomUUID()}-${safeFileName}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).upload(storagePath, buffer, {
    contentType: resolveStorageContentType(file.name, file.type),
    upsert: false,
  });
  if (error) throw new Error(`Supabase Storage pharmacy document upload failed: ${error.message}`);
  return { path: data.path };
}

export async function uploadEnterpriseAiKnowledgeFileToSupabase({
  organizationId,
  sourceId,
  file,
}: {
  organizationId: string;
  sourceId: string;
  file: File;
}) {
  if (!isSupabaseStorageConfigured()) {
    return null;
  }
  const client = createSupabaseStorageClient();
  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
  const storagePath = `enterprise-ai/${organizationId}/${sourceId}/${randomUUID()}-${safeFileName}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).upload(storagePath, buffer, {
    contentType: resolveStorageContentType(file.name, file.type),
    upsert: false,
  });
  if (error) throw new Error(`Supabase Storage enterprise AI upload failed: ${error.message}`);
  return { bucket: env.SUPABASE_STORAGE_BUCKET, path: data.path };
}

export async function downloadPharmacyDocumentFromSupabase(path: string) {
  if (!isSupabaseStorageConfigured()) throw new Error("SUPABASE_STORAGE_NOT_CONFIGURED");
  if (!path.startsWith("pharmacy/")) throw new Error("INVALID_PHARMACY_DOCUMENT_PATH");
  const client = createSupabaseStorageClient();
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).download(path);
  if (error) throw new Error(`Supabase Storage pharmacy document download failed: ${error.message}`);
  return data;
}

export async function uploadHealthDocumentToSupabase({ organizationId, documentId, file }: { organizationId: string; documentId: string; file: File }) {
  if (!isSupabaseStorageConfigured()) throw new Error("SUPABASE_STORAGE_NOT_CONFIGURED");
  const client = createSupabaseStorageClient();
  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
  const storagePath = `health/${organizationId}/${documentId}/${randomUUID()}-${safeFileName}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).upload(storagePath, buffer, { contentType: resolveStorageContentType(file.name, file.type), upsert: false });
  if (error) throw new Error(`Supabase Storage health document upload failed: ${error.message}`);
  return { path: data.path };
}

export async function downloadHealthDocumentFromSupabase(path: string) {
  if (!isSupabaseStorageConfigured()) throw new Error("SUPABASE_STORAGE_NOT_CONFIGURED");
  if (!path.startsWith("health/")) throw new Error("INVALID_HEALTH_DOCUMENT_PATH");
  const client = createSupabaseStorageClient();
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).download(path);
  if (error) throw new Error(`Supabase Storage health document download failed: ${error.message}`);
  return data;
}

export async function downloadPublicPublicationImageFromSupabase(path: string) {
  if (!isSupabaseStorageConfigured()) {
    throw new Error("Supabase Storage is not configured");
  }

  if (!path.startsWith("publications/")) {
    throw new Error("Invalid public publication image path");
  }

  const client = createSupabaseStorageClient();
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).download(path);

  if (error) {
    throw new Error(`Supabase Storage publication image download failed: ${error.message}`);
  }

  return data;
}

export async function deleteKnowledgeFileFromSupabase({
  bucket,
  path,
}: {
  bucket?: string | null;
  path?: string | null;
}) {
  if (!bucket || !path || !isSupabaseStorageConfigured()) {
    return { deleted: false };
  }

  const client = createSupabaseStorageClient();
  const { error } = await client.storage.from(bucket).remove([path]);
  if (error) {
    throw new Error(`Supabase Storage delete failed: ${error.message}`);
  }

  return { deleted: true };
}

/** Files joined to a question of an assistant (lot 8 4/4), under their own prefix. */
const ASSISTANT_ATTACHMENT_PREFIX = "assistant-attachments/";

export async function uploadAssistantAttachmentToSupabase({ userId, attachmentId, fileName, contentType, bytes }: { userId: string; attachmentId: string; fileName: string; contentType: string; bytes: Buffer }) {
  if (!isSupabaseStorageConfigured()) throw new Error("SUPABASE_STORAGE_NOT_CONFIGURED");
  const client = createSupabaseStorageClient();
  const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "file";
  const storagePath = `${ASSISTANT_ATTACHMENT_PREFIX}${userId}/${attachmentId}/${safeFileName}`;
  const { data, error } = await client.storage.from(env.SUPABASE_STORAGE_BUCKET).upload(storagePath, bytes, { contentType, upsert: false });
  if (error) throw new Error(`Supabase Storage attachment upload failed: ${error.message}`);
  return { bucket: env.SUPABASE_STORAGE_BUCKET, path: data.path };
}

export async function downloadAssistantAttachmentFromSupabase({ bucket, path }: { bucket: string; path: string }) {
  if (!isSupabaseStorageConfigured()) throw new Error("SUPABASE_STORAGE_NOT_CONFIGURED");
  if (!path.startsWith(ASSISTANT_ATTACHMENT_PREFIX)) throw new Error("INVALID_ASSISTANT_ATTACHMENT_PATH");
  const client = createSupabaseStorageClient();
  const { data, error } = await client.storage.from(bucket).download(path);
  if (error) throw new Error(`Supabase Storage attachment download failed: ${error.message}`);
  return data;
}

export async function deleteAssistantAttachmentFilesFromSupabase(files: ReadonlyArray<{ bucket: string; path: string }>) {
  if (!files.length || !isSupabaseStorageConfigured()) return { deleted: 0 };
  const client = createSupabaseStorageClient();
  const byBucket = new Map<string, string[]>();
  for (const file of files) {
    if (!file.path.startsWith(ASSISTANT_ATTACHMENT_PREFIX)) continue;
    byBucket.set(file.bucket, [...(byBucket.get(file.bucket) || []), file.path]);
  }
  let deleted = 0;
  for (const [bucket, paths] of byBucket) {
    const { error } = await client.storage.from(bucket).remove(paths);
    if (error) throw new Error(`Supabase Storage attachment delete failed: ${error.message}`);
    deleted += paths.length;
  }
  return { deleted };
}
