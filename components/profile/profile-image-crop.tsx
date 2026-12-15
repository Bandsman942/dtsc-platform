"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export async function encodeProfileCrop(canvas: HTMLCanvasElement, kind: "avatar" | "cover") {
  const maxBytes = kind === "avatar" ? 850 * 1024 : 1_600_000;
  for (const quality of [0.86, 0.72, 0.55]) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", quality));
    if (blob && blob.type === "image/webp" && blob.size <= maxBytes) return new File([blob], kind + ".webp", { type: blob.type });
  }
  throw new Error("IMAGE_ENCODING_FAILED");
}

export function ProfileImageCrop({ file, kind, locale, encode, onApply, onCancel }: {
  file: File; kind: "avatar" | "cover"; locale: string;
  encode: (canvas: HTMLCanvasElement) => Promise<File>;
  onApply: (file: File) => void; onCancel: () => void;
}) {
  const en = locale === "en";
  const t = (fr: string, english: string) => en ? english : fr;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image,setImage] = useState<HTMLImageElement | null>(null);
  const [zoom,setZoom] = useState(1);
  const [x,setX] = useState(50);
  const [y,setY] = useState(50);
  const [error,setError] = useState(false);
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(true);
  const width = kind === "avatar" ? 512 : 1200;
  const height = kind === "avatar" ? 512 : 400;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let cancelled = false;
    setImage(null); setError(false);
    if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 20_000_000) { setError(true); return; }
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      if (cancelled) return;
      if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 50_000_000) setError(true);
      else setImage(img);
    };
    img.onerror = () => { if (!cancelled) setError(true); };
    img.src = url;
    return () => { cancelled = true; URL.revokeObjectURL(url); };
  }, [file]);
  useEffect(() => {
    if (!image || !canvas.current) return;
    const ctx = canvas.current.getContext("2d");
    if (!ctx) { setError(true); return; }
    const ratio = width / height;
    const w = Math.min(image.naturalWidth, image.naturalHeight * ratio) / zoom;
    const h = w / ratio;
    ctx.clearRect(0,0,width,height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image,(image.naturalWidth-w)*x/100,(image.naturalHeight-h)*y/100,w,h,0,0,width,height);
  }, [image,width,height,zoom,x,y]);
  async function apply() {
    if (lock.current || !canvas.current || !image || error) return;
    lock.current = true; setBusy(true);
    try { const result = await encode(canvas.current); if (mounted.current) onApply(result); }
    catch { if (mounted.current) setError(true); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  return <section data-profile-image-crop className="grid min-w-0 gap-3 text-start">
    <p className="text-sm font-medium text-dtsc-ink">{t("Ajuster le cadrage","Adjust crop")}</p>
    <canvas ref={canvas} width={width} height={height} role="img" aria-label={t("Aperçu du cadrage","Crop preview")} className={"mx-auto h-auto w-full bg-dtsc-soft " + (kind === "avatar" ? "aspect-square max-w-48 rounded-full" : "aspect-[3/1] max-w-full rounded-md")}/>
    {error ? <p role="alert" className="text-sm text-dtsc-ink">{t("Image inutilisable. Choisissez un autre fichier PNG, JPG ou WebP de 20 Mo maximum.","Image cannot be used. Choose another PNG, JPG or WebP up to 20 MB.")}</p> : !image ? <p role="status" className="text-sm text-dtsc-muted">{t("Chargement de l’image…","Loading image…")}</p> : <>
      {[{label:t("Zoom","Zoom"),value:zoom,min:1,max:3,step:0.05,set:setZoom},{label:t("Position horizontale","Horizontal position"),value:x,min:0,max:100,step:1,set:setX},{label:t("Position verticale","Vertical position"),value:y,min:0,max:100,step:1,set:setY}].map(control => <label key={control.label} className="grid gap-1 text-sm text-dtsc-muted">{control.label}<input type="range" min={control.min} max={control.max} step={control.step} value={control.value} disabled={busy} onChange={e => control.set(Number(e.target.value))} className="min-h-11 w-full accent-cyan-600"/></label>)}
    </>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>{t("Annuler","Cancel")}</Button>
      <Button type="button" disabled={!image || error || busy} onClick={() => void apply()}>{busy ? t("Préparation…","Preparing…") : t("Appliquer le cadrage","Apply crop")}</Button>
    </div>
  </section>;
}
