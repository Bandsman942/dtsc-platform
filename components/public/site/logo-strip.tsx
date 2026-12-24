"use client";

import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { publicColumn } from "@/components/public/public-section";
import type { LogoView } from "@/lib/public-content/site-content";
import type { siteSectionsCopy } from "@/lib/public-i18n/site-sections";
import { cn } from "@/lib/utils";

/** Fewer logos than this stay on a fixed line: a strip that repeats three names looks empty. */
export const MOVING_FROM = 6;
/** One loop is never shorter than a wide screen. */
const LOOP_CARDS = 12;

function LogoCard({ logo, newTab, copy = false }: { logo: LogoView; newTab: string; copy?: boolean }) {
  const card = (
    <span className="dtsc-client-label">
      <Image src={logo.image} alt={copy ? "" : logo.name} fill sizes="180px" unoptimized className="object-contain" />
    </span>
  );
  if (!logo.link || copy) return card;
  return (
    <a href={logo.link} target="_blank" rel="noopener noreferrer" className="block rounded-label focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus">
      {card}<span className="sr-only"> ({newTab})</span>
    </a>
  );
}

/** Logos of one kind, in one colour. From six, they pass by slowly: a visible button stops them, and so do the pointer and the keyboard. */
export function LogoStrip({ title, titleId, logos, copy }: { title: string; titleId: string; logos: LogoView[]; copy: (typeof siteSectionsCopy)["fr"] }) {
  const [playing, setPlaying] = useState(true);
  if (!logos.length) return null;
  const moving = logos.length >= MOVING_FROM;
  const rounds = moving ? 2 * Math.ceil(LOOP_CARDS / logos.length) : 1;
  return (
    <section aria-labelledby={titleId} data-logo-strip={moving ? "moving" : "fixed"} className="border-b border-dtsc-border bg-dtsc-surface py-10 sm:py-12">
      <div className={cn(publicColumn, "flex min-h-11 items-center justify-between gap-4")}>
        <h2 id={titleId} className="dtsc-h3">{title}</h2>
        {moving ? (
          <button type="button" onClick={() => setPlaying(!playing)} className="min-h-11 min-w-24 rounded-label border border-dtsc-ink px-5 font-semibold text-dtsc-ink transition-colors hover:bg-dtsc-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus motion-reduce:hidden">
            {playing ? copy.pause : copy.play}
          </button>
        ) : null}
      </div>
      <div className={cn("mt-6", moving ? "dtsc-strip" : publicColumn)} style={moving ? { "--dtsc-strip-time": `${(logos.length * rounds) / 2 * 5}s`, "--dtsc-strip-state": playing ? "running" : "paused" } as CSSProperties : undefined}>
        <div className={moving ? "dtsc-strip-track" : undefined}>
          {Array.from({ length: rounds }, (_, round) => (
            <ul key={round} aria-hidden={round > 0 || undefined} className={cn("flex gap-5", !moving && "flex-wrap")}>
              {logos.map((logo) => <li key={logo.id} className="shrink-0"><LogoCard logo={logo} newTab={copy.newTab} copy={round > 0} /></li>)}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
