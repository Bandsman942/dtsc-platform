"use client";

import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PublicSiteSearch } from "@/components/public/public-site-search";
import { containModalTab, isTopmostModal } from "@/lib/client-focus-management";
import { publicNavigationCopy } from "@/lib/public-navigation-i18n";

export function PublicSearchDialog({ locale, compact = false }: { locale: "fr" | "en"; compact?: boolean }) {
  const copy = publicNavigationCopy[locale].search;
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      const dialog = dialogRef.current;
      if (!dialog || !isTopmostModal(dialog)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      } else {
        containModalTab(event, dialog);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      trigger?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex h-11 items-center justify-center gap-2 rounded-label text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-dtsc-focus ${compact ? "w-11" : "w-full border border-dtsc-cloth-rule px-3 font-semibold"}`}
        aria-label={copy.open}
        aria-haspopup="dialog"
      >
        <Search className="h-[1.125rem] w-[1.125rem]" aria-hidden="true" />{compact ? null : <span>{copy.button}</span>}
      </button>
      {/* The sticky header has its own layer: the dialog must leave it to cover the whole page. */}
      {open ? createPortal(
        <div
          ref={dialogRef}
          className="fixed inset-0 z-[1000] overflow-y-auto bg-[rgba(0,23,54,0.88)] p-4 backdrop-blur-xl sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-labelledby="public-search-title"
          onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}
        >
          <div className="mx-auto mt-[8vh] max-w-3xl rounded-sheet border border-white/15 bg-dtsc-surface p-4 shadow-floating sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <h2 id="public-search-title" className="pt-1.5 text-2xl font-semibold tracking-tight text-dtsc-ink">{copy.title}</h2>
              <button type="button" onClick={() => setOpen(false)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-dtsc-border text-dtsc-muted transition hover:bg-dtsc-soft hover:text-dtsc-blue" aria-label={copy.close}><X className="h-5 w-5" aria-hidden="true" /></button>
            </div>
            <PublicSiteSearch locale={locale} embedded onNavigate={() => setOpen(false)} />
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
