/**
 * Single source of the file types sent to the Supabase bucket (#1453, audit M5).
 * When a browser declares no type, or one this list does not know, the type is
 * taken from the file extension instead of the generic application/octet-stream,
 * so that the bucket can later restrict its allowed MIME types.
 * Pure module: no server import, so QA scripts can load it directly.
 */
export const STORAGE_CONTENT_TYPE_BY_EXTENSION: Readonly<Record<string, string>> = {
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  xml: "application/xml",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/** Every type the application may send to the bucket, including collaboration audio and video. */
export const STORAGE_ALLOWED_CONTENT_TYPES: ReadonlySet<string> = new Set([
  ...Object.values(STORAGE_CONTENT_TYPE_BY_EXTENSION),
  "audio/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
  "audio/wav",
  "audio/x-wav",
  "audio/3gpp",
  "audio/3gpp2",
  "application/ogg",
  "video/mp4",
  "video/webm",
]);

export class StorageContentTypeError extends Error {
  readonly code = "UNSUPPORTED_FILE_TYPE";
  constructor() {
    super("UNSUPPORTED_FILE_TYPE");
    this.name = "StorageContentTypeError";
  }
}

export function normalizeContentType(value: string | null | undefined): string {
  return String(value || "").split(";")[0].trim().toLowerCase();
}

function extensionOf(fileName: string): string {
  const name = String(fileName || "").trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1) : "";
}

/**
 * Returns the type to store for a file. A known declared type wins; otherwise the
 * extension decides; a file known by neither is refused.
 */
export function resolveStorageContentType(fileName: string, declaredType: string | null | undefined): string {
  const declared = normalizeContentType(declaredType);
  if (declared && declared !== "application/octet-stream" && STORAGE_ALLOWED_CONTENT_TYPES.has(declared)) return declared;
  const fromExtension = STORAGE_CONTENT_TYPE_BY_EXTENSION[extensionOf(fileName)];
  if (fromExtension) return fromExtension;
  throw new StorageContentTypeError();
}
