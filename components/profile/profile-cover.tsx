"use client";

import Image from "next/image";
import { Camera, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";

async function optimizeCover(file: File) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 20_000_000) throw new Error("INVALID_IMAGE");
  const url = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = reject; image.src = url; });
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 50_000_000) throw new Error("INVALID_IMAGE");
    const canvas = document.createElement("canvas");
    canvas.width = 1200; canvas.height = 400;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("INVALID_IMAGE");
    const w = Math.min(image.naturalWidth, image.naturalHeight * 3);
    const h = w / 3;
    ctx.drawImage(image, (image.naturalWidth-w)/2, (image.naturalHeight-h)/2, w, h, 0, 0, 1200, 400);
    const blob = await new Promise<Blob>((resolve,reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("INVALID_IMAGE")), "image/webp", 0.85));
    return new File([blob], "cover.webp", { type: blob.type });
  } finally { URL.revokeObjectURL(url); }
}

export function ProfileCover({ src, locale, editable = false }: { src: string | null; locale: string; editable?: boolean }) {
  const en = locale === "en";
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [failed,setFailed] = useState<string | null>(null);
  useToastMessage(message);
  async function change(file?: File, remove = false) {
    if (lock.current || (!file && !remove)) return;
    lock.current = true; setBusy(true);
    try {
      const body = new FormData();
      if (file) body.set("cover", await optimizeCover(file));
      const response = await fetch("/api/account/profile/cover", { method: remove ? "DELETE" : "POST", ...(remove ? {} : { body }) });
      if (!response.ok) { setMessage(en ? "Cover could not be updated. Refresh and try again." : "La couverture n’a pas pu être modifiée. Actualisez et réessayez."); return; }
      setMessage(remove ? (en ? "Cover removed." : "Couverture supprimée.") : (en ? "Cover updated." : "Couverture mise à jour."));
      setFailed(null); router.refresh();
    } catch { setMessage(en ? "Choose a valid image or try again." : "Choisissez une image valide ou réessayez."); }
    finally { lock.current = false; setBusy(false); if(input.current) input.current.value=""; }
  }
  return <div className="relative h-28 overflow-hidden bg-gradient-to-br from-dtsc-blue to-cyan-600 sm:h-44">
    {src && failed !== src && <Image src={src} alt={en ? "Profile cover" : "Couverture du profil"} fill unoptimized sizes="(max-width: 768px) 100vw, 1024px" className="object-cover" onError={() => setFailed(src)} />}
    {editable && <div className="absolute right-2 top-2 flex gap-1">
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} onChange={e => void change(e.target.files?.[0])} />
      <Button type="button" size="icon" variant="secondary" disabled={busy} aria-label={en ? "Change cover" : "Modifier la couverture"} onClick={() => input.current?.click()}><Camera aria-hidden="true"/></Button>
      {src && <Button type="button" size="icon" variant="secondary" disabled={busy} aria-label={en ? "Remove cover" : "Supprimer la couverture"} onClick={() => void change(undefined,true)}><Trash2 aria-hidden="true"/></Button>}
    </div>}
    {busy && <span role="status" className="absolute left-2 top-2 rounded-md bg-dtsc-surface px-2 py-1 text-sm text-dtsc-ink">{en ? "Updating…" : "Mise à jour…"}</span>}
  </div>;
}
