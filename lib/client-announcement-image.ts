import { compressImage } from "@/lib/client-image-compression";

/** Browser-only image compression preserving portrait/landscape proportions. */
export async function uploadStructuredArticleImage(file: File, endpoint: string) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 20_000_000) throw new Error("INVALID_IMAGE");
  const form = new FormData();
  form.append("file", await compressImage(file, { maxSide: 1280, transparent: file.type === "image/png" }));
  const response = await fetch(endpoint, { method: "POST", body: form });
  const body = await response.json().catch(() => null);
  if (!response.ok || typeof body?.url !== "string" || !body.url.startsWith("/api/announcements/images/")) throw new Error("IMAGE_UPLOAD");
  return body.url as string;
}
