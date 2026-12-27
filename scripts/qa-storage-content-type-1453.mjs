// #1453: every file sent to the Supabase bucket carries a precise type.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveStorageContentType, STORAGE_ALLOWED_CONTENT_TYPES, normalizeContentType } from "../lib/storage-content-type.ts";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

// The extension decides when the browser gives no type, the generic type or an unknown one.
assert.equal(resolveStorageContentType("notes.md", ""), "text/markdown");
assert.equal(resolveStorageContentType("Rapport.PDF", "application/octet-stream"), "application/pdf");
assert.equal(resolveStorageContentType("data.csv", "text/x-weird"), "text/csv");
assert.equal(resolveStorageContentType("doc.json", undefined), "application/json");
// A known declared type wins, without its parameters.
assert.equal(resolveStorageContentType("export", "text/csv; charset=utf-8"), "text/csv");
assert.equal(resolveStorageContentType("liste.csv", "application/vnd.ms-excel"), "application/vnd.ms-excel");
assert.equal(resolveStorageContentType("voice", "audio/webm"), "audio/webm");
// A file known by neither is refused.
assert.throws(() => resolveStorageContentType("page.html", "text/html"), { name: "StorageContentTypeError" });
assert.throws(() => resolveStorageContentType("noextension", ""), { name: "StorageContentTypeError" });
assert.throws(() => resolveStorageContentType("archive.zip", "application/octet-stream"), { name: "StorageContentTypeError" });
assert.equal(STORAGE_ALLOWED_CONTENT_TYPES.has("application/octet-stream"), false);
assert.equal(normalizeContentType(" Text/Plain ; charset=UTF-8"), "text/plain");

// Every file the knowledge upload accepts today (by type or by extension) still resolves.
const rag = read("lib/rag.ts");
const mimes = [...rag.match(/SUPPORTED_TEXT_MIME_TYPES = new Set\(\[([\s\S]*?)\]\)/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const extensions = [...rag.match(/\[((?:"\.[a-z]+",?\s*)+)\]\.some/)[1].matchAll(/"\.([a-z]+)"/g)].map((m) => m[1]);
assert.ok(mimes.length >= 6 && extensions.length >= 5, "knowledge lists parsed");
for (const mime of mimes) assert.equal(resolveStorageContentType("file", mime), mime, mime);
for (const extension of extensions) assert.ok(resolveStorageContentType(`file.${extension}`, ""), extension);

// Upload routes that check a type list only accept types of the shared list.
for (const path of ["app/api/enterprise/[organizationId]/pharmacy/documents/route.ts", "app/api/enterprise/[organizationId]/healthcare/documents/route.ts", "app/api/activities/files/route.ts", "lib/collaboration-media.ts"]) {
  for (const [, mime] of read(path).matchAll(/"((?:application|image|audio|video|text)\/[a-zA-Z0-9.+-]+)"/g)) {
    if (mime === "application/octet-stream") continue;
    assert.ok(STORAGE_ALLOWED_CONTENT_TYPES.has(mime), `${path}: ${mime} missing from STORAGE_ALLOWED_CONTENT_TYPES`);
  }
}

// No upload to the bucket falls back to the generic type any more.
const storage = read("lib/supabase-storage.ts");
assert.equal((storage.match(/contentType: file\.type \|\| "application\/octet-stream"/g) || []).length, 0, "no octet-stream fallback on upload");
assert.equal((storage.match(/resolveStorageContentType\(file\.name, file\.type\)/g) || []).length, 4, "knowledge, pharmacy, enterprise AI and health uploads resolve their type");
for (const path of ["lib/rag.ts", "lib/enterprise-ai/knowledge.ts"]) assert.ok(read(path).includes("mimeType: resolveStorageContentType(file.name, file.type)"), `${path} stores the resolved type`);

console.log("✅ #1453 storage uploads carry a precise content type.");
