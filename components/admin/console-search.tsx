"use client";

import dynamic from "next/dynamic";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";

const OPEN_EVENT = "dtsc:console-search-open";
const ConsoleSearchDialog = dynamic(() => import("@/components/admin/console-search-dialog").then((module) => module.ConsoleSearchDialog), { ssr: false });

export function ConsoleSearchTrigger({ variant = "header" }: { variant?: "header" | "icon" }) {
  const { tr } = useConsoleCopy();
  return (
    <button
      type="button"
      data-console-search-trigger={variant}
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      aria-label={tr("Rechercher dans la Console")}
      aria-keyshortcuts="Control+K Meta+K"
      aria-haspopup="dialog"
      className={variant === "icon"
        ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-dtsc-ink transition-colors hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"
        : "inline-flex min-h-11 w-56 items-center gap-2 rounded-control border border-dtsc-border bg-dtsc-page px-3 text-sm font-medium text-dtsc-muted transition-colors hover:bg-dtsc-soft hover:text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"}
    >
      <Search className={variant === "icon" ? "size-5" : "size-4"} aria-hidden="true" />
      {variant === "header" ? <><span className="min-w-0 flex-1 truncate text-left">{tr("Rechercher")}</span><kbd className="shrink-0 whitespace-nowrap rounded border border-dtsc-border px-1.5 py-0.5 text-caption text-dtsc-muted">Ctrl K</kbd></> : null}
    </button>
  );
}

/** Mounted once per Console page. The dialog is downloaded at the first opening. */
export function ConsoleSearchHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      show();
    };
    window.addEventListener(OPEN_EVENT, show);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener(OPEN_EVENT, show);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);
  return open ? <ConsoleSearchDialog onClose={() => setOpen(false)} /> : null;
}
