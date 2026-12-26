"use client";

import Link from "next/link";
import { Search } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { ConsoleSectionLink } from "@/lib/console/console-navigation";
import type { ConsoleSearchGroup } from "@/lib/console/registers/search";

type Answer = { sections: ConsoleSectionLink[]; groups: ConsoleSearchGroup[] };
const row = "flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-control px-2 py-2 transition-colors hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus";

/** Companies, accounts, tickets, messages, publications and sections the person can open. The server decides. */
export function ConsoleSearchDialog({ onClose }: { onClose: () => void }) {
  const { tr, trStatus, locale } = useConsoleCopy();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const term = query.trim();

  useEffect(() => {
    // After the focus trap of the dialog is in place.
    const timer = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 90);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (term.length < 2) { setAnswer(null); setState("idle"); return; }
    const controller = new AbortController();
    setState("loading");
    const timer = window.setTimeout(() => {
      fetch(`/api/admin/internal-registers/console/search?${new URLSearchParams({ search: term, locale })}`, { signal: controller.signal, cache: "no-store" })
        .then(async (response) => {
          if (!response.ok) throw new Error();
          const body = await response.json() as Answer;
          if (controller.signal.aborted) return;
          setAnswer(body);
          setState("ready");
        })
        .catch(() => { if (!controller.signal.aborted) setState("error"); });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [attempt, locale, term]);

  const empty = state === "ready" && answer && !answer.sections.length && !answer.groups.length;
  const block = (key: string, label: string, children: ReactNode) => (
    <section key={key} aria-label={label} className="min-w-0"><h3 className="px-2 text-meta text-dtsc-muted">{label}</h3>{children}</section>
  );
  return (
    <Dialog open title={tr("Rechercher dans la Console")} onClose={onClose} className="sm:max-w-xl">
      <div data-console-search className="grid min-w-0 gap-4">
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dtsc-muted" aria-hidden="true" />
          <Input ref={inputRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)} maxLength={120} autoComplete="off" enterKeyHint="search" aria-label={tr("Entreprise, personne, ticket ou rubrique")} placeholder={tr("Entreprise, personne, ticket ou rubrique")} className="w-full min-w-0 pl-10" />
        </div>
        <p role="status" className="min-h-[1.125rem] px-2 text-meta text-dtsc-muted">
          {state === "idle" ? tr("Écrivez au moins deux lettres.") : state === "loading" ? tr("Recherche…") : empty ? tr("Aucun résultat pour « {0} » dans ce que vous pouvez ouvrir.", [term]) : ""}
        </p>
        {state === "error" ? <div className="flex min-w-0 flex-wrap items-center gap-3 px-2"><p className="text-body text-dtsc-danger">{tr("La recherche n’a pas répondu.")}</p><Button type="button" variant="outline" onClick={() => setAttempt((value) => value + 1)}>{tr("Réessayer")}</Button></div> : null}
        {state !== "error" && answer && term.length >= 2 ? <div className="grid min-w-0 gap-4">
          {answer.sections.length ? block("sections", tr("Rubriques"), answer.sections.map((section) => (
            <Link key={section.id} href={section.href} onClick={onClose} className={row}><span className="min-w-0"><span className="block truncate text-body font-semibold text-dtsc-ink">{section.label}</span><span className="block truncate text-meta text-dtsc-muted">{section.description}</span></span></Link>
          ))) : null}
          {answer.groups.map((group) => block(group.section, group.label, <>
            {group.results.map((result) => (
              <Link key={result.id} href={result.href} onClick={onClose} className={row}>
                <span className="min-w-0"><span className="block truncate text-body font-semibold text-dtsc-ink">{result.title}</span>{result.meta ? <span className="block truncate text-meta text-dtsc-muted">{result.meta}</span> : null}</span>
                {result.status ? <StatusBadge tone={consoleStatusTone(result.status)}>{trStatus(result.status)}</StatusBadge> : null}
              </Link>
            ))}
            {group.more ? <Link href={group.more} onClick={onClose} className="inline-flex min-h-11 items-center rounded-control px-2 text-sm font-medium text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{tr("Voir tous les résultats")}</Link> : null}
          </>))}
        </div> : null}
      </div>
    </Dialog>
  );
}
