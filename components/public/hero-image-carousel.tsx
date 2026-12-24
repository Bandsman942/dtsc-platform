"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { publicSharedCopy } from "@/lib/public-i18n/shared";
import type { PublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

const control = "grid h-11 w-11 place-items-center rounded-label text-dtsc-ink transition-colors hover:bg-dtsc-soft focus-visible:outline-2 focus-visible:outline-dtsc-focus";

/** Images with their caption and controls below: nothing is written or pressed on top of the picture. */
export function HeroImageCarousel({ images, label, priority = false, className, locale = "fr" }: { images: string[]; label: string; priority?: boolean; className?: string; locale?: PublicLocale }) {
  const copy = publicSharedCopy[locale].carousel;
  const slides = useMemo(() => images.filter(Boolean), [images]);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const several = slides.length > 1;
  const show = (index: number) => { setPlaying(false); setActive((index + slides.length) % slides.length); };

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  useEffect(() => {
    if (!playing || !several) return;
    const timer = window.setTimeout(() => setActive((active + 1) % slides.length), 5000);
    return () => window.clearTimeout(timer);
  }, [active, playing, several, slides.length]);

  return (
    <figure className="min-w-0 max-w-full">
      <div className={cn("relative h-72 w-full overflow-hidden", className)}>
        {slides[active] ? <Image key={slides[active]} src={slides[active]} alt={label} fill className="animate-hero-image object-cover" sizes="(max-width: 1024px) 100vw, 45vw" priority={priority} /> : null}
      </div>
      <figcaption className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-5 py-1.5">
        <span className="min-w-0 text-body font-semibold text-dtsc-ink">{label}</span>
        {several ? (
          <span className="-mr-3 flex items-center">
            <button type="button" onClick={() => show(active - 1)} className={control} aria-label={copy.previous}><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
            <span className="text-meta tabular-nums text-dtsc-muted">{`${active + 1} / ${slides.length}`}</span>
            <button type="button" onClick={() => show(active + 1)} className={control} aria-label={copy.next}><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
            <button type="button" onClick={() => setPlaying(!playing)} className={control} aria-label={playing ? copy.pause : copy.play}>
              {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            </button>
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
