"use client";

import Image from "next/image";
import { ImageUp, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { compressImage } from "@/lib/client-image-compression";
import { cn } from "@/lib/utils";

const TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

/** One image of the public site: reduced in the browser, sent at once, shown to visitors only after the publication. */
export function SiteImageField({ label, hint, value, alt, shape, error, onChange, onBusy }: {
  label: string;
  hint: string;
  value: string | null;
  alt: string;
  shape: "logo" | "portrait" | "photo";
  error?: string;
  onChange: (url: string | null) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { tr } = useConsoleCopy();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "sending" | string>("idle");
  const sending = state === "sending";
  const problem = state !== "idle" && !sending ? state : error;

  async function send(file: File | undefined) {
    if (!file) return;
    if (!TYPES.includes(file.type) || file.size > 20_000_000) { setState(tr("Choisissez une image PNG, JPG, WebP ou SVG de 20 Mo au plus.")); return; }
    setState("sending");
    onBusy(true);
    try {
      const form = new FormData();
      form.append("file", await compressImage(file, { maxSide: { logo: 640, portrait: 900, photo: 1600 }[shape], transparent: shape === "logo" }));
      const response = await fetch("/api/admin/publications/images", { method: "POST", body: form });
      const body = await response.json().catch(() => null);
      if (!response.ok || typeof body?.url !== "string") throw new Error("IMAGE_UPLOAD");
      onChange(body.url);
      setState("idle");
    } catch (failure) {
      setState(failure instanceof Error && failure.message === "IMAGE_UPLOAD" ? tr("L’image n’a pas été envoyée. Réessayez.") : tr("Cette image ne peut pas être lue. Essayez un autre fichier."));
    } finally {
      onBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`} className="flex min-w-0 flex-wrap items-center gap-4">
      <span className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-control border border-dtsc-border", { logo: "h-20 w-44 dtsc-logo-label", portrait: "h-28 w-[5.6rem] bg-dtsc-soft", photo: "h-28 w-44 bg-dtsc-soft" }[shape])}>
        {value ? <Image src={value} alt={alt} fill sizes="176px" unoptimized className={shape === "logo" ? "object-contain p-2" : "object-cover"} /> : <ImageUp className="size-6 text-dtsc-muted" aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-[1_1_14rem]">
        <p id={`${id}-label`} className="text-meta font-medium text-dtsc-ink">{label}</p>
        <p id={`${id}-hint`} className="mt-1 text-sm leading-6 text-dtsc-muted">{hint}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={sending} onClick={() => inputRef.current?.click()}>{sending ? tr("Envoi…") : value ? tr("Remplacer l’image") : tr("Choisir une image")}</Button>
          {value ? <Button type="button" variant="ghost" disabled={sending} onClick={() => onChange(null)}><Trash2 aria-hidden="true" />{tr("Retirer l’image")}</Button> : null}
        </div>
        <input ref={inputRef} type="file" accept={TYPES.join(",")} tabIndex={-1} aria-hidden="true" data-site-image-input className="sr-only" onChange={(event) => void send(event.target.files?.[0])} />
        {problem ? <p role="alert" className="mt-2 text-sm font-semibold leading-6 text-dtsc-danger">{problem}</p> : null}
      </div>
    </div>
  );
}
