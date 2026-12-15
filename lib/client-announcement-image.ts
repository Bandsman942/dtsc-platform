/** Browser-only image compression preserving portrait/landscape proportions. */
export async function uploadStructuredArticleImage(file: File, endpoint: string) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 20_000_000) throw new Error("INVALID_IMAGE");
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const element = new Image();
    element.onload = () => { URL.revokeObjectURL(url); resolve(element); };
    element.onerror = () => { URL.revokeObjectURL(url); reject(new Error("INVALID_IMAGE")); };
    element.src = url;
  });
  const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("IMAGE_COMPRESSION");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("IMAGE_COMPRESSION")), "image/webp", 0.82));
  if (blob.size > 1_600_000 || blob.type !== "image/webp") throw new Error("IMAGE_COMPRESSION");
  const form = new FormData();
  form.append("file", new File([blob], "article.webp", { type: "image/webp" }));
  const response = await fetch(endpoint, { method: "POST", body: form });
  const body = await response.json().catch(() => null);
  if (!response.ok || typeof body?.url !== "string" || !body.url.startsWith("/api/announcements/images/")) throw new Error("IMAGE_UPLOAD");
  return body.url as string;
}
