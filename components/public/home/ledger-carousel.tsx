"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { publicHomeCopy } from "@/lib/public-i18n/home";
import { cn } from "@/lib/utils";

const STEP_MS = 1500;
/** The last row stays on screen for a moment before the next register. */
const HOLD_STEPS = 3;
const tones = { danger: "bg-dtsc-danger-soft", warning: "bg-dtsc-warning-soft", success: "bg-dtsc-success-soft" } as const;
const tabs = ["bg-dtsc-mist-strong text-dtsc-ink", "bg-dtsc-gold-action text-dtsc-on-accent", "bg-dtsc-danger-soft text-dtsc-ink"];

/** Handwritten registers, one to five. The rows above the ruler have been read by DTSC: printed, corrected, commented. */
export function LedgerCarousel({ copy }: { copy: (typeof publicHomeCopy)["fr"]["ledger"] }) {
  const [active, setActive] = useState(0);
  const [step, setStep] = useState(3);
  const [playing, setPlaying] = useState(true);
  const [visible, setVisible] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const rulerId = useId();
  const page = copy.pages[active] ?? copy.pages[0];
  const rows = page.rows.length;
  const read = Math.min(step, rows);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPlaying(false);
      setStep(rows);
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.2 });
    if (rootRef.current) observer.observe(rootRef.current);
    return () => observer.disconnect();
  }, [rows]);

  useEffect(() => {
    if (!playing || !visible) return;
    const timer = window.setTimeout(() => {
      if (step < rows + HOLD_STEPS) return setStep(step + 1);
      setStep(0);
      setActive((active + 1) % copy.pages.length);
    }, STEP_MS);
    return () => window.clearTimeout(timer);
  }, [active, copy.pages.length, playing, rows, step, visible]);

  return (
    <div ref={rootRef} role="group" aria-label={copy.label} data-ledger-playing={playing}>
      <div role="group" aria-label={copy.choose} className="flex items-end gap-1.5 overflow-x-auto px-2 [scrollbar-width:none] sm:px-7 [&::-webkit-scrollbar]:hidden">
        {copy.pages.map((item, index) => (
          <button
            key={item.id}
            type="button"
            lang={item.lang}
            aria-pressed={item === page}
            onClick={() => { setActive(index); setStep(playing ? 0 : rows); }}
            className={cn("shrink-0 whitespace-nowrap rounded-t-label px-4 font-semibold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-dtsc-focus sm:px-7", item === page ? "h-14 bg-dtsc-surface text-dtsc-ink" : `h-12 ${tabs[index % tabs.length]}`)}
          >
            {item.tab}
          </button>
        ))}
      </div>
      <div className="rounded-t-label bg-dtsc-surface text-dtsc-ink shadow-sheet">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-3 pb-3 pt-4 sm:px-[1.125rem]">
          <p lang={page.lang} className="dtsc-hand text-lg leading-8">{page.title}</p>
          <p className="text-meta text-dtsc-muted">{copy.example}</p>
        </div>
        <div className="dtsc-ledger" style={{ "--dtsc-ruler": read + 1 } as CSSProperties}>
          <table lang={page.lang}>
            <caption className="sr-only">{`${page.title}. ${copy.example}.`}</caption>
            <thead>
              <tr className="text-meta text-dtsc-muted">
                <th scope="col" className="font-semibold md:w-[31%]">{page.columns[0]}</th>
                <th scope="col" className="hidden w-[13%] font-semibold md:table-cell">{page.columns[1]}</th>
                <th scope="col" className="hidden w-[13%] font-semibold md:table-cell">{page.columns[2]}</th>
                <th scope="col" className="w-28 font-semibold md:w-[14%]">{page.columns[3]}</th>
                <th scope="col" className="dtsc-ledger-alert hidden font-semibold md:table-cell">{copy.signals}</th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row, index) => {
                const known = index < read;
                const cell = known ? cn("text-lg", index === rows - 1 ? "font-semibold" : "font-medium") : "dtsc-hand text-base";
                const signal = known && row.signal ? row.signal : null;
                return (
                  <tr key={index} data-read={known}>
                    <th scope="row" className={cn("leading-6", cell)}>
                      {row.label}
                      {signal ? <span className="mt-0.5 block text-sm font-semibold leading-5 text-dtsc-bordeaux md:hidden">{signal}</span> : null}
                    </th>
                    <td className={cn("hidden md:table-cell", cell)}>{known ? row.first : row.firstWritten ?? row.first}</td>
                    <td className={cn("hidden md:table-cell", cell)}>{row.second}</td>
                    <td className={cell}>{known ? row.result : row.resultWritten ?? row.result}</td>
                    <td className="dtsc-ledger-alert hidden md:table-cell">
                      {signal ? <span className={cn("inline-block rounded-label px-3 py-1 font-semibold leading-6", tones[row.tone ?? "success"])}>{signal}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="dtsc-ledger-ruler" aria-hidden="true" />
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-3 pb-5 pt-7 sm:px-[1.125rem]">
          <label htmlFor={rulerId} className="font-semibold">{copy.ruler}</label>
          <input
            id={rulerId}
            type="range"
            min={0}
            max={rows}
            step={1}
            value={read}
            onChange={(event) => { setPlaying(false); setStep(Number(event.target.value)); }}
            className="h-11 min-w-0 flex-1 basis-48 cursor-pointer accent-dtsc-action focus-visible:outline-2 focus-visible:outline-dtsc-focus"
          />
          <button
            type="button"
            onClick={() => { if (!playing && step >= rows) setStep(0); setPlaying(!playing); }}
            className="min-h-11 min-w-24 rounded-label border border-dtsc-ink px-5 font-semibold transition-colors hover:bg-dtsc-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus"
          >
            {playing ? copy.pause : copy.play}
          </button>
        </div>
      </div>
    </div>
  );
}
