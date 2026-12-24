/** Reads an image in the browser, including an SVG, and returns a light copy: WebP, or PNG and JPEG where the browser cannot write WebP (Safari). */
export async function compressImage(file: File, { maxSide, transparent }: { maxSide: number; transparent: boolean }): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const vector = file.type === "image/svg+xml";
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    if (!longest) throw new Error("INVALID_IMAGE");
    // A drawing without a size of its own is enlarged; a photograph never is.
    const scale = vector ? maxSide / longest : Math.min(1, maxSide / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("IMAGE_COMPRESSION");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const write = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
    let blob = await write("image/webp");
    if (blob?.type !== "image/webp") blob = await write(transparent ? "image/png" : "image/jpeg");
    if (!blob || blob.size > 1_600_000) throw new Error("IMAGE_COMPRESSION");
    const extension = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
    return new File([blob], `image.${extension}`, { type: blob.type });
  } finally {
    URL.revokeObjectURL(url);
  }
}
