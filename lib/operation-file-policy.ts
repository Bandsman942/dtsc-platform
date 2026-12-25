// What the admin operation-file upload accepts. A file needs an allowed
// extension, and a declared MIME type, when present, must match it: an
// unknown type, or a type that disagrees with the name, is refused.
const EXTENSIONS_BY_TYPE: Record<string, readonly string[]> = {
  "application/pdf": ["pdf"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "text/plain": ["txt"],
};

// Types a browser may show inline; everything else is sent as a download.
const INLINE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

function extensionOf(name: string): string | null {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return null;
  return name.slice(dot + 1).toLowerCase();
}

// Returns the MIME type to store, or null when the file is refused. Some
// browsers send no type for Office files; the extension then decides, but it
// must still be one of the allowed ones.
export function resolveOperationFileType(name: string, type: string): string | null {
  const extension = extensionOf(name);
  if (!extension) return null;
  if (!type) {
    const match = Object.entries(EXTENSIONS_BY_TYPE).find(([, extensions]) => extensions.includes(extension));
    return match ? match[0] : null;
  }
  return EXTENSIONS_BY_TYPE[type]?.includes(extension) ? type : null;
}

export function isInlineOperationFileType(type: string): boolean {
  return INLINE_TYPES.has(type);
}

// Storage keys for operation files live under operations/ and never contain
// empty, "." or ".." segments or backslashes.
export function isSafeOperationFilePath(path: string): boolean {
  if (!path.startsWith("operations/") || path.includes("\\")) return false;
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}
